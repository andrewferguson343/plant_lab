-- Hybrid parentage for a treatment group (a seed lot from a cross): parent 1 (seed parent) × parent 2 (pollen parent).
-- Each parent can link to a tracked plant, from any experiment, and always keeps a name, so the label
-- survives if the linked plant is deleted (the link is just cleared).
ALTER TABLE treatment_group
    ADD COLUMN parent1_plant_id uuid REFERENCES plant (id) ON DELETE SET NULL,
    ADD COLUMN parent1_name     text,
    ADD COLUMN parent2_plant_id uuid REFERENCES plant (id) ON DELETE SET NULL,
    ADD COLUMN parent2_name     text;

CREATE INDEX treatment_group_parent1_idx ON treatment_group (parent1_plant_id);
CREATE INDEX treatment_group_parent2_idx ON treatment_group (parent2_plant_id);
