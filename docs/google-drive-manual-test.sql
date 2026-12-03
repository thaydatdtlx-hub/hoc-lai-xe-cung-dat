BEGIN;
CREATE OR REPLACE FUNCTION public.app_drive_test_snapshot_v1()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
 SELECT jsonb_build_object('version',1,'captured_at',statement_timestamp(),'tables',jsonb_build_object(
 'students', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_code, owner_id, name, date_of_birth, phone, license_class, course, profile_status, online_status, cabin_status, dat_status, graduation_status, exam_status, tuition_total, paid, created_at, updated_at, deleted_at, training_center, exam_center FROM public.students) t),
 'app_student_payments', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, receipt_no, amount, payment_date, payment_method, created_by, created_at, voided_at, voided_by FROM public.app_student_payments) t),
 'app_student_exam_attempts', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, license_class, score, total, passed, critical_correct, elapsed_seconds, submitted_at, recovered_from_notification, client_completed_at FROM public.app_student_exam_attempts) t),
 'student_exam_schedule_attempts', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, exam_type, attempt_no, starts_at, location, result, failed_parts, created_by, created_at, updated_at FROM public.student_exam_schedule_attempts) t),
 'student_training_sessions', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, session_type, starts_at, location, created_at, updated_at, slot_id, instructor_name, duration_minutes, slot_segment_index FROM public.student_training_sessions) t),
 'student_training_requests', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, request_type, requested_at, status, approved_session_id, created_at, updated_at, reviewed_at, slot_id, slot_segment_index, slot_segment_minutes FROM public.student_training_requests) t),
 'training_slots', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, session_type, starts_at, duration_minutes, location, instructor_name, vehicle_plate, capacity, status, created_at, updated_at, allowed_student_ids, split_enabled FROM public.training_slots) t),
 'app_attendance_records', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, session_date, session_type, status, started_at, ended_at, actual_minutes, created_by, created_at, updated_at, training_session_id, student_checkin_at, review_status, reviewed_by, reviewed_at, attendance_source FROM public.app_attendance_records) t),
 'app_student_theory_progress', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.student_id),'[]'::jsonb) FROM (SELECT student_id, answered_count, correct_count, wrong_count, bookmarks_count, last_question_id, last_activity, created_at, updated_at FROM public.app_student_theory_progress) t)
 ));
$$;
REVOKE ALL ON FUNCTION public.app_drive_test_snapshot_v1() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_drive_test_snapshot_v1() TO service_role;
COMMIT;
