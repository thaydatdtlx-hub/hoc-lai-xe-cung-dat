# Google Drive backup — phase 1
Connection-only preview. No student data export, cron, retention, deletion or restore enabled.
Production environment variables: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_DRIVE_SUPABASE_SECRET_KEY, GOOGLE_DRIVE_ACCOUNT_EMAIL. Use a dedicated server-only secret key from the production Supabase project, never replace unrelated SUPABASE_SECRET_KEY.
Registered callback: https://www.hoclaixecungdat.com/api/google-drive/callback
Scope: drive.file, offline refresh, state and PKCE. Admin role checked at both start and callback. Encrypted refresh token stored in a separate service-role-only table; do not include this table in ordinary backups. Rotating client secret requires reconnecting.
Apply docs/google-drive-backup-setup.sql only after review; verify anon and authenticated have no read/write permission and server service role can read. Preview is intentionally not given production credentials.
App-created folders are distinct from previously created folders because drive.file grants per-file access. The admin can move the new root into the earlier backup folder using Drive UI after connection.
Before real backup: update privacy policy, inventory database/Blob/Storage and explicit field exclusions, transaction-consistent snapshot, encrypted archives with separate recovery key, verification and restore test, retention 365 days after successful replacement, capacity and cron checks.
