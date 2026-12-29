-- Additive, read-only reporting. Existing exam tables, answers and results are unchanged.
begin;
create or replace function course_exam.search_key_v1(p_value text)
returns text language sql immutable set search_path='' as $$
 select translate(lower(normalize(coalesce(p_value,''),NFC)),'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ','aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyyd')
$$;
revoke all on function course_exam.search_key_v1(text) from public,anon,authenticated;

create or replace function course_exam.student_stats_v1(p_student uuid,p_now timestamptz)
returns table(student_id uuid,student_name text,student_code text,course text,license text,assigned bigint,submitted bigint,passed bigint,failed bigint,absent bigint,pending bigint,rate numeric,average numeric,last_submitted_at timestamptz)
language sql stable set search_path='' as $$
 with grouped as (
   select a.student_id,count(*) as assigned,count(a.submitted_at) as submitted,
     count(*) filter(where a.submitted_at is not null and a.passed is true) as passed,
     count(*) filter(where a.submitted_at is not null and a.passed is false) as failed,
     count(*) filter(where a.submitted_at is null and a.started_at is null and p_now>=r.closes_at) as absent,
     round(avg((a.score::numeric*100)/nullif((course_exam.rules(a.license)->>'count')::integer,0)) filter(where a.submitted_at is not null and a.score is not null),1) as average,
     max(a.submitted_at) as last_submitted_at
   from course_exam.assignments a join course_exam.rounds r on r.id=a.round_id
   where p_student is null or a.student_id=p_student
   group by a.student_id
 ), latest as (
   select distinct on (a.student_id) a.student_id,a.student_name,a.student_code,a.course,a.license
   from course_exam.assignments a join course_exam.rounds r on r.id=a.round_id
   where p_student is null or a.student_id=p_student
   order by a.student_id,r.opens_at desc,r.id desc
 )
 select g.student_id,l.student_name,l.student_code,l.course,l.license,g.assigned,g.submitted,g.passed,g.failed,g.absent,
   greatest(0,g.assigned-g.submitted-g.absent) as pending,round(g.passed::numeric*100/nullif(g.submitted,0),1) as rate,g.average,g.last_submitted_at
 from grouped g join latest l on l.student_id=g.student_id
$$;
revoke all on function course_exam.student_stats_v1(uuid,timestamptz) from public,anon,authenticated;

-- Website uses opaque session tokens. Only an actual administrator may access cross-student results.
create or replace function public.app_course_exam_student_stats_v1(p_token text,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_now timestamptz:=statement_timestamp();v_student uuid;v_offset integer:=0;v_search text;v_course text;v_license text;v_attendance text;v_result jsonb;v_summary jsonb;
begin
 perform public.app_require_admin(p_token);
 if coalesce(p_data->>'offset','')~'^[0-9]{1,7}$' then
   v_offset:=least((p_data->>'offset')::integer,1000000);
 end if;
 if p_action='list' then
   v_search:=course_exam.search_key_v1(left(btrim(coalesce(p_data->>'search','')),100));
   v_course:=left(coalesce(p_data->>'course',''),200);v_license:=left(coalesce(p_data->>'license',''),10);
   v_attendance:=coalesce(p_data->>'attendance','');
   with all_stats as materialized (select * from course_exam.student_stats_v1(null,v_now)),
   filtered as materialized (
     select * from all_stats s where
       (v_search='' or position(v_search in course_exam.search_key_v1(s.student_name||' '||s.student_code))>0)
       and (v_course='' or s.course=v_course)
       and (v_license='' or s.license=v_license)
       and (v_attendance='' or (v_attendance='absent' and s.absent>0) or (v_attendance='not_absent' and s.absent=0))
   ), page as (
     select * from filtered order by student_name,student_code,student_id offset v_offset limit 20
   )
   select jsonb_build_object('total',(select count(*) from filtered),
     'courses',coalesce((select jsonb_agg(course order by course) from (select distinct course from all_stats where course<>'') c),'[]'::jsonb),
     'rows',coalesce((select jsonb_agg(to_jsonb(p) order by p.student_name,p.student_code,p.student_id) from page p),'[]'::jsonb))
   into v_result;
   return v_result;
 elsif p_action='history' then
   if coalesce(p_data->>'student_id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Chọn học viên hợp lệ.';
   end if;
   v_student:=(p_data->>'student_id')::uuid;
   select to_jsonb(s) into v_summary from course_exam.student_stats_v1(v_student,v_now) s;
   if v_summary is null then raise exception 'Học viên chưa có bài kiểm tra được giao.';end if;
   v_attendance:=coalesce(p_data->>'status','');
   if v_attendance not in ('','absent') then raise exception 'Bộ lọc lịch sử không hợp lệ.';end if;
   select jsonb_build_object('summary',v_summary,'total',(v_summary->>(case when v_attendance='absent' then 'absent' else 'assigned' end))::bigint,
     'rows',coalesce(jsonb_agg(row order by opens_at desc,id desc),'[]'::jsonb))
   into v_result from (
     select course_exam.assignment_json(a,r,v_now) as row,r.opens_at,r.id
     from course_exam.assignments a join course_exam.rounds r on r.id=a.round_id
     where a.student_id=v_student
       and (v_attendance='' or (a.submitted_at is null and a.started_at is null and v_now>=r.closes_at))
     order by r.opens_at desc,r.id desc offset v_offset limit 20
   ) p;
   return v_result;
 else raise exception 'Thao tác thống kê không hợp lệ.';
 end if;
end $$;
revoke all on function public.app_course_exam_student_stats_v1(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.app_course_exam_student_stats_v1(text,text,jsonb) to anon,authenticated;
commit;
