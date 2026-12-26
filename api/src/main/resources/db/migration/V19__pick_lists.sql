-- Values someone keeps on hand for a free-text field (media, suppliers, ...), offered first in its suggestions,
-- and values they've hidden from suggestions (typos, one-offs) without touching the rows that used them.
CREATE TABLE pick_value (
  owner_id uuid    NOT NULL REFERENCES app_user ON DELETE CASCADE,
  kind     text    NOT NULL CHECK (kind IN ('media', 'pretreatments', 'suppliers', 'origins', 'locations', 'storage')),
  value    text    NOT NULL CHECK (length(value) BETWEEN 1 AND 300 AND value = trim(value)),
  hidden   boolean NOT NULL DEFAULT false,
  position int     NOT NULL
);
CREATE UNIQUE INDEX pick_value_key ON pick_value (owner_id, kind, lower(value));
