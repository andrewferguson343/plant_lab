-- Scientific names for seed lots and plant groups. The existing species column now holds the common name.
ALTER TABLE seed_lot ADD COLUMN scientific_name text;
ALTER TABLE treatment_group ADD COLUMN scientific_name text;
