-- Individually tracked plants are now mother plants (kept for cuttings) or special plants.
-- Existing plants become mothers if marked or with cuttings taken from them, special otherwise.
ALTER TABLE plant ADD COLUMN role text NOT NULL DEFAULT 'special' CHECK (role IN ('mother', 'special'));
UPDATE plant p SET role = 'mother'
 WHERE p.is_mother OR EXISTS (SELECT 1 FROM treatment_group g WHERE g.mother_plant_id = p.id);
ALTER TABLE plant DROP COLUMN is_mother;

-- Inventory: plants kept by count, one line per species and variety ("Dionaea muscipula · B52: 12").
CREATE TABLE stock (
    id          uuid        PRIMARY KEY,
    species     text        NOT NULL CHECK (length(trim(species)) > 0),
    variety     text,
    location    text,
    notes       text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX stock_key ON stock (lower(trim(species)), lower(coalesce(trim(variety), '')));

-- Every change to a line's count, dated. The count on hand is the sum of qty.
-- kind grow: plants moved in from a plant group, at most one move per group (re-saving edits it, never
-- double-counts). No FK to the group or grow: the history outlives them, with their names kept.
-- kind recount: qty is the difference, count_to the total that was counted.
CREATE TABLE stock_move (
    id               uuid        PRIMARY KEY,
    stock_id         uuid        NOT NULL REFERENCES stock (id) ON DELETE CASCADE,
    moved_on         date        NOT NULL,
    kind             text        NOT NULL CHECK (kind IN ('grow', 'bought', 'sold', 'died', 'gave-away', 'recount', 'other')),
    qty              integer     NOT NULL,
    count_to         integer     CHECK (count_to >= 0),
    group_id         uuid,
    experiment_id    uuid,
    experiment_name  text,
    group_name       text,
    note             text,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CHECK ((kind = 'grow') = (group_id IS NOT NULL)),
    CHECK ((kind = 'recount') = (count_to IS NOT NULL))
);
CREATE INDEX stock_move_stock_idx ON stock_move (stock_id, moved_on);
CREATE UNIQUE INDEX stock_move_group_idx ON stock_move (group_id) WHERE group_id IS NOT NULL;
