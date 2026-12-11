-- Per-experiment rollup behind the experiments table on the landing page.
-- Germination counts every group with seeds sown; a group not yet counted counts as 0 sprouted.
CREATE VIEW experiment_summary AS
WITH grp AS (
    SELECT g.experiment_id,
           g.name,
           g.species,
           g.seeds_sown,
           (SELECT c.sprouted
              FROM observation_count c JOIN observation o ON o.id = c.observation_id
             WHERE c.group_id = g.id AND c.sprouted IS NOT NULL
             ORDER BY o.observed_on DESC, o.created_at DESC LIMIT 1) AS sprouted,
           (SELECT c.alive
              FROM observation_count c JOIN observation o ON o.id = c.observation_id
             WHERE c.group_id = g.id AND c.alive IS NOT NULL
             ORDER BY o.observed_on DESC, o.created_at DESC LIMIT 1) AS alive,
           g.strat_start + g.strat_days AS strat_end
      FROM treatment_group g
)
SELECT e.id                                                          AS experiment_id,
       count(grp.experiment_id)::int                                 AS group_count,
       string_agg(DISTINCT grp.species, ', ')                        AS species,
       sum(grp.seeds_sown)                                           AS seeds_sown,
       sum(grp.sprouted)                                             AS sprouted,
       sum(grp.alive)                                                AS alive,
       CASE WHEN count(grp.sprouted) FILTER (WHERE grp.seeds_sown > 0) > 0 THEN
            round(100.0 * sum(coalesce(grp.sprouted, 0)) FILTER (WHERE grp.seeds_sown > 0)
                        / sum(grp.seeds_sown) FILTER (WHERE grp.seeds_sown > 0), 1)
       END                                                           AS germination_pct,
       (array_agg(grp.name ORDER BY 1.0 * grp.sprouted / grp.seeds_sown DESC)
            FILTER (WHERE grp.sprouted IS NOT NULL AND grp.seeds_sown > 0))[1] AS best_group,
       max(round(100.0 * grp.sprouted / grp.seeds_sown, 1))
            FILTER (WHERE grp.seeds_sown > 0)                        AS best_group_pct,
       min(grp.strat_end) FILTER (WHERE grp.strat_end >= current_date) AS next_strat_end,
       (SELECT count(*) FROM plant p WHERE p.experiment_id = e.id)::int        AS plant_count,
       (SELECT count(*) FROM observation o WHERE o.experiment_id = e.id)::int  AS observation_count,
       (SELECT max(o.observed_on) FROM observation o WHERE o.experiment_id = e.id) AS last_observed_on
  FROM experiment e
  LEFT JOIN grp ON grp.experiment_id = e.id
 GROUP BY e.id;
