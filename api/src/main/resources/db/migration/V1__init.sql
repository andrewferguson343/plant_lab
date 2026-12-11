-- Plant lab core schema.
-- Ids are client-generated UUIDs so the UI can write optimistically and PUT is an idempotent upsert.

CREATE TABLE experiment (
    id          uuid        PRIMARY KEY,
    name        text        NOT NULL CHECK (length(trim(name)) > 0),
    hypothesis  text,
    status      text        NOT NULL DEFAULT 'active' CHECK (status IN ('planning', 'active', 'done')),
    start_date  date,
    end_date    date,
    notes       text,
    created_at  timestamptz NOT NULL DEFAULT now(),
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);

-- "group" is reserved, hence treatment_group.
CREATE TABLE treatment_group (
    id             uuid        PRIMARY KEY,
    experiment_id  uuid        NOT NULL REFERENCES experiment (id) ON DELETE CASCADE,
    name           text        NOT NULL CHECK (length(trim(name)) > 0),
    is_control     boolean     NOT NULL DEFAULT false,
    color          smallint    NOT NULL DEFAULT 0 CHECK (color BETWEEN 0 AND 5),
    species        text,
    variety        text,
    medium         text,
    strat_method   text        NOT NULL DEFAULT 'none'
                               CHECK (strat_method IN ('none', 'cold-moist', 'warm-moist', 'warm-cold', 'cold-dry', 'outdoor', 'other')),
    strat_start    date,
    strat_days     integer     CHECK (strat_days >= 0),
    strat_temp_c   numeric(4, 1),
    pretreatment   text,
    sow_date       date,
    seeds_sown     integer     CHECK (seeds_sown >= 0),
    location       text,
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX treatment_group_experiment_idx ON treatment_group (experiment_id);

CREATE TABLE plant (
    id             uuid        PRIMARY KEY,
    experiment_id  uuid        NOT NULL REFERENCES experiment (id) ON DELETE CASCADE,
    group_id       uuid        REFERENCES treatment_group (id) ON DELETE CASCADE,
    tag            text        NOT NULL CHECK (length(trim(tag)) > 0),
    status         text        NOT NULL DEFAULT 'seedling'
                               CHECK (status IN ('seedling', 'growing', 'transplanted', 'flowering', 'fruiting', 'dormant', 'died', 'gave-away')),
    since          date,
    notes          text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX plant_experiment_idx ON plant (experiment_id);
CREATE INDEX plant_group_idx ON plant (group_id);

-- One lab-log entry. It can be about the whole experiment, one group, or one plant,
-- and can carry counts for any number of groups (observation_count).
CREATE TABLE observation (
    id             uuid        PRIMARY KEY,
    experiment_id  uuid        NOT NULL REFERENCES experiment (id) ON DELETE CASCADE,
    observed_on    date        NOT NULL,
    group_id       uuid        REFERENCES treatment_group (id) ON DELETE CASCADE,
    plant_id       uuid        REFERENCES plant (id) ON DELETE CASCADE,
    temp_c         numeric(4, 1),
    humidity_pct   numeric(4, 1) CHECK (humidity_pct BETWEEN 0 AND 100),
    light_hours    numeric(3, 1) CHECK (light_hours BETWEEN 0 AND 24),
    moisture       text        CHECK (moisture IN ('dry', 'moist', 'wet', 'soaked')),
    note           text,
    created_at     timestamptz NOT NULL DEFAULT now(),
    updated_at     timestamptz NOT NULL DEFAULT now(),
    CHECK (group_id IS NULL OR plant_id IS NULL)
);
CREATE INDEX observation_experiment_idx ON observation (experiment_id, observed_on);

-- Cumulative totals to date for one group, as counted in one observation.
CREATE TABLE observation_count (
    observation_id uuid    NOT NULL REFERENCES observation (id) ON DELETE CASCADE,
    group_id       uuid    NOT NULL REFERENCES treatment_group (id) ON DELETE CASCADE,
    sprouted       integer CHECK (sprouted >= 0),
    alive          integer CHECK (alive >= 0),
    PRIMARY KEY (observation_id, group_id),
    CHECK (sprouted IS NOT NULL OR alive IS NOT NULL)
);
CREATE INDEX observation_count_group_idx ON observation_count (group_id);

CREATE TABLE photo (
    id            uuid        PRIMARY KEY,
    content_type  text        NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif')),
    size_bytes    integer     NOT NULL,
    data          bytea       NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE observation_photo (
    observation_id uuid     NOT NULL REFERENCES observation (id) ON DELETE CASCADE,
    photo_id       uuid     NOT NULL REFERENCES photo (id) ON DELETE CASCADE,
    position       smallint NOT NULL,
    PRIMARY KEY (observation_id, photo_id)
);
CREATE INDEX observation_photo_photo_idx ON observation_photo (photo_id);
