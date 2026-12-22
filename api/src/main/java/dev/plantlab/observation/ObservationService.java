package dev.plantlab.observation;

import java.sql.Types;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Owned;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;
import dev.plantlab.experiment.ExperimentService;
import dev.plantlab.group.GroupService;
import dev.plantlab.plant.PlantService;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class ObservationService {

	private final JdbcClient jdbc;

	private final ExperimentService experiments;

	private final GroupService groups;

	private final PlantService plants;

	private final ApplicationEventPublisher events;

	public ObservationService(JdbcClient jdbc, ExperimentService experiments, GroupService groups,
			PlantService plants, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.experiments = experiments;
		this.groups = groups;
		this.plants = plants;
		this.events = events;
	}

	public List<Observation> listByExperiment(UUID owner, UUID experimentId) {
		return load(owner, "o.experiment_id = :key", experimentId);
	}

	public Optional<Observation> find(UUID owner, UUID id) {
		return load(owner, "o.id = :key", id).stream().findFirst();
	}

	/** Reads entries plus their counts and photo links in three queries, not 1 + 2N. */
	private List<Observation> load(UUID owner, String match, UUID key) {
		String where = match + " AND o.owner_id = :owner";
		Map<UUID, List<GroupCount>> counts = new HashMap<>();
		jdbc.sql("SELECT c.* FROM observation_count c JOIN observation o ON o.id = c.observation_id WHERE " + where
				+ " ORDER BY c.group_id")
			.param("key", key)
			.param("owner", owner)
			.query(rs -> {
				counts.computeIfAbsent(Rows.uuid(rs, "observation_id"), k -> new ArrayList<>())
					.add(new GroupCount(Rows.uuid(rs, "group_id"), Rows.integer(rs, "sprouted"),
							Rows.integer(rs, "alive")));
			});
		Map<UUID, List<UUID>> photos = new HashMap<>();
		jdbc.sql("SELECT p.observation_id, p.photo_id FROM observation_photo p JOIN observation o ON o.id = p.observation_id WHERE "
				+ where + " ORDER BY p.position")
			.param("key", key)
			.param("owner", owner)
			.query(rs -> {
				photos.computeIfAbsent(Rows.uuid(rs, "observation_id"), k -> new ArrayList<>())
					.add(Rows.uuid(rs, "photo_id"));
			});
		return jdbc.sql("SELECT o.* FROM observation o WHERE " + where + " ORDER BY o.observed_on, o.created_at")
			.param("key", key)
			.param("owner", owner)
			.query((rs, n) -> {
				UUID id = Rows.uuid(rs, "id");
				Environment env = new Environment(Rows.decimal(rs, "temp_c"), Rows.decimal(rs, "humidity_pct"),
						Rows.decimal(rs, "light_hours"), rs.getString("moisture"));
				return new Observation(id, Rows.uuid(rs, "experiment_id"), Rows.date(rs, "observed_on"),
						Rows.uuid(rs, "group_id"), Rows.uuid(rs, "plant_id"), counts.getOrDefault(id, List.of()),
						env.isEmpty() ? null : env, rs.getString("note"), photos.getOrDefault(id, List.of()),
						Rows.timestamp(rs, "created_at"), Rows.timestamp(rs, "updated_at"));
			})
			.list();
	}

	@Transactional
	public Observation upsert(UUID owner, UUID id, ObservationInput in, String source) {
		Owned.requireOwnOrNew(jdbc, owner, "observation", id, "Observation");
		experiments.requireEditable(owner, in.experimentId());
		experiments.requireEditableRow(owner, "observation", id);
		validate(owner, in);
		Environment env = in.environment() == null ? new Environment(null, null, null, null) : in.environment();
		int rows = jdbc.sql("""
				INSERT INTO observation (id, owner_id, experiment_id, observed_on, group_id, plant_id,
				  temp_c, humidity_pct, light_hours, moisture, note)
				VALUES (:id, :owner, :experimentId, :observedOn, :groupId, :plantId,
				  :tempC, :humidityPct, :lightHours, :moisture, :note)
				ON CONFLICT (id) DO UPDATE SET
				  experiment_id = EXCLUDED.experiment_id, observed_on = EXCLUDED.observed_on,
				  group_id = EXCLUDED.group_id, plant_id = EXCLUDED.plant_id, temp_c = EXCLUDED.temp_c,
				  humidity_pct = EXCLUDED.humidity_pct, light_hours = EXCLUDED.light_hours,
				  moisture = EXCLUDED.moisture, note = EXCLUDED.note, updated_at = now()
				WHERE observation.owner_id = EXCLUDED.owner_id
				""")
			.param("id", id)
			.param("owner", owner)
			.param("experimentId", in.experimentId())
			.param("observedOn", in.observedOn())
			.param("groupId", in.groupId(), Types.OTHER)
			.param("plantId", in.plantId(), Types.OTHER)
			.param("tempC", env.tempC(), Types.NUMERIC)
			.param("humidityPct", env.humidityPct(), Types.NUMERIC)
			.param("lightHours", env.lightHours(), Types.NUMERIC)
			.param("moisture", env.moisture(), Types.VARCHAR)
			.param("note", Rows.text(in.note()), Types.VARCHAR)
			.update();
		if (rows == 0) {
			throw ApiException.notFound("Observation");
		}

		jdbc.sql("DELETE FROM observation_count WHERE observation_id = :id AND owner_id = :owner").param("id", id).param("owner", owner).update();
		for (GroupCount c : in.counts()) {
			jdbc.sql("INSERT INTO observation_count (owner_id, observation_id, group_id, sprouted, alive) VALUES (:owner, :o, :g, :s, :a)")
				.param("owner", owner)
				.param("o", id)
				.param("g", c.groupId())
				.param("s", c.sprouted(), Types.INTEGER)
				.param("a", c.alive(), Types.INTEGER)
				.update();
		}

		jdbc.sql("DELETE FROM observation_photo WHERE observation_id = :id AND owner_id = :owner").param("id", id).param("owner", owner).update();
		int position = 0;
		for (UUID photoId : new LinkedHashSet<>(in.photoIds())) {
			jdbc.sql("INSERT INTO observation_photo (owner_id, observation_id, photo_id, position) VALUES (:owner, :o, :p, :pos)")
				.param("owner", owner)
				.param("o", id)
				.param("p", photoId)
				.param("pos", position++)
				.update();
		}

		events.publishEvent(ChangeEvent.upsert(owner, "observation", id, in.experimentId(), source));
		return find(owner, id).orElseThrow();
	}

	private void validate(UUID owner, ObservationInput in) {
		experiments.requireExists(owner, in.experimentId());
		if (in.groupId() != null && in.plantId() != null) {
			throw ApiException.unprocessable("An entry is about a group or a plant, not both");
		}
		Set<UUID> groupIds = new HashSet<>();
		for (GroupCount c : in.counts()) {
			if (c.sprouted() == null && c.alive() == null) {
				throw ApiException.unprocessable("Count for group " + c.groupId() + " has no numbers");
			}
			if (!groupIds.add(c.groupId())) {
				throw ApiException.unprocessable("Group " + c.groupId() + " is counted twice");
			}
		}
		if (in.groupId() != null) {
			groupIds.add(in.groupId());
		}
		groups.requireInExperiment(owner, in.experimentId(), groupIds);
		if (in.plantId() != null) {
			plants.requireInExperiment(owner, in.experimentId(), in.plantId());
		}
		Set<UUID> photoIds = new HashSet<>(in.photoIds());
		if (!photoIds.isEmpty()) {
			long found = jdbc.sql("SELECT count(*) FROM photo WHERE id IN (:ids) AND owner_id = :owner")
				.param("ids", List.copyOf(photoIds))
				.param("owner", owner)
				.query(Long.class)
				.single();
			if (found != photoIds.size()) {
				throw ApiException.unprocessable("Unknown photo id");
			}
		}
		boolean empty = in.counts().isEmpty() && (in.environment() == null || in.environment().isEmpty())
				&& Rows.text(in.note()) == null && in.photoIds().isEmpty();
		if (empty) {
			throw ApiException.unprocessable("An entry needs a count, a reading, a note or a photo");
		}
	}

	@Transactional
	public void delete(UUID owner, UUID id, String source) {
		experiments.requireEditableRow(owner, "observation", id);
		jdbc.sql("DELETE FROM observation WHERE id = :id AND owner_id = :owner RETURNING experiment_id")
			.param("id", id)
			.param("owner", owner)
			.query(UUID.class)
			.optional()
			.ifPresent(experimentId -> events
				.publishEvent(ChangeEvent.delete(owner, "observation", id, experimentId, source)));
	}

}
