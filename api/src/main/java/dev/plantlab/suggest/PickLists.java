package dev.plantlab.suggest;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Predicate;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import dev.plantlab.common.ApiException;

/**
 * The managed lists behind some free-text fields. Each kind has values the user keeps (offered first, in their
 * order), values they hid, and values only found in what they've entered. Suggestions are the kept values, then
 * the entered ones that aren't hidden, then any starters, until they keep values of their own.
 */
@Service
public class PickLists {

	/** A kind, the column(s) its entered values come from, and starter values. */
	record Kind(String id, String history, List<String> starters) {
	}

	static final Map<String, Kind> KINDS = kinds(
			new Kind("media", "SELECT medium FROM treatment_group WHERE owner_id = :owner",
					List.of("Seed-starting mix", "Peat + perlite 1:1", "Coco coir", "Coco coir + perlite", "Vermiculite", "Perlite", "Sand",
							"Paper towel", "Sphagnum moss", "Rockwool", "Peat pellet", "Agar")),
			new Kind("pretreatments", "SELECT pretreatment FROM treatment_group WHERE owner_id = :owner",
					List.of("Soak 24 h", "Scarify", "GA3 soak", "Smoke water", "Hydrogen peroxide rinse", "Rooting hormone (IBA)",
							"Willow water", "Honey")),
			new Kind("suppliers", "SELECT source FROM seed_lot WHERE owner_id = :owner", List.of()),
			new Kind("origins", "SELECT source FROM plant WHERE owner_id = :owner", List.of()),
			new Kind("locations",
					"SELECT location FROM plant WHERE owner_id = :owner UNION ALL SELECT location FROM treatment_group WHERE owner_id = :owner UNION ALL SELECT location FROM stock WHERE owner_id = :owner",
					List.of()),
			new Kind("storage", "SELECT storage FROM seed_lot WHERE owner_id = :owner",
					List.of("Fridge", "Freezer", "Cool dark drawer", "Paper envelope", "Airtight jar with desiccant")));

	static final int MAX_VALUES = 300;
	static final int MAX_LENGTH = 300;
	private static final int HISTORY_LIMIT = 500;

	/** One list as the manager shows it. Starters are only those not already kept, hidden or entered. */
	public record PickList(List<String> kept, List<String> hidden, List<String> entered, List<String> starters) {

		/** What the field offers, most useful first. */
		List<String> suggestions(List<String> starterPool) {
			List<String> out = new ArrayList<>(kept);
			out.addAll(entered);
			if (kept.isEmpty()) {
				out.addAll(starterPool);
			}
			return out;
		}
	}

	private final JdbcClient jdbc;

	PickLists(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	public Map<String, PickList> all(UUID owner) {
		Map<String, PickList> out = new LinkedHashMap<>();
		KINDS.keySet().forEach(k -> out.put(k, get(owner, k)));
		return out;
	}

	/** What a field of this kind should offer. */
	List<String> suggestions(UUID owner, String kind) {
		PickList l = get(owner, kind);
		return l.suggestions(l.starters());
	}

	public PickList get(UUID owner, String kind) {
		Kind k = kind(kind);
		List<String> kept = new ArrayList<>();
		List<String> hidden = new ArrayList<>();
		jdbc.sql("SELECT value, hidden FROM pick_value WHERE owner_id = :owner AND kind = :kind ORDER BY position")
			.param("owner", owner)
			.param("kind", k.id())
			.query((rs, n) -> (rs.getBoolean("hidden") ? hidden : kept).add(rs.getString("value")))
			.list();
		Set<String> known = folded(kept, hidden);
		List<String> entered = history(owner, k.history()).stream().filter(Predicate.not(v -> known.contains(fold(v)))).toList();
		Set<String> seen = folded(kept, hidden, entered);
		List<String> starters = k.starters().stream().filter(Predicate.not(v -> seen.contains(fold(v)))).toList();
		return new PickList(kept, hidden, entered, starters);
	}

	/** Replaces a kind's kept and hidden values. A value in both is kept. */
	@Transactional
	public PickList put(UUID owner, String kind, List<String> kept, List<String> hidden) {
		Kind k = kind(kind);
		List<String> keep = clean(kept);
		Set<String> kf = folded(keep);
		List<String> hide = clean(hidden).stream().filter(Predicate.not(v -> kf.contains(fold(v)))).toList();
		if (keep.size() + hide.size() > MAX_VALUES) {
			throw ApiException.unprocessable("A list holds up to " + MAX_VALUES + " values.");
		}
		jdbc.sql("DELETE FROM pick_value WHERE owner_id = :owner AND kind = :kind").param("owner", owner).param("kind", k.id()).update();
		int pos = 0;
		for (String v : keep) {
			insert(owner, k.id(), v, false, pos++);
		}
		for (String v : hide) {
			insert(owner, k.id(), v, true, pos++);
		}
		return get(owner, k.id());
	}

	private void insert(UUID owner, String kind, String value, boolean hidden, int position) {
		jdbc.sql("INSERT INTO pick_value (owner_id, kind, value, hidden, position) VALUES (:owner, :kind, :value, :hidden, :position)")
			.param("owner", owner)
			.param("kind", kind)
			.param("value", value)
			.param("hidden", hidden)
			.param("position", position)
			.update();
	}

	private static Kind kind(String id) {
		Kind k = KINDS.get(id);
		if (k == null) {
			throw ApiException.notFound("list");
		}
		return k;
	}

	/** Trimmed, blanks dropped, duplicates (by case) dropped keeping the first. */
	private static List<String> clean(List<String> values) {
		if (values == null) {
			return List.of();
		}
		Map<String, String> out = new LinkedHashMap<>();
		for (String v : values) {
			String t = v == null ? "" : v.trim();
			if (t.length() > MAX_LENGTH) {
				throw ApiException.unprocessable("Values are up to " + MAX_LENGTH + " characters.");
			}
			if (!t.isEmpty()) {
				out.putIfAbsent(fold(t), t);
			}
		}
		return List.copyOf(out.values());
	}

	private static String fold(String v) {
		return v.trim().toLowerCase(Locale.ROOT);
	}

	@SafeVarargs
	private static Set<String> folded(List<String>... lists) {
		Set<String> out = new LinkedHashSet<>();
		for (List<String> l : lists) {
			l.forEach(v -> out.add(fold(v)));
		}
		return out;
	}

	/** Distinct values of the single column {@code union} selects, spelled the most common way, most used first. */
	List<String> history(UUID owner, String union) {
		return jdbc.sql("""
				SELECT mode() WITHIN GROUP (ORDER BY v) AS v
				FROM (SELECT trim(x) AS v FROM (%s) AS u(x)) AS t
				WHERE v <> ''
				GROUP BY lower(v)
				ORDER BY count(*) DESC, lower(v)
				LIMIT %d
				""".formatted(union, HISTORY_LIMIT))
			.param("owner", owner)
			.query(String.class)
			.list();
	}

	private static Map<String, Kind> kinds(Kind... ks) {
		Map<String, Kind> m = new LinkedHashMap<>();
		for (Kind k : ks) {
			m.put(k.id(), k);
		}
		return m;
	}

}
