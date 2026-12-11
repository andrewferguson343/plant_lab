package dev.plantlab.group;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;
import dev.plantlab.experiment.ExperimentService;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class GroupService {

	/** Groups with their parents' live tags, so a renamed parent plant shows its new name everywhere. */
	private static final String SELECT = """
			SELECT g.*,
			       p1.tag AS parent1_tag, p1.experiment_id AS parent1_experiment_id,
			       p2.tag AS parent2_tag, p2.experiment_id AS parent2_experiment_id
			FROM treatment_group g
			LEFT JOIN plant p1 ON p1.id = g.parent1_plant_id
			LEFT JOIN plant p2 ON p2.id = g.parent2_plant_id
			""";

	private static final RowMapper<TreatmentGroup> MAPPER = (rs, n) -> new TreatmentGroup(Rows.uuid(rs, "id"),
			Rows.uuid(rs, "experiment_id"), rs.getString("name"), rs.getBoolean("is_control"), rs.getInt("color"),
			rs.getString("species"), rs.getString("variety"), rs.getString("medium"),
			new Stratification(rs.getString("strat_method"), Rows.date(rs, "strat_start"),
					Rows.integer(rs, "strat_days"), Rows.decimal(rs, "strat_temp_c")),
			rs.getString("pretreatment"), Rows.date(rs, "sow_date"), Rows.integer(rs, "seeds_sown"),
			rs.getString("location"), rs.getString("notes"), parent(rs, "parent1"), parent(rs, "parent2"),
			Rows.timestamp(rs, "created_at"), Rows.timestamp(rs, "updated_at"));

	private static Parent parent(ResultSet rs, String prefix) throws SQLException {
		UUID plantId = Rows.uuid(rs, prefix + "_plant_id");
		String name = rs.getString(prefix + "_name");
		if (plantId == null && name == null) {
			return null;
		}
		return new Parent(plantId, name, rs.getString(prefix + "_tag"), Rows.uuid(rs, prefix + "_experiment_id"));
	}

	private final JdbcClient jdbc;

	private final ExperimentService experiments;

	private final ApplicationEventPublisher events;

	public GroupService(JdbcClient jdbc, ExperimentService experiments, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.experiments = experiments;
		this.events = events;
	}

	public List<TreatmentGroup> listByExperiment(UUID experimentId) {
		return jdbc.sql(SELECT + " WHERE g.experiment_id = :e ORDER BY g.created_at")
			.param("e", experimentId)
			.query(MAPPER)
			.list();
	}

	public Optional<TreatmentGroup> find(UUID id) {
		return jdbc.sql(SELECT + " WHERE g.id = :id").param("id", id).query(MAPPER).optional();
	}

	/** Throws 422 unless every id is a group of the given experiment. */
	public void requireInExperiment(UUID experimentId, Collection<UUID> groupIds) {
		if (groupIds.isEmpty()) {
			return;
		}
		long found = jdbc.sql("SELECT count(*) FROM treatment_group WHERE experiment_id = :e AND id IN (:ids)")
			.param("e", experimentId)
			.param("ids", List.copyOf(groupIds))
			.query(Long.class)
			.single();
		if (found != groupIds.size()) {
			throw ApiException.unprocessable("Every group must belong to experiment " + experimentId);
		}
	}

	/** A parent to store: linked plant (must exist), and a name that defaults to the plant's tag. */
	private record ResolvedParent(UUID plantId, String name) {
		static final ResolvedParent NONE = new ResolvedParent(null, null);
	}

	private ResolvedParent resolve(ParentInput in, String which) {
		if (in == null) {
			return ResolvedParent.NONE;
		}
		String name = Rows.text(in.name());
		if (in.plantId() == null) {
			return name == null ? ResolvedParent.NONE : new ResolvedParent(null, name);
		}
		String tag = jdbc.sql("SELECT tag FROM plant WHERE id = :id")
			.param("id", in.plantId())
			.query(String.class)
			.optional()
			.orElseThrow(() -> ApiException.unprocessable(which + ": plant " + in.plantId() + " does not exist"));
		return new ResolvedParent(in.plantId(), name == null ? tag : name);
	}

	@Transactional
	public TreatmentGroup upsert(UUID id, GroupInput in, String source) {
		experiments.requireExists(in.experimentId());
		Stratification s = in.stratification();
		ResolvedParent p1 = resolve(in.parent1(), "Parent 1");
		ResolvedParent p2 = resolve(in.parent2(), "Parent 2");
		jdbc.sql("""
				INSERT INTO treatment_group (id, experiment_id, name, is_control, color, species, variety, medium,
				  strat_method, strat_start, strat_days, strat_temp_c, pretreatment, sow_date, seeds_sown, location, notes,
				  parent1_plant_id, parent1_name, parent2_plant_id, parent2_name)
				VALUES (:id, :experimentId, :name, :control, :color, :species, :variety, :medium,
				  :stratMethod, :stratStart, :stratDays, :stratTemp, :pretreatment, :sowDate, :seedsSown, :location, :notes,
				  :p1Plant, :p1Name, :p2Plant, :p2Name)
				ON CONFLICT (id) DO UPDATE SET
				  experiment_id = EXCLUDED.experiment_id, name = EXCLUDED.name, is_control = EXCLUDED.is_control,
				  color = EXCLUDED.color, species = EXCLUDED.species, variety = EXCLUDED.variety, medium = EXCLUDED.medium,
				  strat_method = EXCLUDED.strat_method, strat_start = EXCLUDED.strat_start, strat_days = EXCLUDED.strat_days,
				  strat_temp_c = EXCLUDED.strat_temp_c, pretreatment = EXCLUDED.pretreatment, sow_date = EXCLUDED.sow_date,
				  seeds_sown = EXCLUDED.seeds_sown, location = EXCLUDED.location, notes = EXCLUDED.notes,
				  parent1_plant_id = EXCLUDED.parent1_plant_id, parent1_name = EXCLUDED.parent1_name,
				  parent2_plant_id = EXCLUDED.parent2_plant_id, parent2_name = EXCLUDED.parent2_name,
				  updated_at = now()
				""")
			.param("id", id)
			.param("experimentId", in.experimentId())
			.param("name", in.name().strip())
			.param("control", in.control())
			.param("color", in.color())
			.param("species", Rows.text(in.species()), Types.VARCHAR)
			.param("variety", Rows.text(in.variety()), Types.VARCHAR)
			.param("medium", Rows.text(in.medium()), Types.VARCHAR)
			.param("stratMethod", s.method())
			.param("stratStart", s.startDate(), Types.DATE)
			.param("stratDays", s.days(), Types.INTEGER)
			.param("stratTemp", s.tempC(), Types.NUMERIC)
			.param("pretreatment", Rows.text(in.pretreatment()), Types.VARCHAR)
			.param("sowDate", in.sowDate(), Types.DATE)
			.param("seedsSown", in.seedsSown(), Types.INTEGER)
			.param("location", Rows.text(in.location()), Types.VARCHAR)
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.param("p1Plant", p1.plantId(), Types.OTHER)
			.param("p1Name", p1.name(), Types.VARCHAR)
			.param("p2Plant", p2.plantId(), Types.OTHER)
			.param("p2Name", p2.name(), Types.VARCHAR)
			.update();
		events.publishEvent(ChangeEvent.upsert("group", id, in.experimentId(), source));
		return find(id).orElseThrow();
	}

	/**
	 * Deletes the group and, by cascade, its plants, the log entries about it, and its counts in
	 * experiment-wide log entries. Groups elsewhere that used its plants as parents keep the names.
	 */
	@Transactional
	public void delete(UUID id, String source) {
		jdbc.sql("DELETE FROM treatment_group WHERE id = :id RETURNING experiment_id")
			.param("id", id)
			.query(UUID.class)
			.optional()
			.ifPresent(experimentId -> events.publishEvent(ChangeEvent.delete("group", id, experimentId, source)));
	}

}
