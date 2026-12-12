-- Cuttings. A plant group is either sown from seed or taken as cuttings from a mother plant.
-- For cutting groups, sow_date is the day the cuttings were taken, seeds_sown the number taken, and
-- the "sprouted" counts in the log are cuttings rooted.
-- The mother links to a tracked plant (any experiment, or none) and always keeps a name, so the
-- label survives the plant being deleted, the same as hybrid parents.
ALTER TABLE treatment_group
    ADD COLUMN propagation     text NOT NULL DEFAULT 'seed' CHECK (propagation IN ('seed', 'cutting')),
    ADD COLUMN mother_plant_id uuid REFERENCES plant (id) ON DELETE SET NULL,
    ADD COLUMN mother_name     text,
    ADD CONSTRAINT group_mother_only_for_cuttings
        CHECK (propagation = 'cutting' OR (mother_plant_id IS NULL AND mother_name IS NULL)),
    ADD CONSTRAINT group_seed_lot_only_for_seed CHECK (propagation = 'seed' OR seed_lot_id IS NULL);
CREATE INDEX treatment_group_mother_idx ON treatment_group (mother_plant_id);

-- A plant marked as a mother, kept for taking cuttings. A plant cuttings were taken from counts as
-- a mother whether or not it is marked.
ALTER TABLE plant ADD COLUMN is_mother boolean NOT NULL DEFAULT false;
