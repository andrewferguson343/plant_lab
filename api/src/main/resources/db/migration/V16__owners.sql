-- Separate labs: every row belongs to one user, and references never cross from one lab into another.
-- Foreign keys between lab tables include owner_id, so Postgres itself refuses, say, a group of Bob's
-- that sows from Alice's seed lot, whatever the service code does.
--
-- Rows from before sign-in go to a placeholder user. Whoever first signs in with the verified address
-- in plantlab.owner-email becomes that user (UserService), so nothing has to move.

INSERT INTO app_user (id, name)
SELECT '00000000-0000-0000-0000-000000000001', 'Unclaimed lab'
 WHERE EXISTS (SELECT 1 FROM experiment) OR EXISTS (SELECT 1 FROM seed_lot) OR EXISTS (SELECT 1 FROM plant)
    OR EXISTS (SELECT 1 FROM stock) OR EXISTS (SELECT 1 FROM task) OR EXISTS (SELECT 1 FROM photo)
    OR EXISTS (SELECT 1 FROM seed_use);

DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['experiment', 'treatment_group', 'plant', 'observation', 'observation_count', 'photo',
                             'observation_photo', 'seed_lot', 'seed_use', 'stock', 'stock_move', 'task'] LOOP
        EXECUTE format('ALTER TABLE %I ADD COLUMN owner_id uuid REFERENCES app_user (id) ON DELETE CASCADE', t);
        EXECUTE format('UPDATE %I SET owner_id = %L', t, '00000000-0000-0000-0000-000000000001');
        EXECUTE format('ALTER TABLE %I ALTER COLUMN owner_id SET NOT NULL', t);
    END LOOP;
    -- what other tables point at: (id, owner_id), so a reference carries its owner
    FOREACH t IN ARRAY ARRAY['experiment', 'treatment_group', 'plant', 'observation', 'photo', 'seed_lot', 'stock'] LOOP
        EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I UNIQUE (id, owner_id)', t, t || '_owner_key');
    END LOOP;
END $$;

-- References, now within one lab. "SET NULL (col)" clears only the reference, never the owner.
ALTER TABLE experiment
    DROP CONSTRAINT experiment_parent_id_fkey,
    ADD FOREIGN KEY (parent_id, owner_id) REFERENCES experiment (id, owner_id) ON DELETE SET NULL (parent_id);

ALTER TABLE treatment_group
    DROP CONSTRAINT treatment_group_experiment_id_fkey,
    DROP CONSTRAINT treatment_group_mother_plant_id_fkey,
    DROP CONSTRAINT treatment_group_parent1_plant_id_fkey,
    DROP CONSTRAINT treatment_group_parent2_plant_id_fkey,
    DROP CONSTRAINT treatment_group_seed_lot_id_fkey,
    ADD FOREIGN KEY (experiment_id, owner_id) REFERENCES experiment (id, owner_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (mother_plant_id, owner_id) REFERENCES plant (id, owner_id) ON DELETE SET NULL (mother_plant_id),
    ADD FOREIGN KEY (parent1_plant_id, owner_id) REFERENCES plant (id, owner_id) ON DELETE SET NULL (parent1_plant_id),
    ADD FOREIGN KEY (parent2_plant_id, owner_id) REFERENCES plant (id, owner_id) ON DELETE SET NULL (parent2_plant_id),
    ADD FOREIGN KEY (seed_lot_id, owner_id) REFERENCES seed_lot (id, owner_id) ON DELETE SET NULL (seed_lot_id);

ALTER TABLE plant
    DROP CONSTRAINT plant_experiment_id_fkey,
    DROP CONSTRAINT plant_group_id_fkey,
    DROP CONSTRAINT plant_seed_lot_id_fkey,
    ADD FOREIGN KEY (experiment_id, owner_id) REFERENCES experiment (id, owner_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (group_id, owner_id) REFERENCES treatment_group (id, owner_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (seed_lot_id, owner_id) REFERENCES seed_lot (id, owner_id) ON DELETE SET NULL (seed_lot_id);

ALTER TABLE observation
    DROP CONSTRAINT observation_experiment_id_fkey,
    DROP CONSTRAINT observation_group_id_fkey,
    DROP CONSTRAINT observation_plant_id_fkey,
    ADD FOREIGN KEY (experiment_id, owner_id) REFERENCES experiment (id, owner_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (group_id, owner_id) REFERENCES treatment_group (id, owner_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (plant_id, owner_id) REFERENCES plant (id, owner_id) ON DELETE CASCADE;

ALTER TABLE observation_count
    DROP CONSTRAINT observation_count_observation_id_fkey,
    DROP CONSTRAINT observation_count_group_id_fkey,
    ADD FOREIGN KEY (observation_id, owner_id) REFERENCES observation (id, owner_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (group_id, owner_id) REFERENCES treatment_group (id, owner_id) ON DELETE CASCADE;

ALTER TABLE observation_photo
    DROP CONSTRAINT observation_photo_observation_id_fkey,
    DROP CONSTRAINT observation_photo_photo_id_fkey,
    ADD FOREIGN KEY (observation_id, owner_id) REFERENCES observation (id, owner_id) ON DELETE CASCADE,
    ADD FOREIGN KEY (photo_id, owner_id) REFERENCES photo (id, owner_id) ON DELETE CASCADE;

ALTER TABLE seed_lot
    DROP CONSTRAINT seed_lot_parent1_plant_id_fkey,
    DROP CONSTRAINT seed_lot_parent2_plant_id_fkey,
    ADD FOREIGN KEY (parent1_plant_id, owner_id) REFERENCES plant (id, owner_id) ON DELETE SET NULL (parent1_plant_id),
    ADD FOREIGN KEY (parent2_plant_id, owner_id) REFERENCES plant (id, owner_id) ON DELETE SET NULL (parent2_plant_id);

-- seed_use and grow moves are keyed by group id with no FK (they outlive the group), so the key needs the owner:
-- otherwise a group of Bob's reusing the id of a deleted group of Alice's would take over her history
ALTER TABLE seed_use
    DROP CONSTRAINT seed_use_pkey,
    DROP CONSTRAINT seed_use_seed_lot_id_fkey,
    ADD PRIMARY KEY (owner_id, group_id),
    ADD FOREIGN KEY (seed_lot_id, owner_id) REFERENCES seed_lot (id, owner_id) ON DELETE CASCADE;

ALTER TABLE stock_move
    DROP CONSTRAINT stock_move_stock_id_fkey,
    ADD FOREIGN KEY (stock_id, owner_id) REFERENCES stock (id, owner_id) ON DELETE CASCADE;
DROP INDEX stock_move_group_idx;
CREATE UNIQUE INDEX stock_move_group_idx ON stock_move (owner_id, group_id) WHERE group_id IS NOT NULL;

ALTER TABLE task
    DROP CONSTRAINT task_experiment_id_fkey,
    ADD FOREIGN KEY (experiment_id, owner_id) REFERENCES experiment (id, owner_id) ON DELETE SET NULL (experiment_id);

-- one stock line per species and variety, per lab
DROP INDEX stock_key;
CREATE UNIQUE INDEX stock_key ON stock (owner_id, lower(trim(species)), lower(coalesce(trim(variety), '')));

-- lists are per lab
CREATE INDEX experiment_owner_idx ON experiment (owner_id);
CREATE INDEX seed_lot_owner_idx ON seed_lot (owner_id);
CREATE INDEX plant_owner_idx ON plant (owner_id);
CREATE INDEX photo_owner_idx ON photo (owner_id);
DROP INDEX task_due_idx;
CREATE INDEX task_due_idx ON task (owner_id, due_on) WHERE done_at IS NULL;
