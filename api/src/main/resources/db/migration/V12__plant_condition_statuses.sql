-- More plant statuses: healthy, poor (struggling), and ready (to plant out, sell or give away).
ALTER TABLE plant DROP CONSTRAINT plant_status_check;
ALTER TABLE plant ADD CONSTRAINT plant_status_check CHECK (status IN
    ('seedling', 'growing', 'healthy', 'poor', 'ready', 'transplanted', 'flowering', 'fruiting', 'dormant', 'died', 'gave-away'));
