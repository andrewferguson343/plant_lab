package dev.plantlab.experiment;

import java.sql.Types;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ExperimentService {

	private static final String SELECT = """
			SELECT e.*, s.*, par.name AS parent_name,
			       (SELECT count(*) FROM experiment c WHERE c.parent_id = e.id)::int AS replate_count,
			       GREATEST(e.updated_at, (SELECT max(o.updated_at) FROM observation o WHERE o.experiment_id = e.id))
			         AS last_activity_at
			FROM experiment e
			JOIN experiment_summary s ON s.experiment_id = e.id
			LEFT JOIN experiment par ON par.id = e.parent_id
			""";

	private static final RowMapper<Experiment> MAPPER = (rs, n) -> new Experiment(Rows.uuid(rs, "id"),
			rs.getString("name"), rs.getString("hypothesis"), rs.getString("status"), Rows.date(rs, "start_date"),
			Rows.date(rs, "end_date"), rs.getString("notes"), rs.getBoolean("flasked"), Rows.date(rs, "flasked_on"),
			Rows.uuid(rs, "parent_id"), rs.getString("parent_name"), rs.getInt("replate_count"), Rows.timestamp(rs, "archived_at"), Rows.timestamp(rs, "created_at"),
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

	/** Throws 409 if the grow is archived. A null or unknown id passes. */
	public void requireEditable(UUID id) {
		if (id == null) {
			return;
		}
		jdbc.sql("SELECT name FROM experiment WHERE id = :id AND archived_at IS NOT NULL")
			.param("id", id)
			.query(String.class)
			.optional()
			.ifPresent(name -> {
				throw new ApiException(HttpStatus.CONFLICT, "“" + name + "” is archived. Unarchive it to make changes.");
			});
	}

	/** Throws 409 if the row of {@code table} with this id belongs to an archived grow. */
	public void requireEditableRow(String table, UUID rowId) {
		List<UUID> owner = jdbc.sql("SELECT experiment_id FROM " + table + " WHERE id = :id")
			.param("id", rowId)
			.query((rs, n) -> Rows.uuid(rs, "experiment_id"))
			.list();
		if (!owner.isEmpty()) {
			requireEditable(owner.getFirst());
		}
	}

	/** Archives or unarchives the grow: its data stays, read-only while archived. */
	@Transactional
	public Experiment setArchived(UUID id, boolean archived, String source) {
		int rows = jdbc.sql(archived
				? "UPDATE experiment SET archived_at = coalesce(archived_at, now()), updated_at = now() WHERE id = :id"
				: "UPDATE experiment SET archived_at = NULL, updated_at = now() WHERE id = :id")
			.param("id", id)
			.update();
		if (rows == 0) {
			throw ApiException.notFound("Experiment");
		}
		events.publishEvent(ChangeEvent.upsert("experiment", id, id, source));
		return find(id).orElseThrow();
	}

	@Transactional
	public Experiment upsert(UUID id, ExperimentInput in, String source) {
		requireEditable(id);
		checkLineage(id, in);
		jdbc.sql("""
				INSERT INTO experiment (id, name, hypothesis, status, start_date, end_date, notes, flasked, flasked_on, parent_id)
				VALUES (:id, :name, :hypothesis, :status, :startDate, :endDate, :notes, :flasked, :flaskedOn, :parentId)
				ON CONFLICT (id) DO UPDATE SET
				  name = EXCLUDED.name, hypothesis = EXCLUDED.hypothesis, status = EXCLUDED.status,
				  start_date = EXCLUDED.start_date, end_date = EXCLUDED.end_date, notes = EXCLUDED.notes,
				  flasked = EXCLUDED.flasked, flasked_on = EXCLUDED.flasked_on, parent_id = EXCLUDED.parent_id,
				  updated_at = now()
				""")
			.param("id", id)
			.param("name", in.name().strip())
			.param("hypothesis", Rows.text(in.hypothesis()), Types.VARCHAR)
			.param("status", in.status())
			.param("startDate", in.startDate(), Types.DATE)
			.param("endDate", in.endDate(), Types.DATE)
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.param("flasked", in.flasked())
			.param("flaskedOn", in.flasked() ? in.flaskedOn() : null, Types.DATE)
			.param("parentId", in.parentId(), Types.OTHER)
			.update();
		// Keep the experiment name in seed-lot sowing history current (it is a snapshot for after deletes).
		jdbc.sql("UPDATE seed_use SET experiment_name = :name WHERE experiment_id = :id")
			.param("name", in.name().strip())
			.param("id", id)
			.update();
		events.publishEvent(ChangeEvent.upsert("experiment", id, id, source));
		return find(id).orElseThrow();
	}

	/**
	 * A replate's parent must exist, be flasked, and not be the experiment itself or one of its own replates
	 * (down any number of generations). An experiment with replates must stay flasked.
	 */
	private void checkLineage(UUID id, ExperimentInput in) {
		UUID parentId = in.parentId();
		if (parentId != null) {
			if (parentId.equals(id)) {
				throw ApiException.unprocessable("An experiment can't be a replate of itself");
			}
			Boolean flasked = jdbc.sql("SELECT flasked FROM experiment WHERE id = :id")
				.param("id", parentId)
				.query(Boolean.class)
				.optional()
				.orElseThrow(() -> ApiException.unprocessable("Experiment " + parentId + " does not exist"));
			if (!flasked) {
				throw ApiException.unprocessable("Only a flasked experiment can be replated. Mark the parent flasked first.");
			}
			boolean cycle = jdbc.sql("""
					WITH RECURSIVE up AS (
					  SELECT id, parent_id FROM experiment WHERE id = :parentId
					  UNION
					  SELECT e.id, e.parent_id FROM experiment e JOIN up ON e.id = up.parent_id
					)
					SELECT EXISTS (SELECT 1 FROM up WHERE id = :id)
					""").param("parentId", parentId).param("id", id).query(Boolean.class).single();
			if (cycle) {
				throw ApiException.unprocessable("That experiment is a replate of this one, so it can't be its parent");
			}
		}
		if (!in.flasked()) {
			int replates = jdbc.sql("SELECT count(*) FROM experiment WHERE parent_id = :id")
				.param("id", id)
				.query(Integer.class)
				.single();
			if (replates > 0) {
				throw ApiException.unprocessable("This experiment has " + replates + " replate" + (replates == 1 ? "" : "s")
						+ ", so it must stay flasked");
			}
		}
	}

	/** Deletes the experiment and, by cascade, its groups, plants and log entries. Its replates stay, without a parent. */
	@Transactional
	public void delete(UUID id, boolean keepPlants, String source) {
		requireEditable(id);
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
