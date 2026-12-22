package dev.plantlab.plant;

import java.sql.Types;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.Optional;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Owned;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;
import dev.plantlab.experiment.ExperimentService;
import dev.plantlab.group.GroupService;
import dev.plantlab.seed.SeedLotService;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlantService {

	private static final String SELECT = """
			SELECT p.*, e.name AS experiment_name, g.name AS group_name, g.species AS group_species,
			       g.variety AS group_variety,
			       NULLIF(concat_ws(' · ', sl.species, sl.variety, sl.lot_code), '') AS seed_lot_label
			FROM plant p
			LEFT JOIN experiment e ON e.id = p.experiment_id
			LEFT JOIN treatment_group g ON g.id = p.group_id
			LEFT JOIN seed_lot sl ON sl.id = p.seed_lot_id
			WHERE p.owner_id = :owner
			""";

	private static final RowMapper<Plant> MAPPER = (rs, n) -> new Plant(Rows.uuid(rs, "id"),
			Rows.uuid(rs, "experiment_id"), Rows.uuid(rs, "group_id"), rs.getString("tag"), rs.getString("status"),
			Rows.date(rs, "since"), rs.getString("notes"), rs.getString("species"), rs.getString("variety"),
			rs.getString("location"), rs.getString("source"), Rows.date(rs, "acquired_on"),
			Rows.uuid(rs, "seed_lot_id"), rs.getString("experiment_name"), rs.getString("group_name"),
			rs.getString("group_species"), rs.getString("group_variety"), rs.getString("seed_lot_label"),
			rs.getString("role"), List.of(), Rows.timestamp(rs, "created_at"), Rows.timestamp(rs, "updated_at"));

	private record Cutting(UUID motherId, CuttingUse use) {
	}

	/** Adds the groups of cuttings taken from each plant. */
	private List<Plant> withCuttings(List<Plant> plants) {
		if (plants.isEmpty()) {
			return plants;
		}
		Map<UUID, List<CuttingUse>> byMother = jdbc.sql("""
				SELECT g.mother_plant_id, g.id, g.name, g.sow_date, g.seeds_sown, e.id AS experiment_id, e.name AS experiment_name
				FROM treatment_group g JOIN experiment e ON e.id = g.experiment_id
				WHERE g.mother_plant_id IN (:ids)
				ORDER BY g.sow_date NULLS LAST, g.created_at
				""")
			.param("ids", plants.stream().map(Plant::id).toList())
			.query((rs, n) -> new Cutting(Rows.uuid(rs, "mother_plant_id"), new CuttingUse(Rows.uuid(rs, "id"),
					rs.getString("name"), Rows.uuid(rs, "experiment_id"), rs.getString("experiment_name"),
					Rows.date(rs, "sow_date"), Rows.integer(rs, "seeds_sown"))))
			.list()
			.stream()
			.collect(Collectors.groupingBy(Cutting::motherId, Collectors.mapping(Cutting::use, Collectors.toList())));
		return plants.stream().map(p -> p.withCuttings(byMother.getOrDefault(p.id(), List.of()))).toList();
	}

	private final JdbcClient jdbc;

	private final ExperimentService experiments;

	private final GroupService groups;

	private final SeedLotService seedLots;

	private final ApplicationEventPublisher events;

	public PlantService(JdbcClient jdbc, ExperimentService experiments, GroupService groups, SeedLotService seedLots,
			ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.experiments = experiments;
		this.groups = groups;
		this.seedLots = seedLots;
		this.events = events;
	}

	public List<Plant> listByExperiment(UUID owner, UUID experimentId) {
		return withCuttings(jdbc.sql(SELECT + " AND p.experiment_id = :e ORDER BY p.tag")
			.param("owner", owner)
			.param("e", experimentId)
			.query(MAPPER)
			.list());
	}

	/** Every tracked plant, in experiments or not: the inventory, and the pool hybrid parents come from. */
	public List<Plant> listAll(UUID owner) {
		return withCuttings(jdbc.sql(SELECT + " ORDER BY p.tag").param("owner", owner).query(MAPPER).list());
	}

	public Optional<Plant> find(UUID owner, UUID id) {
		return jdbc.sql(SELECT + " AND p.id = :id").param("owner", owner).param("id", id).query(MAPPER).optional()
			.map(p -> withCuttings(List.of(p)).getFirst());
	}

	public void requireInExperiment(UUID owner, UUID experimentId, UUID plantId) {
		boolean ok = jdbc.sql("SELECT EXISTS (SELECT 1 FROM plant WHERE id = :p AND experiment_id = :e AND owner_id = :owner)")
			.param("p", plantId)
			.param("owner", owner)
			.param("e", experimentId)
			.query(Boolean.class)
			.single();
		if (!ok) {
			throw ApiException.unprocessable("Plant " + plantId + " is not in experiment " + experimentId);
		}
	}

	@Transactional
	public Plant upsert(UUID owner, UUID id, PlantInput in, String source) {
		Owned.requireOwnOrNew(jdbc, owner, "plant", id, "Plant");
		experiments.requireEditable(owner, in.experimentId());
		experiments.requireEditableRow(owner, "plant", id);
		if (in.experimentId() != null) {
			experiments.requireExists(owner, in.experimentId());
		}
		if (in.groupId() != null) {
			if (in.experimentId() == null) {
				throw ApiException.unprocessable("A plant in a group must be in that group's experiment");
			}
			groups.requireInExperiment(owner, in.experimentId(), List.of(in.groupId()));
		}
		if (in.seedLotId() != null) {
			seedLots.requireExists(owner, in.seedLotId());
		}
		// Moving a plant out of its experiment would strand the log entries written about it there.
		List<UUID> previous = jdbc.sql("SELECT experiment_id FROM plant WHERE id = :id AND owner_id = :owner")
			.param("id", id)
			.param("owner", owner)
			.query((rs, n) -> Rows.uuid(rs, "experiment_id"))
			.list();
		UUID oldExperiment = previous.isEmpty() ? null : previous.getFirst();
		if (oldExperiment != null && !oldExperiment.equals(in.experimentId())) {
			long logs = jdbc.sql("SELECT count(*) FROM observation WHERE plant_id = :id AND owner_id = :owner")
				.param("id", id)
				.param("owner", owner)
				.query(Long.class)
				.single();
			if (logs > 0) {
				throw ApiException.unprocessable("This plant has " + logs + " log entr" + (logs == 1 ? "y" : "ies")
						+ " in its experiment. Delete or reassign them before moving it out.");
			}
		}
		int rows = jdbc.sql("""
				INSERT INTO plant (id, owner_id, experiment_id, group_id, tag, status, since, notes, species, variety, location,
				  source, acquired_on, seed_lot_id, role)
				VALUES (:id, :owner, :experimentId, :groupId, :tag, :status, :since, :notes, :species, :variety, :location,
				  :source, :acquiredOn, :seedLot, :role)
				ON CONFLICT (id) DO UPDATE SET
				  experiment_id = EXCLUDED.experiment_id, group_id = EXCLUDED.group_id, tag = EXCLUDED.tag,
				  status = EXCLUDED.status, since = EXCLUDED.since, notes = EXCLUDED.notes, species = EXCLUDED.species,
				  variety = EXCLUDED.variety, location = EXCLUDED.location, source = EXCLUDED.source,
				  acquired_on = EXCLUDED.acquired_on, seed_lot_id = EXCLUDED.seed_lot_id, role = EXCLUDED.role,
				  updated_at = now()
				WHERE plant.owner_id = EXCLUDED.owner_id
				""")
			.param("id", id)
			.param("owner", owner)
			.param("experimentId", in.experimentId(), Types.OTHER)
			.param("groupId", in.groupId(), Types.OTHER)
			.param("tag", in.tag().strip())
			.param("status", in.status())
			.param("since", in.since(), Types.DATE)
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.param("species", Rows.text(in.species()), Types.VARCHAR)
			.param("variety", Rows.text(in.variety()), Types.VARCHAR)
			.param("location", Rows.text(in.location()), Types.VARCHAR)
			.param("source", Rows.text(in.source()), Types.VARCHAR)
			.param("acquiredOn", in.acquiredOn(), Types.DATE)
			.param("seedLot", in.seedLotId(), Types.OTHER)
			.param("role", in.role())
			.update();
		if (rows == 0) {
			throw ApiException.notFound("Plant");
		}
		events.publishEvent(ChangeEvent.upsert(owner, "plant", id, in.experimentId(), source));
		if (oldExperiment != null && !oldExperiment.equals(in.experimentId())) {
			events.publishEvent(ChangeEvent.delete(owner, "plant", id, oldExperiment, source));
		}
		return find(owner, id).orElseThrow();
	}

	@Transactional
	public void delete(UUID owner, UUID id, String source) {
		experiments.requireEditableRow(owner, "plant", id);
		// experiment_id may be null (inventory-only plant), so read rows rather than an Optional value.
		List<UUID> deleted = jdbc.sql("DELETE FROM plant WHERE id = :id AND owner_id = :owner RETURNING experiment_id")
			.param("id", id)
			.param("owner", owner)
			.query((rs, n) -> Rows.uuid(rs, "experiment_id"))
			.list();
		if (!deleted.isEmpty()) {
			events.publishEvent(ChangeEvent.delete(owner, "plant", id, deleted.getFirst(), source));
		}
	}

}
