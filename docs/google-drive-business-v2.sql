BEGIN;
CREATE OR REPLACE FUNCTION public.app_drive_test_snapshot_v2()
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
 SELECT jsonb_build_object('version',1,'scope','business-v2','captured_at',statement_timestamp(),'tables',
 (public.app_drive_test_snapshot_v1()->'tables') || jsonb_build_object(
 'new_student_registrations', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, registration_code, full_name, phone, license_class, date_of_birth, area, preferred_start_date, preferred_contact_time, consultation_channel, learning_history, status, created_at, updated_at FROM public.new_student_registrations) t),
 'driving_refresh_registrations', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, registration_code, full_name, phone, license_status, transmission, preferred_date, preferred_time, area, status, contacted_at, scheduled_at, completed_at, created_at, updated_at, duration_hours, service_type, training_package, vehicle_hourly_rate, track_hourly_rate, base_hourly_rate, weekend_surcharge_per_hour, estimated_total FROM public.driving_refresh_registrations) t),
 'app_public_theory_exam_attempts', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, account_id, license_class, score, total, passed, critical_correct, elapsed_seconds, submitted_at, client_completed_at FROM public.app_public_theory_exam_attempts) t),
 'app_public_theory_progress', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.account_id),'[]'::jsonb) FROM (SELECT account_id, answered_count, correct_count, wrong_count, bookmarks_count, last_question_id, last_activity, created_at, updated_at FROM public.app_public_theory_progress) t),
 'app_simulation_exam_attempts', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, account_id, score, total, passed, scenario_ids, scenario_scores, elapsed_seconds, submitted_at FROM public.app_simulation_exam_attempts) t),
 'app_simulation_progress', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.account_id),'[]'::jsonb) FROM (SELECT account_id, completed_count, mastered_count, total_attempts, last_scenario_id, last_activity, created_at, updated_at FROM public.app_simulation_progress) t),
 'app_notifications', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, recipient_kind, recipient_id, category, tone, event_at, read_at, created_at, push_delivery_state, push_delivery_at, push_delivered_count, push_failed_count FROM public.app_notifications) t),
 'app_training_hour_targets', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.license_class, t.session_type),'[]'::jsonb) FROM (SELECT license_class, session_type, required_minutes, updated_by, updated_at FROM public.app_training_hour_targets) t),
 'app_tuition_config', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.license_class),'[]'::jsonb) FROM (SELECT license_class, tuition, fees, promotion_title, promotion_description, discount_amount, promotion_end, active, updated_at, updated_by FROM public.app_tuition_config) t),
 'app_student_accounts', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, account_type, active, force_change_password, created_at, updated_at, last_login_at FROM public.app_student_accounts) t),
 'app_users', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, role, active, force_change_password, created_at, updated_at, deleted_at FROM public.app_users) t),
 'app_student_profile_changes', (SELECT COALESCE(jsonb_agg(to_jsonb(t) ORDER BY t.id),'[]'::jsonb) FROM (SELECT id, student_id, student_code, reviewed_at, reviewed_by, created_at FROM public.app_student_profile_changes) t)
 ));
$$;
REVOKE ALL ON FUNCTION public.app_drive_test_snapshot_v2() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.app_drive_test_snapshot_v2() TO service_role;
COMMIT;
