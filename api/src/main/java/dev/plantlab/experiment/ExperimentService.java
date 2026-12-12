package dev.plantlab.experiment;

import java.sql.Types;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExperimentService {

	private static final String SELECT = """
			SELECT e.*, s.*,
			       GREATEST(e.updated_at, (SELECT max(o.updated_at) FROM observation o WHERE o.experiment_id = e.id))
			         AS last_activity_at
			FROM experiment e
			JOIN experiment_summary s ON s.experiment_id = e.id
			""";

	private static final RowMapper<Experiment> MAPPER = (rs, n) -> new Experiment(Rows.uuid(rs, "id"),
			rs.getString("name"), rs.getString("hypothesis"), rs.getString("status"), Rows.date(rs, "start_date"),
			Rows.date(rs, "end_date"), rs.getString("notes"), Rows.timestamp(rs, "created_at"),
			Rows.timestamp(rs, "updated_at"), Rows.timestamp(rs, "last_activity_at"),
			new ExperimentSummary(rs.getInt("group_count"), rs.getInt("plant_count"), rs.getInt("observation_count"),
					rs.getString("species"), Rows.longValue(rs, "seeds_sown"), Rows.longValue(rs, "sprouted"),
					Rows.longValue(rs, "alive"), Rows.decimal(rs, "germination_pct"), rs.getString("best_group"),
					Rows.decimal(rs, "best_group_pct"), Rows.date(rs, "next_strat_end"),
					Rows.date(rs, "last_observed_on")));

	private final JdbcClient jdbc;

	private final ApplicationEventPublisher events;

	public ExperimentService(JdbcClient jdbc, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.events = events;
	}

	public List<Experiment> list() {
		return jdbc.sql(SELECT + " ORDER BY e.created_at").query(MAPPER).list();
	}

	public Optional<Experiment> find(UUID id) {
		return jdbc.sql(SELECT + " WHERE e.id = :id").param("id", id).query(MAPPER).optional();
	}

	public void requireExists(UUID id) {
		boolean exists = jdbc.sql("SELECT EXISTS (SELECT 1 FROM experiment WHERE id = :id)")
			.param("id", id)
			.query(Boolean.class)
			.single();
		if (!exists) {
			throw ApiException.unprocessable("Experiment " + id + " does not exist");
		}
	}

	@Transactional
	public Experiment upsert(UUID id, ExperimentInput in, String source) {
		jdbc.sql("""
				INSERT INTO experiment (id, name, hypothesis, status, start_date, end_date, notes)
				VALUES (:id, :name, :hypothesis, :status, :startDate, :endDate, :notes)
				ON CONFLICT (id) DO UPDATE SET
				  name = EXCLUDED.name, hypothesis = EXCLUDED.hypothesis, status = EXCLUDED.status,
				  start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date, notes = EXCLUDED.notes,
				  updated_at = now()
				""")
			.param("id", id)
			.param("name", in.name().strip())
			.param("hypothesis", Rows.text(in.hypothesis()), Types.VARCHAR)
			.param("status", in.status())
			.param("startDate", in.startDate(), Types.DATE)
			.param("endDate", in.endDate(), Types.DATE)
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.update();
		// Keep the experiment name in seed-lot sowing history current (it is a snapshot for after deletes).
		jdbc.sql("UPDATE seed_use SET experiment_name = :name WHERE experiment_id = :id")
			.param("name", in.name().strip())
			.param("id", id)
			.update();
		events.publishEvent(ChangeEvent.upsert("experiment", id, id, source));
		return find(id).orElseThrow();
	}

	/** Deletes the experiment and, by cascade, its groups, plants and log entries. */
	@Transactional
	public void delete(UUID id, boolean keepPlants, String source) {
		if (keepPlants) {
			// Release the plants into the inventory first, carrying over what their group knew about them.
			// SET expressions all read the row as it was, so the subqueries still see the old group_id.
			jdbc.sql("""
					UPDATE plant p SET
					  species     = coalesce(p.species, (SELECT g.species FROM treatment_group g WHERE g.id = p.group_id)),
					  variety     = coalesce(p.variety, (SELECT g.variety FROM treatment_group g WHERE g.id = p.group_id)),
					  seed_lot_id = coalesce(p.seed_lot_id, (SELECT g.seed_lot_id FROM treatment_group g WHERE g.id = p.group_id)),
					  source      = coalesce(p.source, 'Experiment: ' || e.name
					                  || coalesce(' / ' || (SELECT g.name FROM treatment_group g WHERE g.id = p.group_id), '')),
					  experiment_id = NULL, group_id = NULL, updated_at = now()
					FROM experiment e
					WHERE e.id = p.experiment_id AND e.id = :id
					""").param("id", id).update();
		}
		int rows = jdbc.sql("DELETE FROM experiment WHERE id = :id").param("id", id).update();
		if (rows > 0) {
			events.publishEvent(ChangeEvent.delete("experiment", id, id, source));
		}
	}

}
