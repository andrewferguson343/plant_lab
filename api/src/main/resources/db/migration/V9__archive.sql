-- An archived grow is kept, read-only: the API refuses changes to it and everything in it
-- (groups, plants, log entries) until it is unarchived.
ALTER TABLE experiment ADD COLUMN archived_at timestamptz;
