-- Adds only. Existing rows stay as they are: cards deleted before this have no trashed_at,
-- so they never show in Trash and are never removed by the clean-up.
ALTER TABLE messages ADD COLUMN saved_at TEXT;
ALTER TABLE messages ADD COLUMN trashed_at TEXT;
CREATE INDEX IF NOT EXISTS idx_messages_trashed ON messages(trashed_at) WHERE trashed_at IS NOT NULL;
