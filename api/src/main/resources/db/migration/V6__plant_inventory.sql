-- Plant inventory: a plant no longer has to be part of an experiment (bought plants, cuttings,
-- keepers), and carries its own identity, where it lives, and where it came from.
ALTER TABLE plant ALTER COLUMN experiment_id DROP NOT NULL;
ALTER TABLE plant ADD CONSTRAINT plant_group_needs_experiment CHECK (group_id IS NULL OR experiment_id IS NOT NULL);
ALTER TABLE plant
    ADD COLUMN species     text,
    ADD COLUMN variety     text,
    ADD COLUMN location    text,
    ADD COLUMN source      text,
    ADD COLUMN acquired_on date,
    ADD COLUMN seed_lot_id uuid REFERENCES seed_lot (id) ON DELETE SET NULL;
CREATE INDEX plant_seed_lot_idx ON plant (seed_lot_id);
