package dev.plantlab.group;

import java.sql.Types;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashSet;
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
			       p2.tag AS parent2_tag, p2.experiment_id AS parent2_experiment_id,
			       pm.tag AS mother_tag, pm.experiment_id AS mother_experiment_id,
			       NULLIF(concat_ws(' · ', sl.species, sl.variety, sl.lot_code), '') AS seed_lot_label,
			       sm.stock_id AS stock_id, sm.qty AS stock_qty, sm.moved_on AS stock_moved_on
			FROM treatment_group g
			LEFT JOIN plant p1 ON p1.id = g.parent1_plant_id
			LEFT JOIN plant p2 ON p2.id = g.parent2_plant_id
			LEFT JOIN plant pm ON pm.id = g.mother_plant_id
			LEFT JOIN stock_move sm ON sm.group_id = g.id
			LEFT JOIN seed_lot sl ON sl.id = g.seed_lot_id
			""";

	private static final RowMapper<TreatmentGroup> MAPPER = (rs, n) -> new TreatmentGroup(Rows.uuid(rs, "id"),
			Rows.uuid(rs, "experiment_id"), rs.getString("name"), rs.getBoolean("is_control"), rs.getInt("color"),
			rs.getString("species"), rs.getString("scientific_name"), rs.getString("variety"), rs.getString("medium"),
			new Stratification(rs.getString("strat_method"), Rows.date(rs, "strat_start"),
					Rows.integer(rs, "strat_days"), Rows.decimal(rs, "strat_temp_c")),
			rs.getString("pretreatment"), Rows.date(rs, "sow_date"), Rows.integer(rs, "seeds_sown"),
			rs.getString("location"), rs.getString("notes"), ParentResolver.read(rs, "parent1"), ParentResolver.read(rs, "parent2"),
			Rows.uuid(rs, "seed_lot_id"), rs.getString("seed_lot_label"), rs.getString("propagation"),
			ParentResolver.read(rs, "mother"),
			Rows.uuid(rs, "stock_id") == null ? null
					: new TreatmentGroup.StockTransfer(Rows.uuid(rs, "stock_id"), rs.getInt("stock_qty"), Rows.date(rs, "stock_moved_on")),
			Rows.timestamp(rs, "created_at"), Rows.timestamp(rs, "updated_at"));

	private final JdbcClient jdbc;

	private final ExperimentService experiments;

	private final ParentResolver parents;

	private final ApplicationEventPublisher events;

	public GroupService(JdbcClient jdbc, ExperimentService experiments, ParentResolver parents,
			ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.experiments = experiments;
		this.parents = parents;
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

	@Transactional
	public TreatmentGroup upsert(UUID id, GroupInput in, String source) {
		experiments.requireExists(in.experimentId());
		experiments.requireEditable(in.experimentId());
		experiments.requireEditableRow("treatment_group", id);
		Stratification s = in.stratification();
		ParentResolver.Resolved p1 = parents.resolve(in.parent1(), "Parent 1");
		ParentResolver.Resolved p2 = parents.resolve(in.parent2(), "Parent 2");
		boolean cuttings = "cutting".equals(in.propagation());
		if (cuttings && in.seedLotId() != null) {
			throw ApiException.unprocessable("A group of cuttings doesn't sow from a seed lot");
		}
		ParentResolver.Resolved mother = cuttings ? parents.resolve(in.mother(), "Mother plant") : new ParentResolver.Resolved(null, null);
		if (mother.plantId() != null && jdbc.sql("SELECT EXISTS (SELECT 1 FROM plant WHERE id = :m AND group_id = :g)")
			.param("m", mother.plantId())
			.param("g", id)
			.query(Boolean.class)
			.single()) {
			throw ApiException.unprocessable("A plant in this group can't be its mother");
		}
		if (in.seedLotId() != null && !jdbc.sql("SELECT EXISTS (SELECT 1 FROM seed_lot WHERE id = :id)")
			.param("id", in.seedLotId())
			.query(Boolean.class)
			.single()) {
			throw ApiException.unprocessable("Seed lot " + in.seedLotId() + " does not exist");
		}
		UUID previousLot = jdbc.sql("SELECT seed_lot_id FROM seed_use WHERE group_id = :id")
			.param("id", id)
			.query(UUID.class)
			.optional()
			.orElse(null);
		jdbc.sql("""
				INSERT INTO treatment_group (id, experiment_id, name, is_control, color, species, scientific_name, variety, medium,
				  strat_method, strat_start, strat_days, strat_temp_c, pretreatment, sow_date, seeds_sown, location, notes,
				  parent1_plant_id, parent1_name, parent2_plant_id, parent2_name, seed_lot_id,
				  propagation, mother_plant_id, mother_name)
				VALUES (:id, :experimentId, :name, :control, :color, :species, :scientific, :variety, :medium,
				  :stratMethod, :stratStart, :stratDays, :stratTemp, :pretreatment, :sowDate, :seedsSown, :location, :notes,
				  :p1Plant, :p1Name, :p2Plant, :p2Name, :seedLot,
				  :propagation, :motherPlant, :motherName)
				ON CONFLICT (id) DO UPDATE SET
				  experiment_id = EXCLUDED.experiment_id, name = EXCLUDED.name, is_control = EXCLUDED.is_control,
				  color = EXCLUDED.color, species = EXCLUDED.species, scientific_name = EXCLUDED.scientific_name, variety = EXCLUDED.variety, medium = EXCLUDED.medium,
				  strat_method = EXCLUDED.strat_method, strat_start = EXCLUDED.strat_start, strat_days = EXCLUDED.strat_days,
				  strat_temp_c = EXCLUDED.strat_temp_c, pretreatment = EXCLUDED.pretreatment, sow_date = EXCLUDED.sow_date,
				  seeds_sown = EXCLUDED.seeds_sown, location = EXCLUDED.location, notes = EXCLUDED.notes,
				  parent1_plant_id = EXCLUDED.parent1_plant_id, parent1_name = EXCLUDED.parent1_name,
				  parent2_plant_id = EXCLUDED.parent2_plant_id, parent2_name = EXCLUDED.parent2_name,
				  seed_lot_id = EXCLUDED.seed_lot_id, propagation = EXCLUDED.propagation,
				  mother_plant_id = EXCLUDED.mother_plant_id, mother_name = EXCLUDED.mother_name, updated_at = now()
				""")
			.param("id", id)
			.param("experimentId", in.experimentId())
			.param("name", in.name().strip())
			.param("control", in.control())
			.param("color", in.color())
			.param("species", Rows.text(in.species()), Types.VARCHAR)
			.param("scientific", Rows.text(in.scientificName()), Types.VARCHAR)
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
			.param("seedLot", in.seedLotId(), Types.OTHER)
			.param("propagation", in.propagation())
			.param("motherPlant", mother.plantId(), Types.OTHER)
			.param("motherName", mother.name(), Types.VARCHAR)
			.update();
		syncSeedUse(id, in);
		events.publishEvent(ChangeEvent.upsert("group", id, in.experimentId(), source));
		// Stock on hand moved for the lot sown from now, and for the one it used to come from.
		for (UUID lot : new LinkedHashSet<>(Arrays.asList(previousLot, in.seedLotId()))) {
			if (lot != null) {
				events.publishEvent(ChangeEvent.upsert("seedlot", lot, null, source));
			}
		}
		if (mother.plantId() != null) {
			// the mother's list of cuttings taken from it changed
			events.publishEvent(ChangeEvent.upsert("plant", mother.plantId(), null, source));
		}
		return find(id).orElseThrow();
	}

	/**
	 * Records this group's sowing against its seed lot, or forgets it if the group no longer names one.
	 * Keyed by group id, so re-saving (or restoring a deleted group) never counts its seeds twice.
	 */
	private void syncSeedUse(UUID id, GroupInput in) {
		if (in.seedLotId() == null) {
			jdbc.sql("DELETE FROM seed_use WHERE group_id = :id").param("id", id).update();
			return;
		}
		jdbc.sql("""
				INSERT INTO seed_use (group_id, seed_lot_id, experiment_id, experiment_name, group_name, seeds, sown_on)
				SELECT :id, :lot, e.id, e.name, :groupName, :seeds, :sownOn FROM experiment e WHERE e.id = :experimentId
				ON CONFLICT (group_id) DO UPDATE SET
				  seed_lot_id = EXCLUDED.seed_lot_id, experiment_id = EXCLUDED.experiment_id,
				  experiment_name = EXCLUDED.experiment_name, group_name = EXCLUDED.group_name,
				  seeds = EXCLUDED.seeds, sown_on = EXCLUDED.sown_on, updated_at = now()
				""")
			.param("id", id)
			.param("lot", in.seedLotId())
			.param("groupName", in.name().strip())
			.param("seeds", in.seedsSown() == null ? 0 : in.seedsSown())
			.param("sownOn", in.sowDate(), Types.DATE)
			.param("experimentId", in.experimentId())
			.update();
	}

	/**
	 * Deletes the group and, by cascade, its plants, the log entries about it, and its counts in
	 * experiment-wide log entries. Groups elsewhere that used its plants as parents keep the names.
	 * Seeds it sowed from a lot stay used: the sowing history outlives the group.
	 */
	@Transactional
	public void delete(UUID id, boolean keepPlants, String source) {
		experiments.requireEditableRow("treatment_group", id);
		if (keepPlants) {
			// Plants stay in the experiment without a group, keeping what the group knew about them.
			jdbc.sql("""
					UPDATE plant p SET
					  species = coalesce(p.species, g.species), variety = coalesce(p.variety, g.variety),
					  seed_lot_id = coalesce(p.seed_lot_id, g.seed_lot_id),
					  source = coalesce(p.source, 'Group: ' || g.name),
					  group_id = NULL, updated_at = now()
					FROM treatment_group g
					WHERE g.id = p.group_id AND g.id = :id
					""").param("id", id).update();
		}
		jdbc.sql("DELETE FROM treatment_group WHERE id = :id RETURNING experiment_id")
			.param("id", id)
			.query(UUID.class)
			.optional()
			.ifPresent(experimentId -> events.publishEvent(ChangeEvent.delete("group", id, experimentId, source)));
	}

}
