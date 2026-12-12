-- Flasking (tissue culture): an experiment can be marked flasked, and a replate is a child
-- experiment of the flasked one it was subcultured from. Replates can be flasked and replated in turn.
ALTER TABLE experiment
    ADD COLUMN flasked    boolean NOT NULL DEFAULT false,
    ADD COLUMN flasked_on date,
    ADD COLUMN parent_id  uuid REFERENCES experiment (id) ON DELETE SET NULL,
    ADD CONSTRAINT experiment_flasked_on_needs_flasked CHECK (flasked_on IS NULL OR flasked),
    ADD CONSTRAINT experiment_not_own_parent CHECK (parent_id <> id);
CREATE INDEX experiment_parent_idx ON experiment (parent_id);
