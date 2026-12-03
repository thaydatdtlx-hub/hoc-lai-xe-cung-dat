BEGIN;
CREATE TABLE IF NOT EXISTS public.app_drive_auto_state(
 id integer PRIMARY KEY CHECK(id=1), enabled boolean NOT NULL DEFAULT false,
 retention_enabled boolean NOT NULL DEFAULT false, dispatch_hash bytea, dispatch_until timestamptz, lease_id uuid, lease_until timestamptz,
 last_checked timestamptz,last_success timestamptz,last_error text,latest_file_id text,latest_hash text,latest_modified text,last_daily_date date,daily_file_id text,student_count integer
);
ALTER TABLE public.app_drive_auto_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.app_drive_auto_state FROM PUBLIC,anon,authenticated;
GRANT SELECT,UPDATE ON public.app_drive_auto_state TO service_role;
INSERT INTO public.app_drive_auto_state(id) VALUES(1) ON CONFLICT DO NOTHING;
CREATE OR REPLACE FUNCTION public.app_drive_auto_snapshot_v1() RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
SELECT jsonb_build_object('captured_at',statement_timestamp(),
 'source_count',(SELECT count(*) FROM public.students WHERE deleted_at IS NULL),
 'students',(SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.created_at DESC,t.student_code DESC,t.id),'[]'::jsonb)
 FROM (SELECT s.id,s.student_code,s.name,s.date_of_birth,s.cccd,s.phone,s.address,s.license_class,s.course,s.profile_status,s.online_status,s.cabin_status,s.dat_status,s.graduation_status,s.exam_status,s.tuition_total,s.paid,s.notes,s.created_at,s.deleted_at,u.username AS owner_username FROM public.students s JOIN public.app_users u ON u.id=s.owner_id WHERE s.deleted_at IS NULL) t));
$$;
CREATE OR REPLACE FUNCTION public.app_drive_auto_config(p_enabled boolean,p_retention boolean) RETURNS boolean
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 UPDATE public.app_drive_auto_state SET enabled=p_enabled,retention_enabled=(p_enabled AND p_retention),dispatch_hash=NULL,dispatch_until=NULL WHERE id=1 RETURNING enabled;
$$;
-- Only a short-lived, single-use trigger for the already-authorized fixed-destination job goes through pg_net.
CREATE OR REPLACE FUNCTION public.app_drive_auto_dispatch_v1() RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE nonce text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-',''); n bigint;
BEGIN
 UPDATE public.app_drive_auto_state SET dispatch_hash=sha256(convert_to(nonce,'UTF8')),dispatch_until=clock_timestamp()+interval '2 minutes'
 WHERE id=1 AND enabled AND (lease_until IS NULL OR lease_until<clock_timestamp()) AND (dispatch_until IS NULL OR dispatch_until<clock_timestamp());
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT net.http_post(url:='https://www.hoclaixecungdat.com/api/google-drive',headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('action','scheduled-backup','nonce',nonce),timeout_milliseconds:=90000) INTO n;
 RETURN n;
END;
$$;
CREATE OR REPLACE FUNCTION public.app_drive_auto_claim_v1(p_nonce text) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF p_nonce IS NULL OR p_nonce !~ '^[a-f0-9]{64}$' THEN RETURN NULL; END IF;
 UPDATE public.app_drive_auto_state s SET lease_id=gen_random_uuid(),lease_until=clock_timestamp()+interval '4 minutes',dispatch_hash=NULL,dispatch_until=NULL,last_checked=clock_timestamp()
 WHERE s.id=1 AND s.enabled AND s.dispatch_until>=clock_timestamp() AND s.dispatch_hash=sha256(convert_to(p_nonce,'UTF8'))
 AND (s.lease_until IS NULL OR s.lease_until<clock_timestamp())
 RETURNING jsonb_build_object('run_id',s.lease_id,'retention_enabled',s.retention_enabled,'latest_file_id',s.latest_file_id,'latest_hash',s.latest_hash,'latest_modified',s.latest_modified,'last_daily_date',s.last_daily_date,'daily_file_id',s.daily_file_id,'student_count',s.student_count) INTO result;
 RETURN result;
END;
$$;
CREATE OR REPLACE FUNCTION public.app_drive_auto_finish_v1(p_run uuid,p_result jsonb,p_error text DEFAULT NULL) RETURNS boolean
LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $$
BEGIN
 IF p_error IS NULL AND (p_result IS NULL OR nullif(p_result->>'latest_file_id','') IS NULL OR nullif(p_result->>'daily_file_id','') IS NULL OR coalesce(p_result->>'latest_hash','') !~ '^[a-f0-9]{64}$') THEN RAISE EXCEPTION 'invalid backup completion'; END IF;
 UPDATE public.app_drive_auto_state SET lease_id=NULL,lease_until=NULL,last_checked=clock_timestamp(),
 last_error=CASE WHEN p_error IS NULL THEN NULL ELSE 'BACKUP_FAILED' END,
 last_success=CASE WHEN p_error IS NULL THEN clock_timestamp() ELSE last_success END,
 latest_file_id=CASE WHEN p_error IS NULL THEN p_result->>'latest_file_id' ELSE latest_file_id END,
 latest_hash=CASE WHEN p_error IS NULL THEN p_result->>'latest_hash' ELSE latest_hash END,
 latest_modified=CASE WHEN p_error IS NULL THEN p_result->>'latest_modified' ELSE latest_modified END,
 last_daily_date=CASE WHEN p_error IS NULL THEN (p_result->>'last_daily_date')::date ELSE last_daily_date END,
 daily_file_id=CASE WHEN p_error IS NULL THEN p_result->>'daily_file_id' ELSE daily_file_id END,
 student_count=CASE WHEN p_error IS NULL THEN (p_result->>'student_count')::integer ELSE student_count END
 WHERE id=1 AND lease_id=p_run AND lease_until>=clock_timestamp();
 RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.app_drive_auto_snapshot_v1(),public.app_drive_auto_config(boolean,boolean),public.app_drive_auto_dispatch_v1(),public.app_drive_auto_claim_v1(text),public.app_drive_auto_finish_v1(uuid,jsonb,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.app_drive_auto_snapshot_v1(),public.app_drive_auto_config(boolean,boolean),public.app_drive_auto_claim_v1(text),public.app_drive_auto_finish_v1(uuid,jsonb,text) TO service_role;
REVOKE EXECUTE ON FUNCTION public.app_drive_auto_dispatch_v1() FROM service_role;
SELECT cron.schedule('hv-google-drive-data-v1','*/5 * * * *','SELECT public.app_drive_auto_dispatch_v1()');
COMMIT;
