package dev.plantlab.group;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Rows;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/**
 * Hybrid parents, shared by treatment groups and seed lots. Tables that have parents carry
 * {@code parentN_plant_id} and {@code parentN_name}; queries join {@code plant} to add
 * {@code parentN_tag} and {@code parentN_experiment_id}.
 */
@Component
public class ParentResolver {

	/** A parent to store: the linked plant (verified to exist) and a name that defaults to its tag. */
	public record Resolved(UUID plantId, String name) {
		static final Resolved NONE = new Resolved(null, null);
	}

	private final JdbcClient jdbc;

	public ParentResolver(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** The parent as given; a plant must be one of this lab's (another lab's is as good as missing). */
	public Resolved resolve(UUID owner, ParentInput in, String which) {
		if (in == null) {
			return Resolved.NONE;
		}
		String name = Rows.text(in.name());
		if (in.plantId() == null) {
			return name == null ? Resolved.NONE : new Resolved(null, name);
		}
		String tag = jdbc.sql("SELECT tag FROM plant WHERE id = :id AND owner_id = :owner")
			.param("id", in.plantId())
			.param("owner", owner)
			.query(String.class)
			.optional()
			.orElseThrow(() -> ApiException.unprocessable(which + ": plant " + in.plantId() + " does not exist"));
		return new Resolved(in.plantId(), name == null ? tag : name);
	}

	/** Reads {@code prefix_plant_id}, {@code prefix_name}, {@code prefix_tag}, {@code prefix_experiment_id}. */
	public static Parent read(ResultSet rs, String prefix) throws SQLException {
		UUID plantId = Rows.uuid(rs, prefix + "_plant_id");
		String name = rs.getString(prefix + "_name");
		if (plantId == null && name == null) {
			return null;
		}
		return new Parent(plantId, name, rs.getString(prefix + "_tag"), Rows.uuid(rs, prefix + "_experiment_id"));
	}

}
