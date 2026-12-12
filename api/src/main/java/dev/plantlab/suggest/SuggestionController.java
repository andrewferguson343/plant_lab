package dev.plantlab.suggest;

import java.util.List;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Quick picks for free-text fields, from everything already entered: species, varieties, media,
 * locations and so on. Values that differ only in case or spacing count as one, spelled the most
 * common way, and the most used come first.
 */
@RestController
class SuggestionController {

	record Variety(String species, String variety) {
	}

	record Suggestions(List<String> species, List<Variety> varieties, List<String> media, List<String> locations,
			List<String> storage, List<String> suppliers, List<String> origins) {
	}

	private static final int LIMIT = 500;

	private final JdbcClient jdbc;

	SuggestionController(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	@GetMapping("/api/suggestions")
	Suggestions suggestions() {
		return new Suggestions(
				values("SELECT species FROM plant UNION ALL SELECT species FROM treatment_group UNION ALL SELECT species FROM seed_lot UNION ALL SELECT species FROM stock"),
				varieties(),
				values("SELECT medium FROM treatment_group"),
				values("SELECT location FROM plant UNION ALL SELECT location FROM treatment_group UNION ALL SELECT location FROM stock"),
				values("SELECT storage FROM seed_lot"),
				values("SELECT source FROM seed_lot"),
				values("SELECT source FROM plant"));
	}

	/** Distinct values of the single column {@code union} selects. */
	private List<String> values(String union) {
		return jdbc.sql("""
				SELECT mode() WITHIN GROUP (ORDER BY v) AS v
				FROM (SELECT trim(x) AS v FROM (%s) AS u(x)) AS t
				WHERE v <> ''
				GROUP BY lower(v)
				ORDER BY count(*) DESC, lower(v)
				LIMIT %d
				""".formatted(union, LIMIT))
			.query(String.class)
			.list();
	}

	private List<Variety> varieties() {
		return jdbc.sql("""
				SELECT mode() WITHIN GROUP (ORDER BY s) AS species, mode() WITHIN GROUP (ORDER BY v) AS variety
				FROM (
				  SELECT trim(species) AS s, trim(variety) AS v FROM plant
				  UNION ALL SELECT trim(species), trim(variety) FROM treatment_group
				  UNION ALL SELECT trim(species), trim(variety) FROM seed_lot
				  UNION ALL SELECT trim(species), trim(variety) FROM stock
				) AS t
				WHERE s <> '' AND v <> ''
				GROUP BY lower(s), lower(v)
				ORDER BY count(*) DESC, lower(v)
				LIMIT %d
				""".formatted(LIMIT))
			.query((rs, n) -> new Variety(rs.getString("species"), rs.getString("variety")))
			.list();
	}

}
