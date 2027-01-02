-- Practical training window pauses and targeted invitations.
-- Existing slots get an empty pause list; no existing schedule or booking is changed.
alter table public.training_slots add column if not exists paused_ranges jsonb not null default '[]'::jsonb;
alter table public.training_slots drop constraint if exists training_slots_duration_minutes_check;
alter table public.training_slots add constraint training_slots_duration_minutes_check check (duration_minutes between 30 and 720);

create or replace function private.app_training_slot_pause_reason(p_slot_id uuid,p_index integer)
returns text language sql stable set search_path to 'public','pg_temp' as $$
  select string_agg(r->>'reason',' · ' order by (r->>'start')::integer)
  from public.training_slots t cross join lateral jsonb_array_elements(t.paused_ranges) r
  where t.id=p_slot_id and t.split_enabled
    and (r->>'start')::integer < (p_index+1)*t.duration_minutes/t.capacity
    and (r->>'end')::integer > p_index*t.duration_minutes/t.capacity;
$$;
revoke all on function private.app_training_slot_pause_reason(uuid,integer) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION private.app_training_slot_segments(p_slot_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
select coalesce(jsonb_agg(jsonb_build_object(
  'index',i,
  'starts_at',t.starts_at+make_interval(mins=>i*t.duration_minutes/t.capacity),
  'ends_at',t.starts_at+make_interval(mins=>(i+1)*t.duration_minutes/t.capacity),
  'duration_minutes',(i+1)*t.duration_minutes/t.capacity-i*t.duration_minutes/t.capacity,
  'pause_reason',private.app_training_slot_pause_reason(t.id,i),
  'status',case when exists(select 1 from public.student_training_sessions s where s.slot_id=t.id and s.slot_segment_index=i) then 'booked'
    when exists(select 1 from public.student_training_requests r where r.slot_id=t.id and r.slot_segment_index=i and r.status='pending') then 'pending'
    when private.app_training_slot_pause_reason(t.id,i) is not null then 'paused'
    when t.status<>'open' then 'closed'
    when t.starts_at+make_interval(mins=>i*t.duration_minutes/t.capacity)<=now() then 'expired'
    else 'available' end) order by i),'[]'::jsonb)
from public.training_slots t cross join lateral generate_series(0,t.capacity-1) i
where t.id=p_slot_id and t.split_enabled;
$function$
;

CREATE OR REPLACE FUNCTION public.app_list_training_slots(p_token text, p_session_type text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_me jsonb;
  v_account_kind text;
begin
  begin
    v_me := public.app_me(p_token);
    v_account_kind := 'manager';
  exception
    when others then
      v_me := public.app_student_me(p_token);
      v_account_kind := 'student';
  end;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', slot.id,
        'session_type', slot.session_type,
        'starts_at', slot.starts_at,
        'duration_minutes', slot.duration_minutes,
        'ends_at', slot.starts_at + make_interval(mins => slot.duration_minutes),
        'location', slot.location,
        'instructor_name', slot.instructor_name,
        'vehicle_plate', slot.vehicle_plate,
        'capacity', slot.capacity,
        'booked_count', (
          select count(*)
          from public.student_training_sessions session
          where session.slot_id = slot.id
        ),
        'pending_count', (
          select count(*)
          from public.student_training_requests request
          where request.slot_id = slot.id
            and request.status = 'pending'
        ),
        'split_enabled', slot.split_enabled,
        'paused_ranges', case when v_account_kind='manager' and v_me->>'role'='admin' then slot.paused_ranges else null end,
        'segments', case when slot.split_enabled then private.app_training_slot_segments(slot.id) else '[]'::jsonb end,
        'student_registered', case when v_account_kind='student' then
          exists(select 1 from public.student_training_requests r where r.slot_id=slot.id and r.student_id::text=v_me->>'student_id' and r.status='pending')
          or exists(select 1 from public.student_training_sessions s where s.slot_id=slot.id and s.student_id::text=v_me->>'student_id')
          else false end,
        'available_count', case when slot.split_enabled then (select count(*) from jsonb_array_elements(private.app_training_slot_segments(slot.id)) seg where seg->>'status'='available') else greatest(
          slot.capacity - (
            select count(*)
            from public.student_training_sessions session
            where session.slot_id = slot.id
          ) - (
            select count(*)
            from public.student_training_requests request
            where request.slot_id = slot.id
              and request.status = 'pending'
          ),
          0
        ) end,
        'allowed_student_ids', case when v_account_kind = 'manager' and v_me->>'role' = 'admin' then to_jsonb(slot.allowed_student_ids) else null end,
        'status', slot.status,
        'note', slot.note,
        'created_at', slot.created_at,
        'updated_at', slot.updated_at
      )
      order by slot.starts_at, slot.created_at
    )
    from public.training_slots slot
    where (
      nullif(btrim(coalesce(p_session_type, '')), '') is null
      or slot.session_type = btrim(p_session_type)
    )
    and (
      v_account_kind = 'manager'
      or (
        v_me->>'role' = 'student'
        and exists (select 1 from public.students s where s.id = (v_me->>'student_id')::uuid and s.deleted_at is null and not private.app_is_motorcycle_license(s.license_class) and nullif(btrim(s.license_class),'') is not null)
        and (slot.allowed_student_ids is null or (v_me->>'student_id')::uuid = any(slot.allowed_student_ids))
        and slot.status = 'open'
        and (case when slot.split_enabled then slot.starts_at + make_interval(mins=>slot.duration_minutes)>now() else slot.starts_at > now() end)
      )
    )
  ), '[]'::jsonb);
end;
$function$
;

CREATE OR REPLACE FUNCTION public.app_admin_save_training_slot(p_token text, p_slot_id text, p_session_type text, p_starts_at text, p_duration_minutes integer, p_location text, p_instructor_name text, p_vehicle_plate text, p_capacity integer, p_note text, p_status text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_id uuid;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
  v_duration integer;
  v_capacity integer;
  v_booked integer;
  v_instructor text;
  v_vehicle text;
  v_conflict public.training_slots;
  v_existing public.training_slots;
begin
  perform public.app_require_admin(p_token);

  if coalesce(p_session_type, '') not in ('familiar', 'dat_practice', 'practice') then
    raise exception 'Nội dung ca học không hợp lệ.';
  end if;
  if p_status='cancelled' then
    raise exception 'Vui lòng sử dụng nút Hủy ca học để xác nhận và xử lý lịch đã đăng ký.';
  end if;
  if coalesce(p_status, '') not in ('open', 'closed') then
    raise exception 'Trạng thái ca học không hợp lệ.';
  end if;

  begin
    v_starts_at := btrim(coalesce(p_starts_at, ''))::timestamptz;
  exception
    when invalid_datetime_format or datetime_field_overflow then
      raise exception 'Ngày và giờ ca học không hợp lệ.';
  end;

  v_duration := coalesce(p_duration_minutes, 120);
  v_capacity := coalesce(p_capacity, 1);
  if v_duration < 30 or v_duration > 720 then
    raise exception 'Thời lượng phải từ 30 đến 720 phút.';
  end if;
  if v_capacity < 1 or v_capacity > 100 then
    raise exception 'Số lượng học viên phải từ 1 đến 100.';
  end if;

  if nullif(btrim(coalesce(p_slot_id, '')), '') is not null then
    begin
      v_id := btrim(p_slot_id)::uuid;
    exception
      when invalid_text_representation then
        raise exception 'Ca học không hợp lệ.';
    end;
  end if;

  if v_id is not null then
    select * into v_existing from public.training_slots where id=v_id for update;
    if v_existing.status='cancelled' then raise exception 'Ca học đã hủy. Vui lòng tạo ca mới hoặc xóa ca cũ.'; end if;
    if jsonb_array_length(v_existing.paused_ranges)>0 and
       (v_existing.starts_at is distinct from v_starts_at or v_existing.duration_minutes is distinct from v_duration or v_existing.capacity is distinct from v_capacity)
       then raise exception 'Vui lòng sử dụng giao diện mới để đổi giờ của ca có khoảng tạm ngưng.'; end if;
    if v_existing.split_enabled and
       (v_existing.starts_at is distinct from v_starts_at or v_existing.duration_minutes is distinct from v_duration
       or v_existing.capacity is distinct from v_capacity or v_existing.session_type is distinct from p_session_type)
       and (exists(select 1 from public.student_training_requests r where r.slot_id=v_id and r.status='pending')
         or exists(select 1 from public.student_training_sessions s where s.slot_id=v_id)) then
      raise exception 'Ca đã có học viên đăng ký. Không được đổi giờ, thời lượng, số chỗ hoặc nội dung khi còn lịch đã đặt.';
    end if;
  end if;
  if (v_id is null or v_existing.split_enabled) and v_capacity*15 > v_duration then
    raise exception 'Mỗi khung giờ học phải có ít nhất 15 phút.';
  end if;
  select count(*)::integer
  into v_booked
  from public.student_training_sessions
  where slot_id = v_id;

  if v_capacity < v_booked then
    raise exception 'Ca học đã có % học viên; không thể giảm sức chứa xuống %.', v_booked, v_capacity;
  end if;

  v_ends_at := v_starts_at + make_interval(mins => v_duration);
  v_instructor := btrim(coalesce(p_instructor_name, ''));
  v_vehicle := upper(btrim(coalesce(p_vehicle_plate, '')));

  select slot.*
  into v_conflict
  from public.training_slots slot
  where slot.id is distinct from v_id
    and slot.status <> 'cancelled'
    and slot.starts_at < v_ends_at
    and slot.starts_at + make_interval(mins => slot.duration_minutes) > v_starts_at
    and (
      (
        v_instructor <> ''
        and lower(btrim(slot.instructor_name)) = lower(v_instructor)
      )
      or (
        v_vehicle <> ''
        and upper(btrim(slot.vehicle_plate)) = v_vehicle
      )
    )
  order by slot.starts_at
  limit 1;

  if v_conflict.id is not null then
    if v_instructor <> ''
       and lower(btrim(v_conflict.instructor_name)) = lower(v_instructor) then
      raise exception 'Giáo viên % đã có ca học trùng thời gian.', v_instructor;
    end if;
    raise exception 'Xe % đã có ca học trùng thời gian.', v_vehicle;
  end if;

  if v_id is null then
    insert into public.training_slots(
      session_type, starts_at, duration_minutes, location,
      instructor_name, vehicle_plate, capacity, note, status
    )
    values (
      p_session_type, v_starts_at, v_duration, btrim(coalesce(p_location, '')),
      v_instructor, v_vehicle, v_capacity, btrim(coalesce(p_note, '')), p_status
    )
    returning id into v_id;
  else
    update public.training_slots
    set session_type = p_session_type,
        starts_at = v_starts_at,
        duration_minutes = v_duration,
        location = btrim(coalesce(p_location, '')),
        instructor_name = v_instructor,
        vehicle_plate = v_vehicle,
        capacity = v_capacity,
        note = btrim(coalesce(p_note, '')),
        status = p_status,
        updated_at = now()
    where id = v_id;

    if not found then
      raise exception 'Không tìm thấy ca học.';
    end if;

    update public.student_training_sessions
    set session_type = p_session_type,
        starts_at = case when slot_segment_index is not null then starts_at else v_starts_at end,
        location = btrim(coalesce(p_location, '')),
        updated_at = now()
    where slot_id = v_id;
  end if;

  return v_id::text;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.app_student_create_training_request_segment(p_token text, p_slot_id text, p_note text, p_segment_index integer)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_me jsonb;
  v_student_id uuid;
  v_slot public.training_slots;
  v_reserved integer;
  v_id uuid;
  v_ends_at timestamptz;
  v_start_at timestamptz;
  v_segment_index integer;
  v_minutes integer;
begin
  v_me := public.app_student_me(p_token);
  if v_me->>'role' is distinct from 'student' then
    raise exception 'Chỉ tài khoản học viên được đăng ký ca học.';
  end if;
  v_student_id := (v_me->>'student_id')::uuid;
  if not exists (select 1 from public.students s where s.id = v_student_id and s.deleted_at is null and not private.app_is_motorcycle_license(s.license_class) and nullif(btrim(s.license_class),'') is not null) then
    raise exception 'Học viên không thuộc đối tượng đăng ký ca thực hành ô tô.';
  end if;

  begin
    select *
    into v_slot
    from public.training_slots
    where id = btrim(coalesce(p_slot_id, ''))::uuid
    for update;
  exception
    when invalid_text_representation then
      raise exception 'Ca học không hợp lệ.';
  end;

  if v_slot.id is null then
    raise exception 'Không tìm thấy ca học.';
  end if;
  if v_slot.allowed_student_ids is not null and not (v_student_id = any(v_slot.allowed_student_ids)) then
    raise exception 'Anh/chị không thuộc danh sách được phép đăng ký ca học này.';
  end if;
  if v_slot.status <> 'open' then
    raise exception 'Ca học này đã đóng đăng ký.';
  end if;
  -- The slot row is locked above: first valid reservation wins.
  if v_slot.split_enabled then
    v_segment_index := coalesce(p_segment_index, case when v_slot.capacity = 1 then 0 else null end);
    if v_segment_index is null or v_segment_index < 0 or v_segment_index >= v_slot.capacity then
      raise exception 'Vui lòng chọn một khung giờ học cụ thể.';
    end if;
    if private.app_training_slot_pause_reason(v_slot.id,v_segment_index) is not null then
      raise exception 'Khung giờ này đang tạm ngưng, không thể đăng ký.';
    end if;
    v_start_at := v_slot.starts_at + make_interval(mins => v_segment_index * v_slot.duration_minutes / v_slot.capacity);
    v_minutes := (v_segment_index + 1) * v_slot.duration_minutes / v_slot.capacity - v_segment_index * v_slot.duration_minutes / v_slot.capacity;
    if exists (select 1 from public.student_training_requests r where r.slot_id=v_slot.id and r.slot_segment_index=v_segment_index and r.status='pending')
       or exists (select 1 from public.student_training_sessions s where s.slot_id=v_slot.id and s.slot_segment_index=v_segment_index) then
      raise exception 'Ca học đã được đăng ký';
    end if;
  else
    if p_segment_index is not null then raise exception 'Ca học cũ không chia khung giờ.'; end if;
    v_start_at := v_slot.starts_at;
    v_minutes := v_slot.duration_minutes;
  end if;
  if v_start_at <= now() then raise exception 'Ca học này đã bắt đầu hoặc đã kết thúc.'; end if;
  if exists (select 1 from public.student_training_requests r where r.slot_id=v_slot.id and r.student_id=v_student_id and r.status='pending')
     or exists (select 1 from public.student_training_sessions s where s.slot_id=v_slot.id and s.student_id=v_student_id) then
    raise exception 'Anh/chị đã đăng ký một khung giờ trong ca học này.';
  end if;
  perform 1 from public.students where id=v_student_id for update;

  select
    (select count(*) from public.student_training_sessions where slot_id = v_slot.id)
    + (select count(*) from public.student_training_requests where slot_id = v_slot.id and status = 'pending')
  into v_reserved;

  if v_reserved >= v_slot.capacity then
    raise exception 'Ca học này đã đủ số lượng đăng ký.';
  end if;

  v_ends_at := v_start_at + make_interval(mins => v_minutes);
  if exists (
    select 1
    from public.student_training_sessions session
    left join public.training_slots other_slot on other_slot.id = session.slot_id
    where session.student_id = v_student_id
      and session.starts_at < v_ends_at
      and session.starts_at + make_interval(mins => coalesce(session.duration_minutes,other_slot.duration_minutes,120)) > v_start_at
  ) then
    raise exception 'Anh/chị đã có lịch học khác trùng thời gian với ca này.';
  end if;

  if exists (
    select 1 from public.student_training_requests r
    left join public.training_slots t on t.id=r.slot_id
    where r.student_id=v_student_id and r.status='pending' and r.requested_at < v_ends_at
      and r.requested_at + make_interval(mins=>coalesce(r.slot_segment_minutes,t.duration_minutes,120)) > v_start_at
  ) then raise exception 'Anh/chị đã có yêu cầu học khác trùng thời gian.'; end if;
  insert into public.student_training_requests(
    student_id, request_type, requested_at, note, slot_id, slot_segment_index, slot_segment_minutes
  )
  values (
    v_student_id, v_slot.session_type, v_start_at,
    btrim(coalesce(p_note, '')), v_slot.id, v_segment_index, case when v_slot.split_enabled then v_minutes else null end
  )
  returning id into v_id;

  return v_id::text;
exception
  when unique_violation then
    raise exception 'Anh/chị đã gửi yêu cầu cho ca học này.';
end;
$function$
;

CREATE OR REPLACE FUNCTION public.app_admin_review_training_request_slot(p_token text, p_request_id text, p_decision text, p_slot_id text, p_admin_note text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_request public.student_training_requests;
  v_slot public.training_slots;
  v_slot_id uuid;
  v_booked integer;
  v_session_id uuid;
  v_ends_at timestamptz;
  v_start_at timestamptz;
  v_minutes integer;
  v_session_note text;
begin
  perform public.app_require_admin(p_token);

  if coalesce(p_decision, '') not in ('approved', 'rejected') then
    raise exception 'Quyết định duyệt không hợp lệ.';
  end if;

  select *
  into v_request
  from public.student_training_requests
  where id::text = btrim(coalesce(p_request_id, ''))
  for update;

  if v_request.id is null then
    raise exception 'Không tìm thấy yêu cầu đăng ký.';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Yêu cầu này đã được xử lý.';
  end if;

  if p_decision = 'approved' then
    begin
      v_slot_id := coalesce(
        nullif(btrim(coalesce(p_slot_id, '')), '')::uuid,
        v_request.slot_id
      );
    exception
      when invalid_text_representation then
        raise exception 'Ca học không hợp lệ.';
    end;

    select *
    into v_slot
    from public.training_slots
    where id = v_slot_id
    for update;

    if v_slot.id is null then
      raise exception 'Vui lòng chọn ca học để duyệt.';
    end if;
    if not exists (select 1 from public.students s where s.id = v_request.student_id and s.deleted_at is null and not private.app_is_motorcycle_license(s.license_class) and nullif(btrim(s.license_class),'') is not null) then
      raise exception 'Học viên không thuộc đối tượng đăng ký ca thực hành ô tô.';
    end if;
    if v_slot.allowed_student_ids is not null and not (v_request.student_id = any(v_slot.allowed_student_ids)) then
      raise exception 'Học viên không thuộc danh sách được phép đăng ký ca học này.';
    end if;
    if v_slot.status <> 'open' then
      raise exception 'Ca học đã đóng đăng ký.';
    end if;
    if v_slot.split_enabled then
      if v_request.slot_id is distinct from v_slot.id or v_request.slot_segment_index is null
         or v_request.slot_segment_index < 0 or v_request.slot_segment_index >= v_slot.capacity then
        raise exception 'Yêu cầu không có khung giờ hợp lệ của ca học này.';
      end if;
      if private.app_training_slot_pause_reason(v_slot.id,v_request.slot_segment_index) is not null then
        raise exception 'Khung giờ này đang tạm ngưng, không thể duyệt.';
      end if;
      v_start_at := v_slot.starts_at + make_interval(mins => v_request.slot_segment_index * v_slot.duration_minutes / v_slot.capacity);
      v_minutes := (v_request.slot_segment_index+1)*v_slot.duration_minutes/v_slot.capacity-v_request.slot_segment_index*v_slot.duration_minutes/v_slot.capacity;
      if v_request.requested_at is distinct from v_start_at or v_request.slot_segment_minutes is distinct from v_minutes then
        raise exception 'Khung giờ đã thay đổi. Vui lòng xử lý lại yêu cầu.';
      end if;
      if exists(select 1 from public.student_training_sessions s where s.slot_id=v_slot.id and s.slot_segment_index=v_request.slot_segment_index) then
        raise exception 'Ca học đã được đăng ký';
      end if;
    else
      if v_request.slot_segment_index is not null then raise exception 'Không được chuyển khung giờ đã đặt sang ca cũ.'; end if;
      v_start_at := v_slot.starts_at;
      v_minutes := v_slot.duration_minutes;
    end if;
    if v_start_at <= now() then raise exception 'Ca học đã bắt đầu hoặc đã kết thúc.'; end if;
    perform 1 from public.students where id=v_request.student_id for update;
    if v_slot.session_type <> v_request.request_type then
      raise exception 'Nội dung ca học không phù hợp với yêu cầu.';
    end if;

    select count(*)::integer
    into v_booked
    from public.student_training_sessions
    where slot_id = v_slot.id;

    if v_booked >= v_slot.capacity then
      raise exception 'Ca học đã đủ % học viên.', v_slot.capacity;
    end if;

    v_ends_at := v_start_at + make_interval(mins => v_minutes);
    if exists (
      select 1
      from public.student_training_sessions session
      left join public.training_slots other_slot on other_slot.id = session.slot_id
      where session.student_id = v_request.student_id
        and session.starts_at < v_ends_at
        and session.starts_at + make_interval(mins=>coalesce(session.duration_minutes,other_slot.duration_minutes,120)) > v_start_at
    ) then
      raise exception 'Học viên đã có lịch khác trùng thời gian với ca này.';
    end if;

    v_session_note := concat_ws(
      ' · ',
      nullif(btrim(coalesce(v_request.note, '')), ''),
      nullif('Admin: ' || btrim(coalesce(p_admin_note, '')), 'Admin: ')
    );

    insert into public.student_training_sessions(
      student_id, session_type, starts_at, location, note, slot_id, slot_segment_index, duration_minutes
    )
    values (
      v_request.student_id, v_slot.session_type, v_start_at,
      v_slot.location, v_session_note, v_slot.id, v_request.slot_segment_index, v_minutes
    )
    returning id into v_session_id;
  end if;

  update public.student_training_requests
  set status = p_decision,
      slot_id = coalesce(v_slot_id, slot_id),
      admin_note = btrim(coalesce(p_admin_note, '')),
      approved_session_id = v_session_id,
      reviewed_at = now(),
      updated_at = now()
  where id = v_request.id;

  return jsonb_build_object(
    'id', v_request.id,
    'status', p_decision,
    'slot_id', coalesce(v_slot_id, v_request.slot_id),
    'approved_session_id', v_session_id
  );
exception
  when unique_violation then
    raise exception 'Học viên đã được xếp vào ca học này.';
end;
$function$
;

CREATE OR REPLACE FUNCTION private.app_send_training_slot_invites(p_slot_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_slot public.training_slots;
  v_count integer;
  v_title text;
  v_body text;
  v_paused text;
  v_paused_count integer;
begin
  select * into v_slot from public.training_slots where id=p_slot_id;
  if not found or v_slot.status<>'open' or v_slot.starts_at+make_interval(mins=>v_slot.duration_minutes)<=now() then return 0; end if;
  if v_slot.split_enabled then
    if not exists(select 1 from jsonb_array_elements(private.app_training_slot_segments(p_slot_id)) item where item->>'status'='available') then return 0; end if;
  else
    if v_slot.starts_at<=now() or
      (select count(*) from public.student_training_sessions where slot_id=p_slot_id)
      +(select count(*) from public.student_training_requests where slot_id=p_slot_id and status='pending')>=v_slot.capacity then return 0; end if;
  end if;
  -- Include blocked segment times (not merely the raw pause interval), and
  -- keep the notification compact; the registration screen lists every segment.
  with paused as (
    select item,row_number() over(order by (item->>'index')::integer) as rn
    from jsonb_array_elements(private.app_training_slot_segments(p_slot_id)) item
    where item->>'status'='paused'
  )
  select count(*)::integer,
    string_agg(to_char((item->>'starts_at')::timestamptz at time zone 'Asia/Ho_Chi_Minh','HH24:MI')||' – '||
      to_char((item->>'ends_at')::timestamptz at time zone 'Asia/Ho_Chi_Minh','HH24:MI')||
      ' ('||left(coalesce(item->>'pause_reason','Tạm ngưng'),60)||')', '; ' order by rn) filter (where rn<=3)
  into v_paused_count,v_paused from paused;
  v_title := 'Mời đăng ký: '||public.app_schedule_label(v_slot.session_type);
  v_body := 'Ngày '||to_char(v_slot.starts_at at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY')||
    ' · '||to_char(v_slot.starts_at at time zone 'Asia/Ho_Chi_Minh','HH24:MI')||
    ' – '||to_char((v_slot.starts_at+make_interval(mins=>v_slot.duration_minutes)) at time zone 'Asia/Ho_Chi_Minh','HH24:MI')||
    case when (v_slot.starts_at at time zone 'Asia/Ho_Chi_Minh')::date <> ((v_slot.starts_at+make_interval(mins=>v_slot.duration_minutes)) at time zone 'Asia/Ho_Chi_Minh')::date then ' ngày '||to_char((v_slot.starts_at+make_interval(mins=>v_slot.duration_minutes)) at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY') else '' end||
    case when v_slot.location<>'' then ' · Địa điểm: '||v_slot.location else '' end||
    case when v_slot.instructor_name<>'' then ' · Giáo viên: '||v_slot.instructor_name else '' end||
    case when v_paused_count>0 then ' · Tạm ngưng: '||coalesce(v_paused,'')||
      case when v_paused_count>3 then ' và '||(v_paused_count-3)::text||' khung khác' else '' end else '' end||
    '. Vui lòng chọn khung giờ còn trống và gửi yêu cầu đăng ký.';
  insert into public.app_notifications(recipient_kind,recipient_id,notification_key,category,tone,icon,title,body,href,action_label,event_at)
  select 'student',a.id,'training-slot-invite:'||v_slot.id::text,'schedule','blue','📅',v_title,v_body,
    '/hoc-vien.html?training_slot='||v_slot.id::text||'#trainingBooking','Đăng ký ngay',v_slot.starts_at
  from public.app_student_accounts a join public.students s on s.id::text=a.student_id
  where a.active and a.account_type='student' and s.deleted_at is null
    and not private.app_is_motorcycle_license(s.license_class) and nullif(btrim(s.license_class),'') is not null
    and (v_slot.allowed_student_ids is null or s.id=any(v_slot.allowed_student_ids))
    and not exists(select 1 from public.student_training_requests r where r.slot_id=v_slot.id and r.student_id=s.id and r.status='pending')
    and not exists(select 1 from public.student_training_sessions session where session.slot_id=v_slot.id and session.student_id=s.id)
  on conflict(recipient_kind,recipient_id,notification_key) do update
  set title=excluded.title,body=excluded.body,event_at=excluded.event_at,href=excluded.href,action_label=excluded.action_label
  where (app_notifications.title,app_notifications.body,app_notifications.event_at,app_notifications.href,app_notifications.action_label)
    is distinct from (excluded.title,excluded.body,excluded.event_at,excluded.href,excluded.action_label);
  get diagnostics v_count=row_count;
  return v_count;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.app_admin_save_training_slot_pauses(p_token text, p_slot_id text, p_session_type text, p_starts_at text, p_duration_minutes integer, p_location text, p_instructor_name text, p_vehicle_plate text, p_capacity integer, p_note text, p_status text, p_allowed_student_ids uuid[], p_paused_ranges jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions', 'pg_temp'
AS $function$
declare
  v_id uuid;
  v_ids uuid[];
  v_old public.training_slots;
  v_range jsonb;
  v_last integer := 0;
  v_from integer;
  v_to integer;
  v_duration integer := coalesce(p_duration_minutes,120);
  v_ranges jsonb := coalesce(p_paused_ranges,'[]'::jsonb);
begin
  perform public.app_require_admin(p_token);
  if jsonb_typeof(v_ranges) is distinct from 'array' then
    raise exception 'Khoảng tạm ngưng phải là danh sách.';
  end if;
  if jsonb_array_length(v_ranges)>30 then
    raise exception 'Tối đa 30 khoảng tạm ngưng.';
  end if;
  for v_range in select value from jsonb_array_elements(v_ranges) loop
    if jsonb_typeof(v_range) is distinct from 'object'
      or coalesce(v_range->>'start','') !~ '^[0-9]{1,4}$'
      or coalesce(v_range->>'end','') !~ '^[0-9]{1,4}$'
      or jsonb_typeof(v_range->'reason') is distinct from 'string'
      or length(btrim(v_range->>'reason')) not between 1 and 120 then
      raise exception 'Khoảng tạm ngưng không hợp lệ.';
    end if;
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('start',(value->>'start')::integer,'end',(value->>'end')::integer,'reason',btrim(value->>'reason')) order by (value->>'start')::integer),'[]'::jsonb)
    into v_ranges from jsonb_array_elements(v_ranges);
  for v_range in select value from jsonb_array_elements(v_ranges) loop
    v_from := (v_range->>'start')::integer; v_to := (v_range->>'end')::integer;
    if v_from < v_last or v_to <= v_from or v_to > v_duration then
      raise exception 'Khoảng tạm ngưng phải nằm trong ca, có giờ kết thúc sau giờ bắt đầu và không chồng nhau.';
    end if;
    v_last := v_to;
  end loop;
  if p_allowed_student_ids is not null then
    if cardinality(p_allowed_student_ids) = 0 then
      raise exception 'Vui lòng chọn ít nhất một học viên hoặc mở đăng ký cho tất cả học viên phù hợp.';
    end if;
    if exists (select 1 from unnest(p_allowed_student_ids) as selected(id) where not exists (select 1 from public.students s where s.id = selected.id and s.deleted_at is null and not private.app_is_motorcycle_license(s.license_class) and nullif(btrim(s.license_class),'') is not null)) then
      raise exception 'Danh sách có học viên không phù hợp hoặc không còn hồ sơ.';
    end if;
    select array_agg(distinct selected.id order by selected.id) into v_ids from unnest(p_allowed_student_ids) as selected(id);
  end if;

  -- Serialize edits with the existing registration/approval row lock.
  if nullif(btrim(coalesce(p_slot_id,'')), '') is not null then
    select * into v_old from public.training_slots where id = btrim(p_slot_id)::uuid for update;
    if not found then raise exception 'Không tìm thấy ca học.'; end if;
    if not v_old.split_enabled and jsonb_array_length(v_ranges)>0 then
      raise exception 'Ca cũ không chia khung giờ. Vui lòng tạo ca mới để sử dụng khoảng tạm ngưng.';
    end if;
    -- Clear only inside the locked transaction, and restore the validated
    -- ranges below. Any validation error rolls back the complete edit.
    if jsonb_array_length(v_old.paused_ranges)>0 then
      update public.training_slots set paused_ranges='[]'::jsonb where id=v_old.id;
    end if;
  end if;
  v_id := public.app_admin_save_training_slot(p_token,p_slot_id,p_session_type,p_starts_at,
    p_duration_minutes,p_location,p_instructor_name,p_vehicle_plate,p_capacity,p_note,p_status)::uuid;
  if v_ids is not null and exists (
    select 1 from public.student_training_requests r
    where r.slot_id = v_id and r.status = 'pending' and not (r.student_id = any(v_ids))
  ) then
    raise exception 'Có học viên đang chờ duyệt bị bỏ khỏi danh sách. Vui lòng xử lý yêu cầu trước khi bỏ quyền đăng ký.';
  end if;
  update public.training_slots set allowed_student_ids = v_ids, paused_ranges=v_ranges where id = v_id;
  if exists (
    select 1 from public.student_training_requests r
    where r.slot_id=v_id and r.status='pending'
      and private.app_training_slot_pause_reason(v_id,r.slot_segment_index) is not null
  ) or exists (
    select 1 from public.student_training_sessions s
    where s.slot_id=v_id
      and private.app_training_slot_pause_reason(v_id,s.slot_segment_index) is not null
  ) then
    raise exception 'Khoảng tạm ngưng trùng khung đã có học viên đăng ký hoặc được duyệt. Vui lòng xử lý lịch của học viên trước.';
  end if;
  -- Send only after final audience is saved, never while a newly inserted slot is unrestricted.
  perform private.app_send_training_slot_invites(v_id);
  return v_id::text;
end;
$function$
;

revoke all on function public.app_admin_save_training_slot_pauses(text,text,text,text,integer,text,text,text,integer,text,text,uuid[],jsonb) from public;
grant execute on function public.app_admin_save_training_slot_pauses(text,text,text,text,integer,text,text,text,integer,text,text,uuid[],jsonb) to anon,authenticated;
notify pgrst, 'reload schema';
