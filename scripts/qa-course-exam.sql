do $qa$
declare u uuid:=gen_random_uuid(); s1 uuid:=gen_random_uuid(); s2 uuid:=gen_random_uuid(); a1 uuid:=gen_random_uuid(); a2 uuid:=gen_random_uuid();
 t text:=gen_random_uuid()::text; t1 text:=gen_random_uuid()::text; t2 text:=gen_random_uuid()::text;
 r uuid:=gen_random_uuid(); r2 uuid:=gen_random_uuid(); r3 uuid:=gen_random_uuid(); j jsonb; q record; nowt timestamptz:=clock_timestamp(); expected boolean;
begin
 begin
 insert into public.app_users(id,username,password_hash,role,active) values (u,'qa_course_'||u,'not-loginable','admin',true);
 insert into public.app_sessions(token_hash,user_id,expires_at) values(extensions.digest(convert_to(t,'UTF8'),'sha256'),u,nowt+interval '1 hour');
 insert into public.students(id,student_code,owner_id,name,license_class,course) values(s1,'QA-'||s1,u,'QA STUDENT 1','B số tự động','QA'),(s2,'QA-'||s2,u,'QA STUDENT 2','A1','QA');
 insert into public.app_student_accounts(id,student_id,username,password_hash,active,account_type) values(a1,s1::text,'qa_course_'||a1,'not-loginable',true,'student'),(a2,s2::text,'qa_course_'||a2,'not-loginable',true,'student');
 insert into public.app_student_sessions(token_hash,account_id,expires_at) values(extensions.digest(convert_to(t1,'UTF8'),'sha256'),a1,nowt+interval '1 hour'),(extensions.digest(convert_to(t2,'UTF8'),'sha256'),a2,nowt+interval '1 hour');
 j:=public.app_course_exam(t,'create',jsonb_build_object('id',r,'title','QA','opens_at',nowt-interval '1 minute','closes_at',nowt+interval '1 hour','students',jsonb_build_array(s1)));
 if j->>'created'<>'true' then raise exception 'create failed'; end if;
 j:=public.app_course_exam(t,'create',jsonb_build_object('id',r));
 if j->>'created'<>'false' then raise exception 'duplicate create'; end if;
 j:=public.app_course_exam(t2,'student_list','{}');
 if jsonb_array_length(j->'rounds')<>0 then raise exception 'assignment leak'; end if;
 expected:=false; begin perform public.app_course_exam(t2,'start',jsonb_build_object('id',r)); exception when raise_exception then expected:=true; end;
 if not expected then raise exception 'unassigned started'; end if;
 expected:=false; begin perform public.app_course_exam(t1,'admin_list','{}'); exception when raise_exception then expected:=true; end;
 if not expected then raise exception 'student became admin'; end if;
 j:=public.app_course_exam(t1,'start',jsonb_build_object('id',r));
 if jsonb_array_length(j->'question_ids')<>30 then raise exception 'bad length'; end if;
 for q in select b.id,b.answer from course_exam.bank b join course_exam.assignments a on b.id=any(a.question_ids) where a.round_id=r and a.student_id=s1 loop
  j:=public.app_course_exam(t1,'answer',jsonb_build_object('id',r,'question',q.id,'answer',q.answer));
 end loop;
 j:=public.app_course_exam(t1,'submit',jsonb_build_object('id',r));
 if j->>'passed'<>'true' or j->>'score'<>'30' then raise exception 'score mismatch: %',j; end if;
 j:=public.app_course_exam(t1,'submit',jsonb_build_object('id',r));
 if j->>'score'<>'30' then raise exception 'not idempotent'; end if;
 j:=public.app_course_exam(t,'report',jsonb_build_object('id',r));
 if j->'rows'->0->>'status'<>'passed' then raise exception 'report mismatch'; end if;
 j:=public.app_course_exam(t,'create',jsonb_build_object('id',r2,'title','QA2','opens_at',nowt+interval '1 hour','closes_at',nowt+interval '2 hour','students',jsonb_build_array(s2)));
 expected:=false; begin perform public.app_course_exam(t2,'start',jsonb_build_object('id',r2)); exception when raise_exception then expected:=true; end;
 if not expected then raise exception 'early start allowed'; end if;
 j:=public.app_course_exam(t,'create',jsonb_build_object('id',r3,'title','QA3','opens_at',nowt-interval '1 minute','closes_at',nowt+interval '5 minute','students',jsonb_build_array(s2)));
 j:=public.app_course_exam(t2,'start',jsonb_build_object('id',r3));
 if jsonb_array_length(j->'question_ids')<>25 then raise exception 'bad motorcycle length'; end if;
 -- Force only the QA assignment deadline into the past; saved answers are finalized at deadline.
 update course_exam.assignments set deadline=clock_timestamp()-interval '1 second' where round_id=r3 and student_id=s2;
 j:=public.app_course_exam(t2,'answer',jsonb_build_object('id',r3,'question',(j->'question_ids'->>0)::integer,'answer',1));
 if j->>'passed'<>'false' or j->>'score'<>'0' or j->>'status'<>'failed' then raise exception 'late answer accepted: %',j; end if;
 j:=public.app_course_exam(t,'admin_list','{}');
 if not exists(select 1 from jsonb_array_elements(j->'rounds') x where x->>'id'=r::text and x->>'passed'='1') then raise exception 'bad admin summary'; end if;
 raise exception using errcode='ZX001',message='rollback all QA records';
 exception when sqlstate 'ZX001' then null;
 end;
end $qa$;
select (select count(*) from course_exam.bank) as bank_count,(select count(*) from course_exam.rounds) as rounds_after_qa,(select count(*) from course_exam.assignments) as assignments_after_qa;