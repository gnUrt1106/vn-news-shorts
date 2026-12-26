-- 0004_user_request_note.sql: Add optional intro note for pending member requests
ALTER TABLE users ADD COLUMN request_note TEXT NOT NULL DEFAULT '';
