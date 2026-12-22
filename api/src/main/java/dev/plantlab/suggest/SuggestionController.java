package dev.plantlab.suggest;

import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.user.Me;

/**
 * Quick picks for free-text fields, from everything already entered: species, varieties, media,
 * locations and so on. Values that differ only in case or spacing count as one, spelled the most
 * common way, and the most used come first.
 */
@RestController
class SuggestionController {

	record Variety(String species, String variety) {
	}

	/** A common name and the scientific name most often used with it. */
	record Name(String common, String scientific) {
	}

	record Suggestions(List<String> species, List<String> scientific, List<Name> names, List<Variety> varieties, List<String> media, List<String> locations,
			List<String> storage, List<String> suppliers, List<String> origins) {
	}

	private static final int LIMIT = 500;

	private final JdbcClient jdbc;

	SuggestionController(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	@GetMapping("/api/suggestions")
	Suggestions suggestions(Me me) {
		UUID owner = me.id();
		return new Suggestions(
				values(owner, "SELECT species FROM plant WHERE owner_id = :owner UNION ALL SELECT species FROM treatment_group WHERE owner_id = :owner UNION ALL SELECT species FROM seed_lot WHERE owner_id = :owner UNION ALL SELECT species FROM stock WHERE owner_id = :owner"),
				values(owner, "SELECT scientific_name FROM seed_lot WHERE owner_id = :owner UNION ALL SELECT scientific_name FROM treatment_group WHERE owner_id = :owner"),
				names(owner),
				varieties(owner),
				values(owner, "SELECT medium FROM treatment_group WHERE owner_id = :owner"),
				values(owner, "SELECT location FROM plant WHERE owner_id = :owner UNION ALL SELECT location FROM treatment_group WHERE owner_id = :owner UNION ALL SELECT location FROM stock WHERE owner_id = :owner"),
				values(owner, "SELECT storage FROM seed_lot WHERE owner_id = :owner"),
				values(owner, "SELECT source FROM seed_lot WHERE owner_id = :owner"),
				values(owner, "SELECT source FROM plant WHERE owner_id = :owner"));
	}

	/** Distinct values of the single column {@code union} selects. */
	private List<String> values(UUID owner, String union) {
		return jdbc.sql("""
				SELECT mode() WITHIN GROUP (ORDER BY v) AS v
				FROM (SELECT trim(x) AS v FROM (%s) AS u(x)) AS t
				WHERE v <> ''
				GROUP BY lower(v)
				ORDER BY count(*) DESC, lower(v)
				LIMIT %d
				""".formatted(union, LIMIT))
			.param("owner", owner)
			.query(String.class)
			.list();
	}

	private List<Name> names(UUID owner) {
		return jdbc.sql("""
				SELECT DISTINCT ON (lower(c)) c AS common, s AS scientific
				FROM (
				  SELECT trim(species) AS c, trim(scientific_name) AS s, count(*) OVER (PARTITION BY lower(trim(species)), lower(trim(scientific_name))) AS n
				  FROM (SELECT species, scientific_name FROM seed_lot WHERE owner_id = :owner UNION ALL SELECT species, scientific_name FROM treatment_group WHERE owner_id = :owner) AS u
				) AS t
				WHERE c <> '' AND s <> ''
				ORDER BY lower(c), n DESC
				LIMIT %d
				""".formatted(LIMIT))
			.param("owner", owner)
			.query((rs, n) -> new Name(rs.getString("common"), rs.getString("scientific")))
			.list();
	}

	private List<Variety> varieties(UUID owner) {
		return jdbc.sql("""
				SELECT mode() WITHIN GROUP (ORDER BY s) AS species, mode() WITHIN GROUP (ORDER BY v) AS variety
				FROM (
				  SELECT trim(species) AS s, trim(variety) AS v FROM plant WHERE owner_id = :owner
				  UNION ALL SELECT trim(species), trim(variety) FROM treatment_group WHERE owner_id = :owner
				  UNION ALL SELECT trim(species), trim(variety) FROM seed_lot WHERE owner_id = :owner
				  UNION ALL SELECT trim(species), trim(variety) FROM stock WHERE owner_id = :owner
				) AS t
				WHERE s <> '' AND v <> ''
				GROUP BY lower(s), lower(v)
				ORDER BY count(*) DESC, lower(v)
				LIMIT %d
				""".formatted(LIMIT))
			.param("owner", owner)
			.query((rs, n) -> new Variety(rs.getString("species"), rs.getString("variety")))
			.list();
	}

}
