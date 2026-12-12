-- Pelleted seed: coated in clay or similar for easier handling and sowing.
ALTER TABLE seed_lot ADD COLUMN pelleted boolean NOT NULL DEFAULT false;
