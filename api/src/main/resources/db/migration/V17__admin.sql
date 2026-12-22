-- Admins can open the admin page: who has signed up and what's been happening (never the contents of a lab).
ALTER TABLE app_user ADD COLUMN admin boolean NOT NULL DEFAULT false;

-- whoever ran the lab before sign-in existed (it becomes theirs when they sign in; see V16__owners.sql)
UPDATE app_user SET admin = true WHERE id = '00000000-0000-0000-0000-000000000001';
