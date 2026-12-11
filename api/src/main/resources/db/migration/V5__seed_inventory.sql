-- Seed inventory. A seed lot is one packet, jar or harvest.
-- For lots counted in seeds, on hand = quantity - seeds sown from the lot (seed_use); the API takes
-- "on hand" from the user and stores quantity = on hand + sown, so a recount is just an edit.
CREATE TABLE seed_lot (
    id                uuid          PRIMARY KEY,
    species           text          NOT NULL CHECK (length(trim(species)) > 0),
    variety           text,
    source_type       text          CHECK (source_type IN ('purchased', 'saved', 'trade', 'wild', 'other')),
    source            text,
    lot_code          text,
    acquired_on       date,
    harvest_year      integer       CHECK (harvest_year BETWEEN 1900 AND 2200),
    quantity          numeric(12, 2) NOT NULL DEFAULT 0 CHECK (quantity >= 0),
    unit              text          NOT NULL DEFAULT 'seeds' CHECK (unit IN ('seeds', 'grams', 'packets', 'pods', 'heads')),
    low_stock_at      numeric(12, 2) CHECK (low_stock_at >= 0),
    germ_test_pct     numeric(4, 1) CHECK (germ_test_pct BETWEEN 0 AND 100),
    germ_tested_on    date,
    strat_method      text          NOT NULL DEFAULT 'none'
                                    CHECK (strat_method IN ('none', 'cold-moist', 'warm-moist', 'warm-cold', 'cold-dry', 'outdoor', 'other')),
    strat_days        integer       CHECK (strat_days >= 0),
    strat_temp_c      numeric(4, 1),
    storage           text,
    parent1_plant_id  uuid          REFERENCES plant (id) ON DELETE SET NULL,
    parent1_name      text,
    parent2_plant_id  uuid          REFERENCES plant (id) ON DELETE SET NULL,
    parent2_name      text,
    archived          boolean       NOT NULL DEFAULT false,
    notes             text,
    created_at        timestamptz   NOT NULL DEFAULT now(),
    updated_at        timestamptz   NOT NULL DEFAULT now()
);

ALTER TABLE treatment_group ADD COLUMN seed_lot_id uuid REFERENCES seed_lot (id) ON DELETE SET NULL;
CREATE INDEX treatment_group_seed_lot_idx ON treatment_group (seed_lot_id);

-- One row per treatment group that sowed from a lot, kept in step by the group upsert.
-- Deliberately no FK to the group or experiment: seeds sown stay used, and listed, after the
-- group or experiment is deleted. Keyed by group id, so restoring a deleted group (Undo) does
-- not count its seeds twice.
CREATE TABLE seed_use (
    group_id         uuid        PRIMARY KEY,
    seed_lot_id      uuid        NOT NULL REFERENCES seed_lot (id) ON DELETE CASCADE,
    experiment_id    uuid        NOT NULL,
    experiment_name  text        NOT NULL,
    group_name       text        NOT NULL,
    seeds            integer     NOT NULL DEFAULT 0 CHECK (seeds >= 0),
    sown_on          date,
    updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX seed_use_lot_idx ON seed_use (seed_lot_id);
