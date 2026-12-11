package dev.plantlab.plant;

import java.sql.Types;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;
import dev.plantlab.experiment.ExperimentService;
import dev.plantlab.group.GroupService;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PlantService {

	private static final RowMapper<Plant> MAPPER = (rs, n) -> new Plant(Rows.uuid(rs, "id"),
			Rows.uuid(rs, "experiment_id"), Rows.uuid(rs, "group_id"), rs.getString("tag"), rs.getString("status"),
			Rows.date(rs, "since"), rs.getString("notes"), Rows.timestamp(rs, "created_at"),
			Rows.timestamp(rs, "updated_at"));

	private final JdbcClient jdbc;

	private final ExperimentService experiments;

	private final GroupService groups;

	private final ApplicationEventPublisher events;

	public PlantService(JdbcClient jdbc, ExperimentService experiments, GroupService groups,
			ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.experiments = experiments;
		this.groups = groups;
		this.events = events;
	}

	public List<Plant> listByExperiment(UUID experimentId) {
		return jdbc.sql("SELECT * FROM plant WHERE experiment_id = :e ORDER BY tag")
			.param("e", experimentId)
			.query(MAPPER)
			.list();
	}

	/** Every tracked plant, across experiments: the pool hybrid parents are picked from. */
	public List<Plant> listAll() {
		return jdbc.sql("SELECT * FROM plant ORDER BY tag").query(MAPPER).list();
	}

	public Optional<Plant> find(UUID id) {
		return jdbc.sql("SELECT * FROM plant WHERE id = :id").param("id", id).query(MAPPER).optional();
	}

	public void requireInExperiment(UUID experimentId, UUID plantId) {
		boolean ok = jdbc.sql("SELECT EXISTS (SELECT 1 FROM plant WHERE id = :p AND experiment_id = :e)")
			.param("p", plantId)
			.param("e", experimentId)
			.query(Boolean.class)
			.single();
		if (!ok) {
			throw ApiException.unprocessable("Plant " + plantId + " is not in experiment " + experimentId);
		}
	}

	@Transactional
	public Plant upsert(UUID id, PlantInput in, String source) {
		experiments.requireExists(in.experimentId());
		if (in.groupId() != null) {
			groups.requireInExperiment(in.experimentId(), List.of(in.groupId()));
		}
		jdbc.sql("""
				INSERT INTO plant (id, experiment_id, group_id, tag, status, since, notes)
				VALUES (:id, :experimentId, :groupId, :tag, :status, :since, :notes)
				ON CONFLICT (id) DO UPDATE SET
				  experiment_id = EXCLUDED.experiment_id, group_id = EXCLUDED.group_id, tag = EXCLUDED.tag,
				  status = EXCLUDED.status, since = EXCLUDED.since, notes = EXCLUDED.notes, updated_at = now()
				""")
			.param("id", id)
			.param("experimentId", in.experimentId())
			.param("groupId", in.groupId(), Types.OTHER)
			.param("tag", in.tag().strip())
			.param("status", in.status())
			.param("since", in.since(), Types.DATE)
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.update();
		events.publishEvent(ChangeEvent.upsert("plant", id, in.experimentId(), source));
		return find(id).orElseThrow();
	}

	@Transactional
	public void delete(UUID id, String source) {
		jdbc.sql("DELETE FROM plant WHERE id = :id RETURNING experiment_id")
			.param("id", id)
			.query(UUID.class)
			.optional()
			.ifPresent(experimentId -> events.publishEvent(ChangeEvent.delete("plant", id, experimentId, source)));
	}

}
