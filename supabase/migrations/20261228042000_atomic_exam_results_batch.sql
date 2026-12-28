-- Atomic, scoped update of already scheduled exam results. No new schedule is invented.
create or replace function public.app_save_exam_results_batch(p_token text,p_items jsonb)
returns jsonb
language plpgsql security definer set search_path = ''
as $fn$
declare
  v_me jsonb;
  v_item jsonb;
  v_student public.students%rowtype;
  v_attempt public.student_exam_schedule_attempts%rowtype;
  v_type text;
  v_result text;
  v_parts text[];
  v_starts timestamptz;
  v_location text;
  v_note text;
  v_legacy jsonb;
  v_raw text;
  v_no integer;
  v_saved jsonb;
  v_count integer:=0;
  v_output jsonb:='[]'::jsonb;
begin
  v_me:=public.app_me(p_token);
  if coalesce(v_me->>'role','') not in ('admin','user') then
    raise exception 'Không có quyền cập nhật kết quả thi.';
  end if;
  if p_items is null or jsonb_typeof(p_items)<>'array' then
    raise exception 'Danh sách kết quả không hợp lệ.';
  end if;
  if jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'Mỗi lần lưu từ 1 đến 50 kết quả.';
  end if;
  if exists(select 1 from jsonb_array_elements(p_items) x
    where jsonb_typeof(x)<>'object' or coalesce(x->>'student_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or coalesce(x->>'exam_type','') not in ('exam','graduation')
      or coalesce(x->>'source','') not in ('saved','legacy')
      or coalesce(x->>'result','') not in ('passed','failed','absent')
      or coalesce(x->>'attempt_no','') !~ '^[1-9][0-9]?$'
      or jsonb_typeof(x->'failed_parts') is distinct from 'array') then
    raise exception 'Có kết quả hoặc mã lần thi không hợp lệ.';
  end if;
  if exists(select 1 from jsonb_array_elements(p_items) x group by x->>'student_id',x->>'exam_type' having count(*)>1) then
    raise exception 'Danh sách có nhiều kết quả cùng một kỳ thi của học viên.';
  end if;

  -- Stable lock ordering; use the same student lock as the individual schedule RPC.
  for v_item in select value from jsonb_array_elements(p_items) order by value->>'student_id',value->>'exam_type' loop
    v_type:=v_item->>'exam_type';
    v_result:=v_item->>'result';
    v_no:=(v_item->>'attempt_no')::integer;
    select * into v_student from public.students
      where id=(v_item->>'student_id')::uuid and deleted_at is null for update;
    if not found or (v_me->>'role'<>'admin' and v_student.owner_id::text is distinct from v_me->>'id') then
      raise exception 'Có học viên không thuộc quyền quản lý. Không lưu bất kỳ kết quả nào.';
    end if;
    if coalesce(v_student.course,'') is distinct from coalesce(v_item->>'expected_course','') then
      raise exception 'Khóa học đã thay đổi. Vui lòng tải lại danh sách.';
    end if;
    if v_type='graduation' and private.app_is_motorcycle_license(v_student.license_class) then
      raise exception 'A1/A không có thi tốt nghiệp.';
    end if;
    if private.app_exam_profile_result(v_type,case v_type when 'exam' then v_student.exam_status else v_student.graduation_status end) is distinct from 'scheduled' then
      raise exception 'Có hồ sơ không còn ở trạng thái chờ thi. Vui lòng đối chiếu và tải lại danh sách.';
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_student.id::text||':'||v_type,0));
    select * into v_attempt from public.student_exam_schedule_attempts
      where student_id=v_student.id and exam_type=v_type
      order by attempt_no desc limit 1 for update;
    if v_item->>'source'='saved' then
      if not found or v_attempt.id::text is distinct from v_item->>'attempt_id'
        or v_attempt.attempt_no<>v_no or v_attempt.result<>'scheduled'
        or v_attempt.updated_at is distinct from (v_item->>'expected_updated_at')::timestamptz
        or exists(select 1 from public.student_exam_schedule_attempts a
          where a.student_id=v_student.id and a.exam_type=v_type and a.result='passed') then
        raise exception 'Có lần thi đã thay đổi hoặc đã có kết quả. Vui lòng tải lại danh sách.';
      end if;
      v_starts:=v_attempt.starts_at;v_location:=v_attempt.location;v_note:=v_attempt.note;
    else
      -- A verified, unchanged, dated legacy milestone may be confirmed as attempt 1.
      -- Reject inferred or historical rows with a later recorded attempt.
      if found or v_no<>1 or v_item->>'attempt_id' is distinct from 'legacy:'||v_student.id::text||':'||v_type then
        raise exception 'Lịch cũ đã thay đổi hoặc có lần thi khác. Hãy mở hồ sơ để đối chiếu.';
      end if;
      v_legacy:=public.app_schedule_payload(v_student.notes);
      v_raw:=v_legacy->'dates'->>v_type;
      v_location:=coalesce(v_legacy->'locations'->>v_type,'');
      v_note:=coalesce(v_legacy->>'note','');
      if v_raw is null or v_raw is distinct from v_item->>'expected_legacy_date'
         or v_location is distinct from v_item->>'expected_legacy_location'
         or v_raw !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(:[0-9]{2}(\.[0-9]+)?)?(Z|[+-][0-9]{2}:[0-9]{2})?$'
         or length(btrim(v_location)) not between 1 and 255 then
        raise exception 'Lịch cũ thiếu ngày giờ hoặc địa điểm đã xác minh. Hãy cập nhật riêng.';
      end if;
      -- Original course/personal milestone forms store Vietnam-local datetime-local values.
      v_starts:=case when v_raw ~ '(Z|[+-][0-9]{2}:[0-9]{2})$' then v_raw::timestamptz
        else v_raw::timestamp at time zone 'Asia/Ho_Chi_Minh' end;
    end if;
    if v_starts is null or v_starts>now() then
      raise exception 'Không được nhập kết quả khi chưa đến giờ thi.';
    end if;
    select coalesce(array_agg(distinct part),'{}'::text[]) into v_parts
      from jsonb_array_elements_text(v_item->'failed_parts') part;
    if exists(select 1 from unnest(v_parts) part where part not in ('theory','simulation','yard','road')) then
      raise exception 'Phần thi chưa đạt không hợp lệ.';
    end if;
    if v_result<>'failed' or v_type='graduation' then
      if cardinality(v_parts)>0 then raise exception 'Phần chưa đạt chỉ dùng khi thi sát hạch bị rớt.'; end if;
    elsif private.app_is_motorcycle_license(v_student.license_class)
      and ('simulation'=any(v_parts) or 'road'=any(v_parts)) then
      raise exception 'A1/A không có Mô phỏng hoặc Đường trường.';
    end if;
    -- Reuse the authorized single-attempt RPC: notifications + status-sync trigger.
    -- Every iteration is in the same transaction; any error rolls all rows back.
    v_saved:=public.app_save_exam_schedule_attempt(p_token,v_student.id::text,v_type,v_no,v_starts,v_location,v_result,v_parts,v_note);
    perform public.app_record_audit(p_token,'exam_result_batch_updated','student_exam_schedule_attempt',v_saved->>'id',
      v_student.name,jsonb_build_object('student_id',v_student.id,'exam_type',v_type,'attempt_no',v_no,
      'previous_result','scheduled','result',v_result,'starts_at',v_starts,'failed_parts',to_jsonb(v_parts)));
    v_output:=v_output||jsonb_build_array(jsonb_build_object('id',v_saved->>'id','student_id',v_student.id,'exam_type',v_type,'attempt_no',v_no,'result',v_result));
    v_count:=v_count+1;
  end loop;
  return jsonb_build_object('updated',v_count,'results',v_output);
end
$fn$;
revoke all on function public.app_save_exam_results_batch(text,jsonb) from public,anon,authenticated;
grant execute on function public.app_save_exam_results_batch(text,jsonb) to anon,authenticated,service_role;
