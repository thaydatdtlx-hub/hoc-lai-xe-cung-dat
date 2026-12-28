-- Synchronize the current exam status and the latest recorded attempt.
-- Do not rewrite previous attempts, invent dates, or backfill ambiguous older data.
create or replace function private.app_exam_profile_result(p_type text,p_status text)
returns text language sql immutable set search_path = '' as $$
  select case
    when btrim(coalesce(p_status,'')) in ('Đã đậu','Đã nhận bằng lái','Đã hoàn thành','Đã đạt') then 'passed'
    when btrim(coalesce(p_status,'')) like 'Thi rớt%' or btrim(coalesce(p_status,'')) in ('Không đạt','Rớt') then 'failed'
    when btrim(coalesce(p_status,''))='Vắng thi' then 'absent'
    when btrim(coalesce(p_status,''))='Đã hủy' then 'cancelled'
    when (p_type='exam' and btrim(coalesce(p_status,''))='Chưa thi sát hạch')
      or (p_type='graduation' and btrim(coalesce(p_status,''))='Chưa hoàn thành') then 'scheduled'
    else null
  end
$$;

create or replace function private.app_exam_profile_parts(p_status text)
returns text[] language sql immutable set search_path = '' as $$
  select coalesce(array_agg(part order by ord),'{}'::text[])
  from (values (1,'theory','Lý thuyết'),(2,'simulation','Mô phỏng'),
               (3,'yard','Sa hình'),(4,'road','Đường trường')) f(ord,part,label)
  where strpos(coalesce(p_status,''),label)>0
$$;

create or replace function private.app_exam_status_from_result(p_type text,p_result text,p_parts text[])
returns text language sql immutable set search_path = '' as $$
  select case p_result
    when 'passed' then case p_type when 'graduation' then 'Đã hoàn thành' else 'Đã đậu' end
    when 'failed' then case when p_type='exam' and cardinality(coalesce(p_parts,'{}'::text[]))>0
      then 'Thi rớt: '||coalesce((select string_agg(label,', ' order by ord)
        from (values (1,'theory','Lý thuyết'),(2,'simulation','Mô phỏng'),
                     (3,'yard','Sa hình'),(4,'road','Đường trường')) f(ord,part,label)
        where part=any(p_parts)),'Chưa rõ phần thi') else 'Thi rớt' end
    when 'absent' then 'Vắng thi'
    when 'cancelled' then 'Đã hủy'
    when 'scheduled' then case p_type when 'graduation' then 'Chưa hoàn thành' else 'Chưa thi sát hạch' end
    else null
  end
$$;

-- Calls are internal to the database; existing token-authorized RPCs still own all writes.
create or replace function private.app_sync_exam_attempt_to_profile()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_status text;
begin
  if pg_trigger_depth()>1 then return new; end if;
  if exists(select 1 from public.student_exam_schedule_attempts a
    where a.student_id=new.student_id and a.exam_type=new.exam_type and a.attempt_no>new.attempt_no) then
    return new;
  end if;
  v_status:=private.app_exam_status_from_result(new.exam_type,new.result,new.failed_parts);
  if new.exam_type='graduation' then
    update public.students set graduation_status=v_status,updated_at=now()
     where id=new.student_id and deleted_at is null
       and not private.app_is_motorcycle_license(license_class)
       and graduation_status is distinct from v_status;
  else
    update public.students set exam_status=v_status,updated_at=now()
     where id=new.student_id and deleted_at is null and exam_status is distinct from v_status
       and not (new.result='passed' and exam_status='Đã nhận bằng lái');
  end if;
  return new;
end
$$;

create or replace function private.app_sync_exam_profile_to_attempt()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_type text;
  v_previous text;
  v_status text;
  v_result text;
  v_parts text[];
  v_attempt public.student_exam_schedule_attempts%rowtype;
begin
  if pg_trigger_depth()>1 or new.deleted_at is not null then return new; end if;
  for v_type,v_previous,v_status in select * from (values
      ('graduation',old.graduation_status,new.graduation_status),
      ('exam',old.exam_status,new.exam_status)) states(exam_type,previous,status)
  loop
    if v_previous is not distinct from v_status then continue; end if;
    if v_type='graduation' and private.app_is_motorcycle_license(new.license_class) then continue; end if;
    v_result:=private.app_exam_profile_result(v_type,v_status);
    if v_result is null then continue; end if;
    select * into v_attempt from public.student_exam_schedule_attempts
      where student_id=new.id and exam_type=v_type order by attempt_no desc limit 1 for update;
    -- A profile may record a result without a dated attempt. Never fabricate the date or venue.
    if not found then continue; end if;
    v_parts:=case when v_result='failed' and v_type='exam' then private.app_exam_profile_parts(v_status) else '{}'::text[] end;
    if v_result='failed' and v_type='exam' and private.app_is_motorcycle_license(new.license_class)
       and ('simulation'=any(v_parts) or 'road'=any(v_parts)) then
      raise exception 'Hạng A1/A không có phần thi Mô phỏng hoặc Đường trường.';
    end if;
    -- A generic failure does not erase previously documented failed parts.
    if v_result='failed' and v_attempt.result='failed' and cardinality(v_parts)=0 then
      v_parts:=v_attempt.failed_parts;
    end if;
    update public.student_exam_schedule_attempts set result=v_result,failed_parts=v_parts,updated_at=now()
      where id=v_attempt.id and (result is distinct from v_result or failed_parts is distinct from v_parts);
  end loop;
  return new;
end
$$;

revoke all on function private.app_exam_profile_result(text,text) from public,anon,authenticated;
revoke all on function private.app_exam_profile_parts(text) from public,anon,authenticated;
revoke all on function private.app_exam_status_from_result(text,text,text[]) from public,anon,authenticated;
revoke all on function private.app_sync_exam_attempt_to_profile() from public,anon,authenticated;
revoke all on function private.app_sync_exam_profile_to_attempt() from public,anon,authenticated;

create or replace trigger app_sync_exam_attempt_to_profile after insert or update of result,failed_parts
on public.student_exam_schedule_attempts for each row execute function private.app_sync_exam_attempt_to_profile();

create or replace trigger app_sync_exam_profile_to_attempt after update of graduation_status,exam_status
on public.students for each row execute function private.app_sync_exam_profile_to_attempt();

-- Keep omitted exam statuses unchanged when editing unrelated information.
CREATE OR REPLACE FUNCTION public.app_save_student(p_token text, p_student_id text, p_data jsonb, p_owner_id text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_me jsonb;
  v_id uuid;
  v_owner_id uuid;
  v_total numeric(14,0);
  v_paid numeric(14,0);
  v_date_of_birth date;
  v_code text;
begin
  v_me := public.app_me(p_token);
  if coalesce(v_me->>'role','') <> 'admin' then
    return public.app_staff_save_student(p_token,p_student_id,p_data);
  end if;
  p_data := coalesce(p_data, '{}'::jsonb);

  if btrim(coalesce(p_data->>'name', '')) = '' then
    raise exception 'Vui lòng nhập họ và tên.';
  end if;

  begin
    v_total := coalesce(nullif(p_data->>'tuition_total', '')::numeric, 0);
    v_paid := coalesce(nullif(p_data->>'paid', '')::numeric, 0);
  exception
    when invalid_text_representation then
      raise exception 'Học phí phải là số hợp lệ.';
  end;

  if v_total < 0 or v_paid < 0 then
    raise exception 'Học phí không được là số âm.';
  end if;
  if v_paid > v_total then
    raise exception 'Số tiền đã thu không được lớn hơn tổng học phí.';
  end if;

  begin
    v_date_of_birth := nullif(btrim(coalesce(p_data->>'date_of_birth', '')), '')::date;
  exception
    when invalid_datetime_format or datetime_field_overflow then
      raise exception 'Ngày sinh không hợp lệ.';
  end;

  if coalesce(v_me->>'role', '') = 'admin' then
    select id into v_owner_id
    from public.app_users
    where id::text = coalesce(
      nullif(btrim(coalesce(p_owner_id, '')), ''),
      v_me->>'id'
    )
      and active and deleted_at is null
    limit 1 for share;
  else
    v_owner_id := (v_me->>'id')::uuid;
  end if;

  if v_owner_id is null then
    raise exception 'Không tìm thấy tài khoản quản lý được giao.';
  end if;

  if nullif(btrim(coalesce(p_student_id, '')), '') is null then
    v_id := extensions.gen_random_uuid();
    v_code := 'HV-2026-' || lpad(nextval('public.student_code_seq')::text, 3, '0');

    insert into public.students(
      id,
      student_code,
      owner_id,
      name,
      date_of_birth,
      cccd,
      phone,
      address,
      license_class,
      course,
      training_center,
      exam_center,
      profile_status,
      online_status,
      cabin_status,
      dat_status,
      graduation_status,
      exam_status,
      tuition_total,
      paid,
      notes,
      photo_data
    )
    values (
      v_id,
      v_code,
      v_owner_id,
      btrim(p_data->>'name'),
      v_date_of_birth,
      btrim(coalesce(p_data->>'cccd', '')),
      btrim(coalesce(p_data->>'phone', '')),
      btrim(coalesce(p_data->>'address', '')),
      coalesce(nullif(btrim(p_data->>'license_class'), ''), 'B số tự động'),
      btrim(coalesce(p_data->>'course', '')),
      btrim(coalesce(p_data->>'training_center', '')),
      btrim(coalesce(p_data->>'exam_center', '')),
      coalesce(nullif(btrim(p_data->>'profile_status'), ''), 'Đã ghi nhận'),
      coalesce(nullif(btrim(p_data->>'online_status'), ''), 'Chưa hoàn thành'),
      coalesce(nullif(btrim(p_data->>'cabin_status'), ''), 'Chưa hoàn thành'),
      coalesce(nullif(btrim(p_data->>'dat_status'), ''), 'Chưa thực hiện'),
      coalesce(nullif(btrim(p_data->>'graduation_status'), ''), 'Chưa hoàn thành'),
      coalesce(nullif(btrim(p_data->>'exam_status'), ''), 'Chưa thi sát hạch'),
      v_total,
      v_paid,
      coalesce(p_data->>'notes', ''),
      coalesce(p_data->>'photo_data', '')
    );
  else
    update public.students
    set name = btrim(p_data->>'name'),
        date_of_birth = v_date_of_birth,
        cccd = btrim(coalesce(p_data->>'cccd', '')),
        phone = btrim(coalesce(p_data->>'phone', '')),
        address = btrim(coalesce(p_data->>'address', '')),
        license_class = coalesce(
          nullif(btrim(p_data->>'license_class'), ''),
          'B số tự động'
        ),
        course = btrim(coalesce(p_data->>'course', '')),
        training_center = case
          when p_data ? 'training_center' then btrim(coalesce(p_data->>'training_center', ''))
          else training_center
        end,
        exam_center = case
          when p_data ? 'exam_center' then btrim(coalesce(p_data->>'exam_center', ''))
          else exam_center
        end,
        profile_status = coalesce(
          nullif(btrim(p_data->>'profile_status'), ''),
          'Đã ghi nhận'
        ),
        online_status = coalesce(
          nullif(btrim(p_data->>'online_status'), ''),
          'Chưa hoàn thành'
        ),
        cabin_status = coalesce(
          nullif(btrim(p_data->>'cabin_status'), ''),
          'Chưa hoàn thành'
        ),
        dat_status = coalesce(
          nullif(btrim(p_data->>'dat_status'), ''),
          'Chưa thực hiện'
        ),
        graduation_status = coalesce(
          nullif(btrim(p_data->>'graduation_status'), ''),
          graduation_status
        ),
        exam_status = coalesce(
          nullif(btrim(p_data->>'exam_status'), ''),
          exam_status
        ),
        tuition_total = v_total,
        paid = v_paid,
        notes = coalesce(p_data->>'notes', ''),
        photo_data = coalesce(p_data->>'photo_data', ''),
        updated_at = now()
    where id::text = btrim(p_student_id)
      and (
        coalesce(v_me->>'role', '') = 'admin'
        or owner_id::text = v_me->>'id'
      )
    returning id into v_id;

    if v_id is null then
      raise exception 'Không tìm thấy học viên hoặc tài khoản không có quyền sửa.';
    end if;
  end if;

  return v_id::text;
end;
$function$;

-- Include profile state alongside attempts; interpret legacy graduation correctly.
CREATE OR REPLACE FUNCTION public.app_list_exam_schedule_attempts(p_token text, p_student_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me jsonb;
  v_kind text := 'manager';
  v_result jsonb;
begin
  begin
    v_me := public.app_me(p_token);
    if coalesce(v_me->>'role','') not in ('admin','user') then
      raise exception 'Tài khoản không có quyền xem lịch thi.';
    end if;
  exception when others then
    v_me := public.app_student_me(p_token);
    v_kind := 'student';
    if coalesce(v_me->>'role','') <> 'student' then
      return '[]'::jsonb;
    end if;
  end;

  with visible_students as (
    select s.*
      from public.students s
     where s.deleted_at is null
       and (
         (v_kind='student' and s.id::text=v_me->>'student_id')
         or
         (v_kind='manager'
           and (v_me->>'role'='admin' or s.owner_id::text=v_me->>'id')
           and (nullif(btrim(coalesce(p_student_id,'')),'') is null or s.id::text=btrim(p_student_id)))
       )
  ), saved as (
    select jsonb_build_object(
      'id',a.id::text,'source','saved','student_id',a.student_id::text,
      'exam_type',a.exam_type,'attempt_no',a.attempt_no,'starts_at',a.starts_at,
      'location',a.location,'result',a.result,'failed_parts',to_jsonb(a.failed_parts),
      'note',a.note,'updated_at',a.updated_at,
      'profile_result',case when a.exam_type='exam' then s.exam_status else s.graduation_status end
    ) as item
    from public.student_exam_schedule_attempts a
    join visible_students s on s.id=a.student_id
  ), legacy as (
    select jsonb_build_object(
      'id','legacy:'||s.id::text||':'||k.exam_type,'source','legacy',
      'student_id',s.id::text,'exam_type',k.exam_type,'attempt_no',1,
      'starts_at',payload.data->'dates'->>k.exam_type,
      'location',coalesce(payload.data->'locations'->>k.exam_type,''),
      'result',case when exists(select 1 from public.student_exam_schedule_attempts later
        where later.student_id=s.id and later.exam_type=k.exam_type and later.attempt_no>1)
        then 'scheduled' else coalesce(private.app_exam_profile_result(k.exam_type,case when k.exam_type='exam' then s.exam_status else s.graduation_status end),'scheduled') end,
      'result_unverified',exists(select 1 from public.student_exam_schedule_attempts later
        where later.student_id=s.id and later.exam_type=k.exam_type and later.attempt_no>1),
      'failed_parts',case when k.exam_type='exam' and not exists(select 1 from public.student_exam_schedule_attempts later
        where later.student_id=s.id and later.exam_type=k.exam_type and later.attempt_no>1)
        then to_jsonb(private.app_exam_profile_parts(s.exam_status)) else '[]'::jsonb end,'note',coalesce(payload.data->>'note',''),
      'profile_result',case when k.exam_type='exam' then s.exam_status else s.graduation_status end
    ) as item
    from visible_students s
    cross join (values('graduation'),('exam')) as k(exam_type)
    cross join lateral (select public.app_schedule_payload(s.notes) as data) payload
    where (k.exam_type='exam' or not private.app_is_motorcycle_license(s.license_class))
      and nullif(payload.data->'dates'->>k.exam_type,'') is not null
      and not exists(
        select 1 from public.student_exam_schedule_attempts recorded
         where recorded.student_id=s.id and recorded.exam_type=k.exam_type and recorded.attempt_no=1
      )
  )
  select coalesce(jsonb_agg(item order by item->>'starts_at',item->>'student_id',item->>'exam_type',item->>'attempt_no'),'[]'::jsonb)
    into v_result
    from (select item from saved union all select item from legacy) all_rows;
  return v_result;
end
$function$;

-- Do not create a retake after a recorded pass; allow editing a real legacy date.
CREATE OR REPLACE FUNCTION public.app_save_exam_schedule_attempt(p_token text, p_student_id text, p_exam_type text, p_attempt_no integer, p_starts_at timestamp with time zone, p_location text, p_result text, p_failed_parts text[], p_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_me jsonb;
  v_student public.students%rowtype;
  v_record public.student_exam_schedule_attempts%rowtype;
  v_existing public.student_exam_schedule_attempts%rowtype;
  v_legacy boolean := false;
  v_last integer := 0;
  v_status text := coalesce(nullif(btrim(p_result),''),'scheduled');
  v_location text := btrim(coalesce(p_location,''));
  v_note text := btrim(coalesce(p_note,''));
  v_parts text[] := coalesce(p_failed_parts,'{}'::text[]);
  v_name text;
begin
  v_me := public.app_me(p_token);
  if coalesce(v_me->>'role','') not in ('admin','user') then
    raise exception 'Chỉ Quản trị viên hoặc Nhân viên phụ trách mới được lập lịch thi.';
  end if;
  if p_student_id is null or p_student_id !~* '^[0-9a-f-]{36}$' then
    raise exception 'Mã học viên không hợp lệ.';
  end if;
  select * into v_student from public.students
   where id::text=p_student_id and deleted_at is null for update;
  if not found then raise exception 'Không tìm thấy học viên đang học.'; end if;
  if v_me->>'role'<>'admin' and v_student.owner_id::text is distinct from v_me->>'id' then
    raise exception 'Bạn không được sửa lịch của học viên do nhân viên khác quản lý.';
  end if;
  if p_exam_type not in ('graduation','exam') then
    raise exception 'Chỉ hỗ trợ Thi tốt nghiệp và Thi sát hạch.';
  end if;
  if p_exam_type='graduation' and private.app_is_motorcycle_license(v_student.license_class) then
    raise exception 'Hạng A1/A chỉ có Thi sát hạch, không có Thi tốt nghiệp.';
  end if;
  if p_attempt_no is null or p_attempt_no not between 1 and 99 then
    raise exception 'Số lần thi không hợp lệ.';
  end if;
  if p_starts_at is null then raise exception 'Vui lòng chọn ngày và giờ thi.'; end if;
  if length(v_location) not between 1 and 255 then
    raise exception 'Vui lòng nhập địa điểm/hình thức thi (tối đa 255 ký tự).';
  end if;
  if length(v_note)>1000 then raise exception 'Ghi chú không được quá 1000 ký tự.'; end if;
  if v_status not in ('scheduled','passed','failed','absent','cancelled') then
    raise exception 'Kết quả thi không hợp lệ.';
  end if;
  if exists (select 1 from unnest(v_parts) part
             where part not in ('theory','simulation','yard','road')) then
    raise exception 'Phần thi chưa đạt không hợp lệ.';
  end if;
  if v_status<>'failed' or p_exam_type='graduation' then v_parts:='{}'::text[]; end if;
  if private.app_is_motorcycle_license(v_student.license_class)
     and ('simulation'=any(v_parts) or 'road'=any(v_parts)) then
    raise exception 'Hạng A1/A không có phần thi Mô phỏng hoặc Đường trường.';
  end if;

  -- Khóa học viên; cả hai luồng ghi đều chịu cùng một khóa để không trùng lần thi.
  perform pg_advisory_xact_lock(hashtextextended(v_student.id::text||':'||p_exam_type,0));
  select * into v_existing
    from public.student_exam_schedule_attempts
   where student_id=v_student.id and exam_type=p_exam_type and attempt_no=p_attempt_no
   for update;
  select coalesce(max(attempt_no),0) into v_last
    from public.student_exam_schedule_attempts
   where student_id=v_student.id and exam_type=p_exam_type;
  v_legacy := nullif(public.app_schedule_payload(v_student.notes)->'dates'->>p_exam_type,'') is not null;
  if v_existing.id is null then
    if v_legacy and v_last=0 and p_attempt_no>1 then
      raise exception 'Vui lòng mở lịch lần 1, xác nhận và lưu kết quả trước khi lập lịch thi lại.';
    end if;
    if not ((p_attempt_no=1 and v_legacy)
      or p_attempt_no=greatest(v_last,case when v_legacy then 1 else 0 end)+1) then
      raise exception 'Số lần thi chưa đúng. Vui lòng tải lại lịch thi.';
    end if;
    if p_attempt_no>v_last and not (p_attempt_no=1 and v_legacy) and (
      exists (select 1 from public.student_exam_schedule_attempts
       where student_id=v_student.id and exam_type=p_exam_type and result='passed')
      or (private.app_exam_profile_result(p_exam_type,case when p_exam_type='exam' then v_student.exam_status else v_student.graduation_status end)='passed'
        and not (v_last=0 and p_attempt_no=1 and v_status='passed'))
    ) then
      raise exception 'Học viên đã đậu kỳ thi này; không thể lập lịch thi lại.';
    end if;
    insert into public.student_exam_schedule_attempts
      (student_id,exam_type,attempt_no,starts_at,location,result,failed_parts,note,created_by)
    values
      (v_student.id,p_exam_type,p_attempt_no,p_starts_at,v_location,v_status,v_parts,v_note,(v_me->>'id')::uuid)
    returning * into v_record;
  else
    update public.student_exam_schedule_attempts set
      starts_at=p_starts_at,location=v_location,result=v_status,
      failed_parts=v_parts,note=v_note,updated_at=now()
    where id=v_existing.id returning * into v_record;
  end if;

  v_name := case p_exam_type when 'graduation' then 'tốt nghiệp' else 'sát hạch' end;
  if v_existing.id is null or
     v_existing.starts_at is distinct from v_record.starts_at or
     v_existing.location is distinct from v_record.location or
     v_existing.result is distinct from v_record.result then
    perform public.app_notify_student_v2(
      v_student.id,'exam-schedule:'||v_record.id::text||':'||gen_random_uuid()::text,
      'schedule',case when v_record.result='passed' then 'green' when v_record.result='failed' then 'orange' else 'blue' end,
      case when p_exam_type='graduation' then '🎓' else '🏁' end,
      case when v_record.result='scheduled' then 'Lịch thi '||v_name||' lần '||p_attempt_no
           else 'Cập nhật kỳ thi '||v_name||' lần '||p_attempt_no end,
      case v_record.result
        when 'passed' then 'Kết quả: Đậu. '
        when 'failed' then 'Kết quả: Rớt. '
        when 'absent' then 'Trạng thái: Vắng thi. '
        when 'cancelled' then 'Lịch thi đã hủy. '
        else '' end ||
        to_char(v_record.starts_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI ngày DD/MM/YYYY') ||
        ' · '||v_record.location,
      '/lich-dao-tao.html','Xem lịch thi',v_record.starts_at
    );
  end if;
  return jsonb_build_object(
    'id',v_record.id::text,'student_id',v_record.student_id::text,
    'exam_type',v_record.exam_type,'attempt_no',v_record.attempt_no,
    'starts_at',v_record.starts_at,'location',v_record.location,
    'result',v_record.result,'failed_parts',to_jsonb(v_record.failed_parts),
    'note',v_record.note,'source','saved'
  );
end
$function$;

-- Lightweight status refresh, avoiding repeatedly transferring student photos.
create or replace function public.app_list_exam_profile_statuses(p_token text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_me jsonb;
begin
  v_me:=public.app_me(p_token);
  if coalesce(v_me->>'role','') not in ('admin','user') then
    raise exception 'Tài khoản không có quyền xem trạng thái thi.';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',s.id::text,
    'graduation_status',s.graduation_status,'exam_status',s.exam_status))
    from public.students s where s.deleted_at is null
      and (v_me->>'role'='admin' or s.owner_id::text=v_me->>'id')),'[]'::jsonb);
end
$$;
revoke all on function public.app_list_exam_profile_statuses(text) from public;
grant execute on function public.app_list_exam_profile_statuses(text) to anon,authenticated,service_role;
