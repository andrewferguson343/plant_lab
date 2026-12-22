-- What admins can do about an account or a public lab, people's reports of public labs, and a record of it all.

ALTER TABLE app_user
  ADD COLUMN suspended_at timestamptz,
  ADD COLUMN suspended_reason text CHECK (length(suspended_reason) <= 500),
  -- an admin turned the public link off, and its owner can't turn it back on
  ADD COLUMN public_blocked boolean NOT NULL DEFAULT false;

CREATE TABLE site_setting (
  key   text PRIMARY KEY,
  value text NOT NULL
);
INSERT INTO site_setting (key, value) VALUES ('signups_open', 'true');

CREATE TABLE lab_report (
  id          uuid PRIMARY KEY,
  owner_id    uuid NOT NULL REFERENCES app_user ON DELETE CASCADE,
  reason      text NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
  reporter_id uuid REFERENCES app_user ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES app_user ON DELETE SET NULL,
  resolution  text
);
CREATE INDEX lab_report_open_idx ON lab_report (created_at DESC) WHERE resolved_at IS NULL;
CREATE INDEX lab_report_owner_idx ON lab_report (owner_id);

-- kept when either side's account is deleted: the names are copied in
CREATE TABLE admin_log (
  id          bigserial PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  admin_id    uuid,
  admin_name  text NOT NULL,
  action      text NOT NULL,
  target_id   uuid,
  target_name text,
  detail      text
);
CREATE INDEX admin_log_at_idx ON admin_log (at DESC);
