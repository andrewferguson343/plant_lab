package dev.plantlab.lineage;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Rows;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

/**
 * Provenance and descendants of anything in the lab, as a graph. Nodes are seed lots, grows, plant groups,
 * plants and inventory lines, keyed {@code type:uuid}. An edge runs from where something came from to what
 * came of it. From the focus the walk goes only up (provenance) and only down (descendants), never sideways,
 * so siblings and cousins stay out.
 */
@Service
public class LineageService {

	/** What the client sees. {@code gen} is the generation: negative for provenance, 0 the focus, positive below. */
	public record Node(String key, String type, UUID id, String label, String sub, String href, int gen) {
	}

	public record Edge(String from, String to, String label) {
	}

	public record Graph(String focus, List<Node> nodes, List<Edge> edges, boolean truncated) {
	}

	/** {@code known}: a node made on the spot, for a parent known only by name. */
	private record Link(String key, String label, Node known) {
		Link(String key, String label) {
			this(key, label, null);
		}
	}

	private static final int MAX_NODES = 250;

	private static final List<String> TYPES = List.of("lot", "grp", "plant", "stock", "exp");

	private final JdbcClient jdbc;

	public LineageService(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	/** The graph around something of this lab's. Only this lab's things are described, so no walk leaves the lab. */
	public Graph graph(UUID owner, String type, UUID id) {
		if (!TYPES.contains(type)) {
			throw ApiException.notFound("Lineage type " + type);
		}
		String focus = type + ":" + id;
		Node f = describe(owner, focus, 0).orElseThrow(() -> ApiException.notFound("Lineage start"));
		Map<String, Node> nodes = new LinkedHashMap<>();
		Map<String, Edge> edges = new LinkedHashMap<>();
		nodes.put(focus, f);
		boolean truncated = walk(owner, focus, -1, nodes, edges) | walk(owner, focus, 1, nodes, edges);
		return new Graph(focus, List.copyOf(nodes.values()), List.copyOf(edges.values()), truncated);
	}

	/** Breadth-first up (dir -1, following parents) or down (dir 1, following children). Returns true if cut short. */
	private boolean walk(UUID owner, String start, int dir, Map<String, Node> nodes, Map<String, Edge> edges) {
		Deque<String> queue = new ArrayDeque<>(List.of(start));
		while (!queue.isEmpty()) {
			String key = queue.poll();
			int gen = nodes.get(key).gen();
			for (Link l : dir < 0 ? parents(key) : children(key)) {
				Edge e = dir < 0 ? new Edge(l.key(), key, l.label()) : new Edge(key, l.key(), l.label());
				if (nodes.containsKey(l.key())) {
					edges.putIfAbsent(e.from() + ">" + e.to(), e);
					continue;
				}
				if (nodes.size() >= MAX_NODES) {
					return true;
				}
				Optional<Node> n = l.known() != null
						? Optional.of(new Node(l.key(), "name", l.known().id(), l.known().label(), l.known().sub(), null, gen + dir))
						: describe(owner, l.key(), gen + dir);
				if (n.isEmpty()) {
					continue;
				}
				nodes.put(l.key(), n.get());
				edges.putIfAbsent(e.from() + ">" + e.to(), e);
				queue.add(l.key());
			}
		}
		return false;
	}

	private static String type(String key) {
		return key.substring(0, key.indexOf(':'));
	}

	private static UUID id(String key) {
		return UUID.fromString(key.substring(key.indexOf(':') + 1));
	}

	private List<Link> parents(String key) {
		UUID id = id(key);
		List<Link> out = new ArrayList<>();
		switch (type(key)) {
			case "lot" -> {
				rows("SELECT parent1_plant_id AS a, parent2_plant_id AS b FROM seed_lot WHERE id = :id", id).forEach(r -> {
					add(out, "plant", r[0], "seed parent");
					add(out, "plant", r[1], "pollen parent");
				});
				named(out, id, "SELECT parent1_plant_id AS pid, parent1_name AS name FROM seed_lot WHERE id = :id", "seed parent");
				named(out, id, "SELECT parent2_plant_id AS pid, parent2_name AS name FROM seed_lot WHERE id = :id", "pollen parent");
			}
			case "grp" -> {
				rows("""
						SELECT experiment_id, seed_lot_id, parent1_plant_id, parent2_plant_id, mother_plant_id
						FROM treatment_group WHERE id = :id
						""", id).forEach(r -> {
					add(out, "exp", r[0], "in grow");
					add(out, "lot", r[1], "sown");
					add(out, "plant", r[2], "seed parent");
					add(out, "plant", r[3], "pollen parent");
					add(out, "plant", r[4], "cuttings");
				});
				named(out, id, "SELECT parent1_plant_id AS pid, parent1_name AS name FROM treatment_group WHERE id = :id", "seed parent");
				named(out, id, "SELECT parent2_plant_id AS pid, parent2_name AS name FROM treatment_group WHERE id = :id", "pollen parent");
				named(out, id, "SELECT mother_plant_id AS pid, mother_name AS name FROM treatment_group WHERE id = :id", "cuttings");
			}
			case "plant" -> rows("""
					SELECT p.group_id, CASE WHEN p.group_id IS NULL THEN p.experiment_id END,
					       CASE WHEN p.seed_lot_id IS DISTINCT FROM g.seed_lot_id THEN p.seed_lot_id END
					FROM plant p LEFT JOIN treatment_group g ON g.id = p.group_id WHERE p.id = :id
					""", id).forEach(r -> {
				add(out, "grp", r[0], "grown in");
				add(out, "exp", r[1], "in grow");
				add(out, "lot", r[2], "grown from");
			});
			case "stock" -> jdbc.sql("""
					SELECT m.group_id, m.qty FROM stock_move m JOIN treatment_group g ON g.id = m.group_id AND g.owner_id = m.owner_id
					WHERE m.stock_id = :id ORDER BY m.moved_on
					""")
				.param("id", id)
				.query((rs, n) -> new Link("grp:" + Rows.uuid(rs, "group_id"), "moved " + rs.getInt("qty")))
				.list()
				.forEach(out::add);
			case "exp" -> rows("SELECT parent_id FROM experiment WHERE id = :id", id)
				.forEach(r -> add(out, "exp", r[0], "replated"));
			default -> {
			}
		}
		return out;
	}

	private List<Link> children(String key) {
		UUID id = id(key);
		List<Link> out = new ArrayList<>();
		switch (type(key)) {
			case "lot" -> {
				ids("SELECT id FROM treatment_group WHERE seed_lot_id = :id ORDER BY created_at", id)
					.forEach(c -> add(out, "grp", c, "sown"));
				ids("""
						SELECT p.id FROM plant p LEFT JOIN treatment_group g ON g.id = p.group_id
						WHERE p.seed_lot_id = :id AND p.seed_lot_id IS DISTINCT FROM g.seed_lot_id ORDER BY p.tag
						""", id).forEach(c -> add(out, "plant", c, "grown from"));
			}
			case "grp" -> {
				ids("SELECT id FROM plant WHERE group_id = :id ORDER BY tag", id).forEach(c -> add(out, "plant", c, "grown in"));
				jdbc.sql("""
						SELECT m.stock_id, m.qty FROM stock_move m JOIN treatment_group g ON g.id = m.group_id AND g.owner_id = m.owner_id
						WHERE m.group_id = :id
						""")
					.param("id", id)
					.query((rs, n) -> new Link("stock:" + Rows.uuid(rs, "stock_id"), "moved " + rs.getInt("qty")))
					.list()
					.forEach(out::add);
			}
			case "plant" -> {
				ids("SELECT id FROM treatment_group WHERE mother_plant_id = :id ORDER BY sow_date NULLS LAST", id)
					.forEach(c -> add(out, "grp", c, "cuttings"));
				ids("SELECT id FROM treatment_group WHERE parent1_plant_id = :id", id).forEach(c -> add(out, "grp", c, "seed parent"));
				ids("SELECT id FROM treatment_group WHERE parent2_plant_id = :id", id).forEach(c -> add(out, "grp", c, "pollen parent"));
				ids("SELECT id FROM seed_lot WHERE parent1_plant_id = :id", id).forEach(c -> add(out, "lot", c, "seed parent"));
				ids("SELECT id FROM seed_lot WHERE parent2_plant_id = :id", id).forEach(c -> add(out, "lot", c, "pollen parent"));
			}
			case "exp" -> {
				ids("SELECT id FROM treatment_group WHERE experiment_id = :id ORDER BY created_at", id)
					.forEach(c -> add(out, "grp", c, "in grow"));
				ids("SELECT id FROM plant WHERE experiment_id = :id AND group_id IS NULL ORDER BY tag", id)
					.forEach(c -> add(out, "plant", c, "in grow"));
				ids("SELECT id FROM experiment WHERE parent_id = :id ORDER BY created_at", id)
					.forEach(c -> add(out, "exp", c, "replated"));
			}
			default -> {
			}
		}
		return out;
	}

	/** A parent known only by name (no tracked plant): a leaf node, with a stable made-up id. */
	private void named(List<Link> out, UUID owner, String sql, String role) {
		jdbc.sql(sql).param("id", owner).query((rs, n) -> {
			String name = rs.getString("name");
			if (Rows.uuid(rs, "pid") != null || name == null || name.isBlank()) {
				return null;
			}
			UUID pseudo = UUID.nameUUIDFromBytes((owner + "/" + role + "/" + name).getBytes(java.nio.charset.StandardCharsets.UTF_8));
			return new Link("name:" + pseudo, role, new Node("name:" + pseudo, "name", pseudo, name, "Not tracked", null, 0));
		}).list().stream().filter(java.util.Objects::nonNull).forEach(out::add);
	}

	private static void add(List<Link> out, String type, UUID id, String label) {
		if (id != null) {
			out.add(new Link(type + ":" + id, label));
		}
	}

	private List<UUID[]> rows(String sql, UUID id) {
		return jdbc.sql(sql).param("id", id).query((rs, n) -> {
			int cols = rs.getMetaData().getColumnCount();
			UUID[] r = new UUID[cols];
			for (int i = 0; i < cols; i++) {
				Object v = rs.getObject(i + 1);
				r[i] = v == null ? null : (UUID) v;
			}
			return r;
		}).list();
	}

	private List<UUID> ids(String sql, UUID id) {
		return jdbc.sql(sql).param("id", id).query((rs, n) -> Rows.uuid(rs, "id")).list();
	}

	private static String join(String... parts) {
		return String.join(" · ", java.util.Arrays.stream(parts).filter(p -> p != null && !p.isBlank()).toList());
	}

	private Optional<Node> describe(UUID owner, String key, int gen) {
		UUID id = id(key);
		String type = type(key);
		return switch (type) {
			case "lot" -> jdbc.sql("SELECT species, variety, lot_code, source, pelleted FROM seed_lot WHERE id = :id AND owner_id = :owner")
				.param("id", id)
				.param("owner", owner)
				.query((rs, n) -> new Node(key, type, id, join(rs.getString("species"), rs.getString("variety")),
						join("Seed lot", rs.getString("lot_code") == null ? null : "lot " + rs.getString("lot_code"),
								rs.getString("source"), rs.getBoolean("pelleted") ? "pelleted" : null),
						"#seeds", gen))
				.optional();
			case "grp" -> jdbc.sql("""
					SELECT g.name, g.propagation, g.species, e.id AS exp_id, e.name AS exp_name
					FROM treatment_group g JOIN experiment e ON e.id = g.experiment_id WHERE g.id = :id AND g.owner_id = :owner
					""")
				.param("id", id)
				.param("owner", owner)
				.query((rs, n) -> new Node(key, type, id, rs.getString("name"),
						join(rs.getString("exp_name"), "cutting".equals(rs.getString("propagation")) ? "cuttings" : "from seed",
								rs.getString("species")),
						"#e-" + Rows.uuid(rs, "exp_id"), gen))
				.optional();
			case "plant" -> jdbc.sql("""
					SELECT p.tag, p.role, p.experiment_id, coalesce(p.species, g.species) AS species,
					       coalesce(p.variety, CASE WHEN p.species IS NULL THEN g.variety END) AS variety
					FROM plant p LEFT JOIN treatment_group g ON g.id = p.group_id WHERE p.id = :id AND p.owner_id = :owner
					""")
				.param("id", id)
				.param("owner", owner)
				.query((rs, n) -> {
					UUID exp = Rows.uuid(rs, "experiment_id");
					return new Node(key, type, id, rs.getString("tag"),
							join("mother".equals(rs.getString("role")) ? "Mother plant" : "Plant", rs.getString("species"),
									rs.getString("variety")),
							exp == null ? "#plants" : "#e-" + exp, gen);
				})
				.optional();
			case "stock" -> jdbc.sql("""
					SELECT s.species, s.variety, coalesce((SELECT sum(qty) FROM stock_move m WHERE m.stock_id = s.id), 0) AS count
					FROM stock s WHERE s.id = :id AND s.owner_id = :owner
					""")
				.param("id", id)
				.param("owner", owner)
				.query((rs, n) -> new Node(key, type, id, join(rs.getString("species"), rs.getString("variety")),
						"Inventory · " + rs.getInt("count") + " on hand", "#inventory", gen))
				.optional();
			case "exp" -> jdbc.sql("SELECT name, status, flasked, archived_at FROM experiment WHERE id = :id AND owner_id = :owner")
				.param("id", id)
				.param("owner", owner)
				.query((rs, n) -> new Node(key, type, id, rs.getString("name"),
						join("Grow", rs.getBoolean("flasked") ? "flasked" : null,
								rs.getTimestamp("archived_at") != null ? "archived" : null),
						"#e-" + id, gen))
				.optional();
			default -> Optional.empty();
		};
	}

}
