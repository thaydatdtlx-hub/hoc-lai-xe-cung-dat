-- Read-only print record for a submitted course-exam assignment.
-- The private helper is not exposed to client roles. Existing examinations are unchanged.
create or replace function course_exam.read_print_record(p_round_id uuid, p_student_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path=''
as $$
declare
  a course_exam.assignments%rowtype;
  r course_exam.rounds%rowtype;
  v_birth date;
  v_cccd text;
  v_photo text;
  v_rules jsonb;
  v_questions jsonb;
  v_count integer;
  v_score integer;
  v_critical_count integer;
  v_critical_correct boolean;
begin
  select * into a from course_exam.assignments
    where round_id=p_round_id and student_id=p_student_id and submitted_at is not null;
  if not found then
    raise exception 'Chỉ in biên bản đối với bài kiểm tra đã nộp.';
  end if;
  select * into r from course_exam.rounds where id=a.round_id;
  v_rules:=course_exam.rules(a.license);
  if a.started_at is null or a.submitted_at<a.started_at or a.score is null or a.passed is null
     or a.critical_correct is null or v_rules is null
     or cardinality(a.question_ids) is distinct from (v_rules->>'count')::integer
     or (select count(distinct q.id) from unnest(a.question_ids) as q(id))<>cardinality(a.question_ids) then
    raise exception 'Bài kiểm tra chưa đủ dữ liệu để in biên bản.';
  end if;
  select
    count(*)::integer,
    count(*) filter(where x.selected=b.answer)::integer,
    count(*) filter(where q.id=a.critical_id)::integer,
    coalesce(bool_or(q.id=a.critical_id and x.selected=b.answer),false),
    jsonb_agg(jsonb_build_object(
      'position',q.ord,'question_id',q.id,'options',b.options,'selected',x.selected,
      'correct',b.answer,'critical',q.id=a.critical_id
    ) order by q.ord)
  into v_count,v_score,v_critical_count,v_critical_correct,v_questions
  from unnest(a.question_ids) with ordinality as q(id,ord)
  join course_exam.bank b on b.id=q.id
  cross join lateral (select (a.answers->>q.id::text)::integer as selected) x
  where b.options between 1 and 4 and b.answer between 1 and b.options
    and (x.selected is null or x.selected between 1 and b.options);

  -- Cross-check the immutable saved outcome before exposing any answer grid.
  -- A changed or inconsistent bank cannot silently produce a fabricated report.
  if v_count is distinct from cardinality(a.question_ids) or v_critical_count<>1
     or v_score is distinct from a.score or v_critical_correct is distinct from a.critical_correct
     or (v_score>=(v_rules->>'pass')::integer and v_critical_correct) is distinct from a.passed then
    raise exception 'Dữ liệu câu trả lời chưa khớp kết quả đã lưu. Cần đối chiếu trước khi in.';
  end if;

  select s.date_of_birth,s.cccd,
    case when s.photo_data ~ '^data:image/(jpeg|png|webp);base64,' and length(s.photo_data)<=1500000
      then s.photo_data else null end
  into v_birth,v_cccd,v_photo
  from public.students s where s.id=a.student_id and s.deleted_at is null;

  return jsonb_build_object(
    'round_id',a.round_id,'student_id',a.student_id,'title',r.title,
    'student_name',a.student_name,'student_code',a.student_code,'course',a.course,
    'license',a.license,'date_of_birth',v_birth,'cccd',v_cccd,'photo_data',v_photo,
    'started_at',a.started_at,'submitted_at',a.submitted_at,'attempt_no',1,
    'score',a.score,'passed',a.passed,'critical_correct',a.critical_correct,
    'rules',v_rules,'questions',v_questions
  );
end
$$;
revoke all on function course_exam.read_print_record(uuid,uuid) from public,anon,authenticated;

-- Opaque application sessions are checked by the same admin guard as the existing reports.
create or replace function public.app_course_exam_print_record(p_token text,p_round_id uuid,p_student_id uuid)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
begin
  perform public.app_require_admin(p_token);
  return course_exam.read_print_record(p_round_id,p_student_id);
end
$$;
revoke all on function public.app_course_exam_print_record(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.app_course_exam_print_record(text,uuid,uuid) to anon,authenticated;
notify pgrst,'reload schema';
