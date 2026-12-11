-- Latest germination figures per treatment group, for ad-hoc SQL:
--   SELECT * FROM group_germination WHERE experiment_id = '...';
CREATE VIEW group_germination AS
SELECT DISTINCT ON (c.group_id)
       g.experiment_id,
       c.group_id,
       g.name                                                     AS group_name,
       g.is_control,
       g.seeds_sown,
       o.observed_on                                              AS counted_on,
       o.observed_on - g.sow_date                                 AS days_since_sow,
       c.sprouted,
       c.alive,
       round(100.0 * c.sprouted / nullif(g.seeds_sown, 0), 1)     AS germination_pct
FROM observation_count c
JOIN observation o      ON o.id = c.observation_id
JOIN treatment_group g  ON g.id = c.group_id
WHERE c.sprouted IS NOT NULL
ORDER BY c.group_id, o.observed_on DESC, o.created_at DESC;
