-- Apply only after review. No actual tokens in source.
BEGIN;
CREATE TABLE IF NOT EXISTS public.app_drive_backup_connection (
 id integer PRIMARY KEY CHECK (id=1), email text NOT NULL,
 refresh_cipher text NOT NULL, root_id text NOT NULL, latest_id text NOT NULL,
 history_id text NOT NULL, logs_id text NOT NULL,
 connected_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.app_drive_backup_connection ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.app_drive_backup_connection FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.app_drive_backup_connection TO service_role;
COMMIT;
