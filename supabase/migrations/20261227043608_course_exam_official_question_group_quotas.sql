-- Công văn 2262/CSGT-P5 (07/05/2025), mục II và Phụ lục I/III.
-- Preserve the current question bank, existing assignments, and stored results.
CREATE OR REPLACE FUNCTION course_exam.draw_questions(p_class text)
RETURNS TABLE(question_ids integer[], critical_id integer)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path TO ''
AS $fn$
DECLARE
  v_moto boolean := p_class IN ('A1','A');
  v_group record;
  v_sample integer[];
  v_regular integer[] := ARRAY[]::integer[];
  v_count integer := (course_exam.rules(p_class)->>'count')::integer;
BEGIN
  IF v_count IS NULL THEN RAISE EXCEPTION 'Hạng GPLX không hợp lệ.'; END IF;
  SELECT b.id INTO critical_id FROM course_exam.bank b
  WHERE CASE WHEN v_moto THEN b.motorcycle AND b.moto_critical ELSE b.critical END
  ORDER BY random() LIMIT 1;
  IF critical_id IS NULL THEN RAISE EXCEPTION 'Ngân hàng câu điểm liệt chưa đầy đủ.'; END IF;
  FOR v_group IN SELECT * FROM (VALUES
    (1,180,CASE WHEN p_class='C1' THEN 10 ELSE 8 END),
    (181,205,1),
    (206,263,CASE WHEN p_class='C1' THEN 2 ELSE 1 END),
    (264,300,CASE WHEN v_moto THEN 0 ELSE 1 END),
    (301,485,CASE WHEN v_moto THEN 8 WHEN p_class='B' THEN 9 ELSE 10 END),
    (486,600,CASE WHEN v_moto THEN 6 WHEN p_class='B' THEN 9 ELSE 10 END)
  ) AS groups(lo,hi,quota) WHERE quota>0
  LOOP
    SELECT array_agg(s.id) INTO v_sample FROM (
      SELECT b.id FROM course_exam.bank b
      WHERE b.id BETWEEN v_group.lo AND v_group.hi
      AND CASE WHEN v_moto THEN b.motorcycle AND NOT b.moto_critical ELSE NOT b.critical END
      ORDER BY random() LIMIT v_group.quota
    ) s;
    IF coalesce(cardinality(v_sample),0)<>v_group.quota THEN
      RAISE EXCEPTION 'Ngân hàng câu hỏi theo nhóm chưa đầy đủ.';
    END IF;
    v_regular := v_regular || v_sample;
  END LOOP;
  SELECT array_agg(x ORDER BY random()) INTO question_ids FROM unnest(v_regular || ARRAY[critical_id]) x;
  IF cardinality(question_ids)<>v_count THEN RAISE EXCEPTION 'Cấu trúc đề thi không hợp lệ.'; END IF;
  RETURN NEXT;
END $fn$;
REVOKE ALL ON FUNCTION course_exam.draw_questions(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.app_course_exam(p_token text, p_action text, p_data jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_now timestamptz; v_me jsonb; v_student uuid; v_id uuid; v_ids uuid[]; v_open timestamptz; v_close timestamptz;
 v_title text; v_round course_exam.rounds%rowtype; v_a course_exam.assignments%rowtype;
 v_q integer; v_answer integer; v_total integer; v_critical integer; v_regular integer[]; v_questions integer[];
 v_rules jsonb; v_item record; v_data jsonb; v_result jsonb;
begin
 if p_action in ('admin_list','create','report') then
   v_me:=public.app_require_admin(p_token);
   v_now:=clock_timestamp();
   if p_action='admin_list' then
     for v_item in select round_id,student_id from course_exam.assignments where submitted_at is null and started_at is not null and deadline<=v_now loop
       perform course_exam.finalize(v_item.round_id,v_item.student_id,v_now);
     end loop;
     return jsonb_build_object('now',v_now,'students',coalesce((
       select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'code',s.student_code,'course',s.course,'license',course_exam.license_key(s.license_class),
       'eligible',course_exam.license_key(s.license_class) is not null and exists(select 1 from public.app_student_accounts a where a.student_id=s.id::text and a.active and a.account_type='student')) order by s.course,s.name) from public.students s where s.deleted_at is null
     ),'[]'::jsonb),'rounds',coalesce((
       select jsonb_agg(row order by row->>'opens_at' desc) from (
         select jsonb_build_object('id',r.id,'title',r.title,'opens_at',r.opens_at,'closes_at',r.closes_at,
         'status',case when v_now<r.opens_at then 'scheduled' when v_now>=r.closes_at then 'closed' else 'open' end,
         'total',count(a.student_id),'submitted',count(a.submitted_at),'passed',count(*) filter(where a.passed),
         'failed',count(*) filter(where a.passed=false),'absent',count(*) filter(where v_now>=r.closes_at and a.started_at is null)) as row
         from course_exam.rounds r join course_exam.assignments a on a.round_id=r.id group by r.id
       ) x
     ),'[]'::jsonb));
   elsif p_action='create' then
     v_id:=(p_data->>'id')::uuid;
     select * into v_round from course_exam.rounds where id=v_id;
     if found then
       if v_round.created_by::text is distinct from v_me->>'id' then raise exception 'Mã đợt không hợp lệ.'; end if;
       return jsonb_build_object('id',v_id,'created',false);
     end if;
     v_title:=trim(coalesce(p_data->>'title','')); v_open:=(p_data->>'opens_at')::timestamptz; v_close:=(p_data->>'closes_at')::timestamptz;
     if v_id is null or length(v_title)<1 or length(v_title)>150 or v_open is null or v_close is null or v_close<=v_now or v_close<=v_open then
       raise exception 'Tên và thời gian mở/đóng đề không hợp lệ.';
     end if;
     if jsonb_typeof(p_data->'students') is distinct from 'array' then raise exception 'Chọn học viên.'; end if;
     select array_agg(distinct x::uuid) into v_ids from jsonb_array_elements_text(p_data->'students') x;
     if coalesce(cardinality(v_ids),0) not between 1 and 500 then raise exception 'Chọn từ 1 đến 500 học viên.'; end if;
     if (select count(*) from public.students s where s.id=any(v_ids) and s.deleted_at is null and course_exam.license_key(s.license_class) is not null and exists(select 1 from public.app_student_accounts a where a.student_id=s.id::text and a.active and a.account_type='student'))<>cardinality(v_ids) then
       raise exception 'Có học viên không có tài khoản hoạt động hoặc hạng GPLX không hợp lệ.';
     end if;
     insert into course_exam.rounds(id,title,opens_at,closes_at,created_by) values(v_id,v_title,v_open,v_close,(v_me->>'id')::uuid) on conflict(id) do nothing;
     if not found then
       if not exists(select 1 from course_exam.rounds where id=v_id and created_by::text=v_me->>'id') then raise exception 'Mã đợt không hợp lệ.'; end if;
       return jsonb_build_object('id',v_id,'created',false);
     end if;
     insert into course_exam.assignments(round_id,student_id,student_name,student_code,course,license)
       select v_id,s.id,s.name,s.student_code,s.course,course_exam.license_key(s.license_class) from public.students s where s.id=any(v_ids);
     for v_item in select unnest(v_ids) as sid loop
       perform public.app_notify_student_v2(v_item.sid,'course-exam:'||v_id::text,'theory','blue','📋','Đợt kiểm tra khóa học: '||v_title,
       'Mở đề: '||to_char(v_open at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI')||' · Đóng đề: '||to_char(v_close at time zone 'Asia/Ho_Chi_Minh','DD/MM/YYYY HH24:MI'),
       '/dot-kiem-tra.html','Xem đợt kiểm tra',v_open);
     end loop;
     return jsonb_build_object('id',v_id,'created',true);
   else
     v_id:=(p_data->>'id')::uuid;
     for v_item in select round_id,student_id from course_exam.assignments where round_id=v_id and started_at is not null and submitted_at is null and deadline<=v_now loop
       perform course_exam.finalize(v_item.round_id,v_item.student_id,v_now);
     end loop;
     select * into v_round from course_exam.rounds where id=v_id;
     if not found then raise exception 'Không tìm thấy đợt kiểm tra.'; end if;
     return jsonb_build_object('title',v_round.title,'rows',coalesce((select jsonb_agg(course_exam.assignment_json(a,v_round,v_now) order by a.student_name) from course_exam.assignments a where a.round_id=v_id),'[]'::jsonb));
   end if;
 end if;
 -- Student only, never a public theory or manager account.
 v_me:=public.app_student_me(p_token);
 if v_me->>'role' is distinct from 'student' or v_me->>'student_id' is null then raise exception 'Chỉ học viên được giao mới được tham gia.'; end if;
 v_student:=(v_me->>'student_id')::uuid;
 if not exists(select 1 from public.students where id=v_student and deleted_at is null) then raise exception 'Hồ sơ không hoạt động.'; end if;
 v_now:=clock_timestamp();
 if p_action='student_list' then
   for v_item in select round_id,student_id from course_exam.assignments where student_id=v_student and started_at is not null and submitted_at is null and deadline<=v_now loop
     perform course_exam.finalize(v_item.round_id,v_student,v_now);
   end loop;
   return jsonb_build_object('now',v_now,'rounds',coalesce((select jsonb_agg(course_exam.assignment_json(a,r,v_now) order by r.opens_at desc) from course_exam.assignments a join course_exam.rounds r on r.id=a.round_id where a.student_id=v_student),'[]'::jsonb));
 end if;
 if p_action not in ('start','answer','submit') then raise exception 'Thao tác không hợp lệ.'; end if;
 v_id:=(p_data->>'id')::uuid;
 select * into v_a from course_exam.assignments where round_id=v_id and student_id=v_student for update;
 if not found then raise exception 'Bạn không được giao đợt kiểm tra này.'; end if;
 select * into v_round from course_exam.rounds where id=v_id;
 v_now:=clock_timestamp();
 v_rules:=course_exam.rules(v_a.license);
 if v_a.started_at is null then
   if p_action<>'start' then raise exception 'Bài thi chưa bắt đầu.'; end if;
   if v_now<v_round.opens_at then raise exception 'Chưa đến giờ mở đề.'; end if;
   if v_now>=v_round.closes_at then raise exception 'Đợt kiểm tra đã đóng.'; end if;
   v_total:=(v_rules->>'count')::integer;
   select d.question_ids,d.critical_id into v_questions,v_critical from course_exam.draw_questions(v_a.license) d;
   if cardinality(v_questions)<>v_total or v_critical is null then raise exception 'Ngân hàng đề chưa đầy đủ.'; end if;
   update course_exam.assignments set started_at=v_now,deadline=least(v_round.closes_at,v_now+make_interval(mins=>(v_rules->>'minutes')::integer)),question_ids=v_questions,critical_id=v_critical where round_id=v_id and student_id=v_student returning * into v_a;
 end if;
 if v_a.submitted_at is null and v_now>=v_a.deadline then
   perform course_exam.finalize(v_id,v_student,v_now);
 elsif v_a.submitted_at is null and p_action='answer' then
   v_q:=(p_data->>'question')::integer;v_answer:=(p_data->>'answer')::integer;
   if v_q is null or not v_q=any(v_a.question_ids) or v_answer is null or not exists(select 1 from course_exam.bank b where b.id=v_q and v_answer between 1 and b.options) then raise exception 'Câu trả lời không hợp lệ.'; end if;
   update course_exam.assignments set answers=jsonb_set(answers,array[v_q::text],to_jsonb(v_answer),true) where round_id=v_id and student_id=v_student;
 elsif v_a.submitted_at is null and p_action='submit' then
   perform course_exam.finalize(v_id,v_student,v_now);
 end if;
 select * into v_a from course_exam.assignments where round_id=v_id and student_id=v_student;
 v_result:=course_exam.assignment_json(v_a,v_round,v_now);
 return v_result||jsonb_build_object('now',v_now,'question_ids',v_a.question_ids,'answers',v_a.answers,
 'elapsed',greatest(0,floor(extract(epoch from coalesce(v_a.submitted_at,v_now)-v_a.started_at)))::integer);
end $function$;

DO $qa$
DECLARE k text; n integer; q record; v_counts integer[]; v_expected integer[]; v_distinct integer; v_critical integer; v_bad integer; prev integer[];
BEGIN
 FOREACH k IN ARRAY ARRAY['A1','A','B','C1'] LOOP
  prev:=NULL;
  v_expected:=CASE WHEN k IN ('A1','A') THEN ARRAY[8,1,1,0,8,6] WHEN k='B' THEN ARRAY[8,1,1,1,9,9] ELSE ARRAY[10,1,2,1,10,10] END;
  FOR n IN 1..100 LOOP
   SELECT * INTO q FROM course_exam.draw_questions(k);
   SELECT count(DISTINCT x) INTO v_distinct FROM unnest(q.question_ids) x;
   SELECT count(*) FILTER(WHERE CASE WHEN k IN ('A1','A') THEN b.moto_critical ELSE b.critical END),
          count(*) FILTER(WHERE k IN ('A1','A') AND NOT b.motorcycle),
          ARRAY[count(*) FILTER(WHERE b.id BETWEEN 1 AND 180 AND b.id<>q.critical_id),
                count(*) FILTER(WHERE b.id BETWEEN 181 AND 205 AND b.id<>q.critical_id),
                count(*) FILTER(WHERE b.id BETWEEN 206 AND 263 AND b.id<>q.critical_id),
                count(*) FILTER(WHERE b.id BETWEEN 264 AND 300 AND b.id<>q.critical_id),
                count(*) FILTER(WHERE b.id BETWEEN 301 AND 485 AND b.id<>q.critical_id),
                count(*) FILTER(WHERE b.id BETWEEN 486 AND 600 AND b.id<>q.critical_id)]::integer[]
   INTO v_critical,v_bad,v_counts FROM course_exam.bank b WHERE b.id=ANY(q.question_ids);
   IF v_distinct<>(course_exam.rules(k)->>'count')::integer OR v_critical<>1 OR v_bad<>0 OR v_counts<>v_expected OR NOT q.critical_id=ANY(q.question_ids) THEN
      RAISE EXCEPTION 'QA failed for %: % vs %', k,v_counts,v_expected;
   END IF;
   IF prev IS NOT NULL AND prev=q.question_ids THEN RAISE EXCEPTION 'Identical draw for %',k; END IF;
   prev:=q.question_ids;
  END LOOP;
 END LOOP;
END $qa$;
