-- Telegram Bot v2. Additive, server-only tables/RPCs. Do not run in preview.
-- Before production activation, configure Telegram dispatch secret in Vercel and
-- Supabase Vault under telegram_dispatch_secret_v2; see TELEGRAM-BOT-SETUP.md.
begin;

create table if not exists public.app_telegram_codes_v2 (
  role text not null check (role in ('admin','student')),
  account_id uuid not null,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  primary key (role,account_id)
);
create table if not exists public.app_telegram_links_v2 (
  role text not null check (role in ('admin','student')),
  account_id uuid not null,
  chat_id bigint not null unique check (chat_id > 0),
  linked_at timestamptz not null default now(),
  primary key(role,account_id)
);
create table if not exists public.app_telegram_deliveries_v2 (
  chat_id bigint not null,
  notification_key text not null,
  status text not null default 'processing' check(status in ('processing','sent','failed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key(chat_id,notification_key)
);
alter table public.app_telegram_codes_v2 enable row level security;
alter table public.app_telegram_links_v2 enable row level security;
alter table public.app_telegram_deliveries_v2 enable row level security;
revoke all on public.app_telegram_codes_v2,public.app_telegram_links_v2,public.app_telegram_deliveries_v2 from public,anon,authenticated;
grant select,insert,update,delete on public.app_telegram_codes_v2,public.app_telegram_links_v2,public.app_telegram_deliveries_v2 to service_role;
-- The existing V5 notification tables are private. Only the server role may read.
grant usage on schema hv_notice_v5 to service_role;
grant select on hv_notice_v5.notices,hv_notice_v5.recipients to service_role;

create or replace function public.app_telegram_account_valid_v2(p_role text,p_account uuid)
returns boolean language sql stable security invoker set search_path=pg_catalog,public as $$
select case p_role
 when 'admin' then exists(select 1 from public.app_users u where u.id=p_account and u.role='admin' and u.active and not u.force_change_password and u.deleted_at is null)
 when 'student' then exists(select 1 from public.app_student_accounts a join public.students s on s.id::text=a.student_id where a.id=p_account and a.account_type='student' and a.active and not a.force_change_password and s.deleted_at is null)
 else false end
$$;

create or replace function public.app_telegram_issue_v2(p_role text,p_account uuid,p_hash text)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if not public.app_telegram_account_valid_v2(p_role,p_account) or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return false; end if;
 insert into public.app_telegram_codes_v2(role,account_id,code_hash,expires_at)
 values(p_role,p_account,p_hash,now()+interval '5 minutes')
 on conflict(role,account_id) do update set code_hash=excluded.code_hash,expires_at=excluded.expires_at;
 return true;
end $$;

create or replace function public.app_telegram_bind_v2(p_hash text,p_chat bigint)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare c public.app_telegram_codes_v2%rowtype; old_link public.app_telegram_links_v2%rowtype;
begin
 if p_chat is null or p_chat<=0 or p_hash is null then return jsonb_build_object('ok',false,'reason','invalid'); end if;
 perform pg_advisory_xact_lock(p_chat);
 select * into c from public.app_telegram_codes_v2 where code_hash=p_hash and expires_at>now() for update;
 if not found or not public.app_telegram_account_valid_v2(c.role,c.account_id) then return jsonb_build_object('ok',false,'reason','invalid'); end if;
 select * into old_link from public.app_telegram_links_v2 where chat_id=p_chat;
 if found and (old_link.role<>c.role or old_link.account_id<>c.account_id) then return jsonb_build_object('ok',false,'reason','already_linked'); end if;
 insert into public.app_telegram_links_v2(role,account_id,chat_id,linked_at) values(c.role,c.account_id,p_chat,now())
 on conflict(role,account_id) do update set chat_id=excluded.chat_id,linked_at=excluded.linked_at;
 delete from public.app_telegram_codes_v2 where role=c.role and account_id=c.account_id;
 return jsonb_build_object('ok',true,'role',c.role);
end $$;

create or replace function public.app_telegram_identity_v2(p_chat bigint)
returns jsonb language sql stable security invoker set search_path=pg_catalog,public as $$
 select coalesce((select jsonb_build_object('role',l.role,'account_id',l.account_id,'student_id',case when l.role='student' then (select a.student_id from public.app_student_accounts a where a.id=l.account_id) else null end) from public.app_telegram_links_v2 l where l.chat_id=p_chat and public.app_telegram_account_valid_v2(l.role,l.account_id)), '{}'::jsonb)
$$;

create or replace function public.app_telegram_unlink_v2(p_role text,p_account uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 delete from public.app_telegram_codes_v2 where role=p_role and account_id=p_account;
 delete from public.app_telegram_links_v2 where role=p_role and account_id=p_account;
 return true;
end $$;

-- A fixed, read-only intent whitelist. No dynamic SQL and no model-generated SQL.
create or replace function public.app_telegram_query_v2(p_chat bigint,p_intent text,p_period text default 'next7',p_lookup text default '')
returns jsonb language plpgsql stable security invoker set search_path=pg_catalog,public as $$
declare ident jsonb; v_role text; v_account uuid; v_student uuid; v_start timestamptz; v_end timestamptz; v_data jsonb; v_today date;
begin
 ident:=public.app_telegram_identity_v2(p_chat); v_role:=ident->>'role';
 if v_role is null then return jsonb_build_object('ok',false,'reason','unlinked');end if;
 v_account:=(ident->>'account_id')::uuid;
 if v_role='student' then v_student:=(ident->>'student_id')::uuid;end if;
 v_today:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
 v_start:=(v_today::timestamp at time zone 'Asia/Ho_Chi_Minh');
 if p_period='tomorrow' then v_start:=((v_today+1)::timestamp at time zone 'Asia/Ho_Chi_Minh');end if;
 v_end:=v_start + case when p_period in ('today','tomorrow') then interval '1 day' else interval '7 days' end;
 if p_intent='overview' and v_role='admin' then
  select jsonb_build_object('students',count(*),'owing',count(*) filter(where coalesce(tuition_total,0)>coalesce(paid,0)),'debt',coalesce(sum(greatest(coalesce(tuition_total,0)-coalesce(paid,0),0)),0),'registrations',(select count(*) from public.new_student_registrations r where r.created_at>=(v_today::timestamp at time zone 'Asia/Ho_Chi_Minh') and r.created_at<((v_today+1)::timestamp at time zone 'Asia/Ho_Chi_Minh'))) into v_data from public.students where deleted_at is null;
 elsif p_intent='registrations' and v_role='admin' then
  select jsonb_build_object('count', (select count(*) from public.new_student_registrations r where r.created_at>=v_start and r.created_at<v_end),'rows',coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb)) into v_data from (select registration_code,full_name,license_class,created_at from public.new_student_registrations where created_at>=v_start and created_at<v_end order by created_at desc limit 10) q;
 elsif p_intent='fee' and v_role='admin' then
  select jsonb_build_object('count',count(*),'debt',coalesce(sum(greatest(coalesce(tuition_total,0)-coalesce(paid,0),0)),0)) into v_data from public.students where deleted_at is null and coalesce(tuition_total,0)>coalesce(paid,0);
 elsif p_intent='fee' and v_role='student' then
  select jsonb_build_object('tuition',coalesce(tuition_total,0),'paid',coalesce(paid,0),'debt',greatest(coalesce(tuition_total,0)-coalesce(paid,0),0)) into v_data from public.students where id=v_student and deleted_at is null;
 elsif p_intent in ('exams','study') then
  select jsonb_build_object('count',(select count(*) from (select e.id from public.student_exam_schedule_attempts e join public.students s on s.id=e.student_id where p_intent='exams' and e.result='scheduled' and e.starts_at>=v_start and e.starts_at<v_end and s.deleted_at is null and (v_role='admin' or s.id=v_student) union all select t.id from public.student_training_sessions t join public.students s on s.id=t.student_id where p_intent='study' and t.starts_at>=v_start and t.starts_at<v_end and s.deleted_at is null and (v_role='admin' or s.id=v_student)) counted),'rows',coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb)) into v_data from (
   select * from (select case when v_role='admin' then s.name else null end as student,e.exam_type as type,e.starts_at,e.location,e.attempt_no from public.student_exam_schedule_attempts e join public.students s on s.id=e.student_id where p_intent='exams' and e.result='scheduled' and e.starts_at>=v_start and e.starts_at<v_end and s.deleted_at is null and (v_role='admin' or s.id=v_student)
   union all select case when v_role='admin' then s.name else null end as student,t.session_type as type,t.starts_at,t.location,null::integer as attempt_no from public.student_training_sessions t join public.students s on s.id=t.student_id where p_intent='study' and t.starts_at>=v_start and t.starts_at<v_end and s.deleted_at is null and (v_role='admin' or s.id=v_student)) dates order by starts_at limit 15) q;
 elsif p_intent='result' and v_role='student' then
  select jsonb_build_object('score',e.score,'total',e.total,'passed',e.passed,'submitted_at',e.submitted_at,'license',e.license_class) into v_data from public.app_student_exam_attempts e where e.student_id=v_student order by submitted_at desc limit 1;
 elsif p_intent='result' and v_role='admin' then
  select jsonb_build_object('count',count(*),'passed',count(*) filter(where e.passed),'not_passed',count(*) filter(where not e.passed)) into v_data from public.app_student_exam_attempts e join public.students s on s.id=e.student_id where e.submitted_at>=v_start and e.submitted_at<v_end and s.deleted_at is null;
 elsif p_intent='lookup' and v_role='admin' and char_length(btrim(coalesce(p_lookup,''))) between 2 and 100 then
  -- Use literal substring matching, not wildcard/SQl interpolation. No phone/CCCD/address returned.
  select jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb)) into v_data from (select name,student_code,license_class,course,exam_status from public.students where deleted_at is null and (position(lower(btrim(p_lookup)) in lower(coalesce(name,'')))>0 or position(lower(btrim(p_lookup)) in lower(coalesce(student_code,'')))>0) order by name limit 8) q;
 elsif p_intent='notifications' then
  select jsonb_build_object('rows',coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb)) into v_data from (select * from (select n.title,n.created_at from public.app_notifications n where n.recipient_id=v_account and n.recipient_kind=case v_role when 'admin' then 'manager' else 'student' end and n.read_at is null union all select n.title, greatest(n.created_at,coalesce(n.starts_at,n.created_at)) from hv_notice_v5.notices n join hv_notice_v5.recipients r on r.notice_id=n.id where v_role='student' and r.account_id=v_account and r.ack_at is null and n.enabled and not n.draft and n.deleted_at is null and (n.starts_at is null or n.starts_at<=now()) and (n.ends_at is null or n.ends_at>now())) notices order by created_at desc limit 10) q;
 else return jsonb_build_object('ok',false,'reason','unsupported');end if;
 return jsonb_build_object('ok',true,'role',v_role,'intent',p_intent,'period',p_period,'data',coalesce(v_data,'null'::jsonb));
end $$;

-- Eligible alerts are generated by the existing notification system. No changes to
-- student records or existing notification read state; only a new delivery ledger.
create or replace function public.app_telegram_pending_v2()
returns table(chat_id bigint,notification_key text,title text,role text,account_id uuid,created_at timestamptz)
language sql stable security invoker set search_path=pg_catalog,public as $$
 select l.chat_id,'auto:'||n.id::text,n.title,l.role,l.account_id,n.created_at
 from public.app_telegram_links_v2 l join public.app_notifications n on n.recipient_id=l.account_id and n.recipient_kind=case l.role when 'admin' then 'manager' else 'student' end
 where n.created_at>=greatest(l.linked_at,now()-interval '7 days') and public.app_telegram_account_valid_v2(l.role,l.account_id)
 union all
 select l.chat_id,'manual:'||n.id::text||':'||extract(epoch from n.updated_at)::text,n.title,l.role,l.account_id,greatest(n.updated_at,coalesce(n.starts_at,n.created_at))
 from public.app_telegram_links_v2 l join hv_notice_v5.recipients r on r.account_id=l.account_id join hv_notice_v5.notices n on n.id=r.notice_id
 where l.role='student' and n.enabled and not n.draft and n.deleted_at is null and (n.starts_at is null or n.starts_at<=now()) and (n.ends_at is null or n.ends_at>now()) and greatest(n.updated_at,coalesce(n.starts_at,n.created_at))>=greatest(l.linked_at,now()-interval '7 days') and public.app_telegram_account_valid_v2(l.role,l.account_id)
$$;
create or replace function public.app_telegram_claim_v2(p_limit integer default 20)
returns table(chat_id bigint,notification_key text,title text,role text,account_id uuid)
language sql security invoker set search_path=pg_catalog,public as $$
 with candidates as materialized (select p.* from public.app_telegram_pending_v2() p where not exists(select 1 from public.app_telegram_deliveries_v2 d where d.chat_id=p.chat_id and d.notification_key=p.notification_key) order by p.created_at,p.chat_id limit greatest(1,least(coalesce(p_limit,20),50))),
 claimed as (insert into public.app_telegram_deliveries_v2(chat_id,notification_key) select c.chat_id,c.notification_key from candidates c on conflict do nothing returning app_telegram_deliveries_v2.chat_id,app_telegram_deliveries_v2.notification_key)
 select c.chat_id,c.notification_key,c.title,c.role,c.account_id from candidates c join claimed d using(chat_id,notification_key)
$$;
create or replace function public.app_telegram_finish_v2(p_chat bigint,p_key text,p_ok boolean)
returns void language sql security invoker set search_path=pg_catalog,public as $$
 update public.app_telegram_deliveries_v2 set status=case when p_ok then 'sent' else 'failed' end,updated_at=now() where chat_id=p_chat and notification_key=p_key and status='processing';
$$;

-- Server-only function privileges. Revoke the default PUBLIC execute grant.
revoke all on function public.app_telegram_account_valid_v2(text,uuid),public.app_telegram_issue_v2(text,uuid,text),public.app_telegram_bind_v2(text,bigint),public.app_telegram_identity_v2(bigint),public.app_telegram_unlink_v2(text,uuid),public.app_telegram_query_v2(bigint,text,text,text),public.app_telegram_pending_v2(),public.app_telegram_claim_v2(integer),public.app_telegram_finish_v2(bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.app_telegram_account_valid_v2(text,uuid),public.app_telegram_issue_v2(text,uuid,text),public.app_telegram_bind_v2(text,bigint),public.app_telegram_identity_v2(bigint),public.app_telegram_unlink_v2(text,uuid),public.app_telegram_query_v2(bigint,text,text,text),public.app_telegram_pending_v2(),public.app_telegram_claim_v2(integer),public.app_telegram_finish_v2(bigint,text,boolean) to service_role;

-- No calls unless the separately issued server secret exists and there is work.
-- The cron job is installed only during explicitly approved production rollout.
create or replace function public.app_telegram_dispatch_tick_v2()
returns void language plpgsql security invoker set search_path=pg_catalog,public,extensions,vault,net as $$
declare v_secret text;
begin
 select decrypted_secret into v_secret from vault.decrypted_secrets where name='telegram_dispatch_secret_v2' limit 1;
 if coalesce(length(v_secret),0)<32 then return; end if;
 if exists(select 1 from public.app_telegram_pending_v2() p where not exists(select 1 from public.app_telegram_deliveries_v2 d where d.chat_id=p.chat_id and d.notification_key=p.notification_key)) then
  perform net.http_post(url:='https://www.hoclaixecungdat.com/api/telegram-notify',headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||v_secret),body:='{}'::jsonb,timeout_milliseconds:=10000);
 end if;
end $$;
revoke all on function public.app_telegram_dispatch_tick_v2() from public,anon,authenticated,service_role;
commit;
