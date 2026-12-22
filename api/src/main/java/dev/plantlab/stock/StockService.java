package dev.plantlab.stock;

import java.sql.Types;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Owned;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The plant inventory: lines of plants kept by count, each with its dated history of moves.
 * A line's count can never go below zero.
 */
@Service
public class StockService {

	private static final RowMapper<StockMove> MOVE = (rs, n) -> new StockMove(Rows.uuid(rs, "id"),
			Rows.uuid(rs, "stock_id"), Rows.date(rs, "moved_on"), rs.getString("kind"), rs.getInt("qty"),
			Rows.integer(rs, "count_to"), Rows.uuid(rs, "group_id"), Rows.uuid(rs, "experiment_id"),
			rs.getString("experiment_name"), rs.getString("group_name"), rs.getString("note"));

	private final JdbcClient jdbc;

	private final ApplicationEventPublisher events;

	public StockService(JdbcClient jdbc, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.events = events;
	}

	public List<Stock> list(UUID owner) {
		return load(owner, null);
	}

	public Optional<Stock> find(UUID owner, UUID id) {
		return load(owner, id).stream().findFirst();
	}

	private List<Stock> load(UUID owner, UUID only) {
		String where = " WHERE owner_id = :owner" + (only == null ? "" : " AND stock_id = :id");
		var moveQuery = jdbc.sql("SELECT * FROM stock_move" + where + " ORDER BY moved_on, created_at").param("owner", owner);
		if (only != null) {
			moveQuery = moveQuery.param("id", only);
		}
		Map<UUID, List<StockMove>> moves = moveQuery.query(MOVE)
			.list()
			.stream()
			.collect(Collectors.groupingBy(StockMove::stockId));
		var lineQuery = jdbc.sql("SELECT * FROM stock WHERE owner_id = :owner" + (only == null ? "" : " AND id = :id")
				+ " ORDER BY lower(species), lower(coalesce(variety, ''))").param("owner", owner);
		if (only != null) {
			lineQuery = lineQuery.param("id", only);
		}
		return lineQuery.query((rs, n) -> {
			UUID id = Rows.uuid(rs, "id");
			List<StockMove> m = moves.getOrDefault(id, List.of());
			return new Stock(id, rs.getString("species"), rs.getString("variety"), rs.getString("location"),
					rs.getString("notes"), m.stream().mapToInt(StockMove::qty).sum(), m,
					Rows.timestamp(rs, "created_at"), Rows.timestamp(rs, "updated_at"));
		}).list();
	}

	@Transactional
	public Stock upsert(UUID owner, UUID id, StockInput in, String source) {
		Owned.requireOwnOrNew(jdbc, owner, "stock", id, "Inventory line");
		requireUniqueKey(owner, id, in.species(), in.variety());
		int rows = jdbc.sql("""
				INSERT INTO stock (id, owner_id, species, variety, location, notes)
				VALUES (:id, :owner, :species, :variety, :location, :notes)
				ON CONFLICT (id) DO UPDATE SET species = EXCLUDED.species, variety = EXCLUDED.variety,
				  location = EXCLUDED.location, notes = EXCLUDED.notes, updated_at = now()
				WHERE stock.owner_id = EXCLUDED.owner_id
				""")
			.param("id", id)
			.param("owner", owner)
			.param("species", in.species().strip())
			.param("variety", Rows.text(in.variety()), Types.VARCHAR)
			.param("location", Rows.text(in.location()), Types.VARCHAR)
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.update();
		if (rows == 0) {
			throw ApiException.notFound("Inventory line");
		}
		events.publishEvent(ChangeEvent.upsert(owner, "stock", id, null, source));
		return find(owner, id).orElseThrow();
	}

	@Transactional
	public void delete(UUID owner, UUID id, String source) {
		if (jdbc.sql("DELETE FROM stock WHERE id = :id AND owner_id = :owner").param("id", id).param("owner", owner).update() > 0) {
			events.publishEvent(ChangeEvent.delete(owner, "stock", id, null, source));
		}
	}

	/** Records or edits a change to a line's count (anything but a move from a grow). */
	@Transactional
	public Stock upsertMove(UUID owner, UUID id, StockMoveInput in, String source) {
		Owned.requireOwnOrNew(jdbc, owner, "stock_move", id, "Inventory change");
		requireLine(owner, in.stockId());
		List<StockMove> existing = jdbc.sql("SELECT * FROM stock_move WHERE id = :id AND owner_id = :owner")
			.param("id", id)
			.param("owner", owner)
			.query(MOVE)
			.list();
		if (!existing.isEmpty() && "grow".equals(existing.getFirst().kind())) {
			throw ApiException.unprocessable("A move from a grow is changed on its plant group");
		}
		int amount = in.amount();
		Integer countTo = null;
		int qty;
		switch (in.kind()) {
			case "recount" -> {
				if (amount < 0) {
					throw ApiException.unprocessable("A count can't be negative");
				}
				countTo = amount;
				qty = amount - countExcept(in.stockId(), id);
			}
			case "other" -> qty = amount;
			default -> {
				if (amount <= 0) {
					throw ApiException.unprocessable("Enter how many, more than 0");
				}
				qty = "bought".equals(in.kind()) ? amount : -amount;
			}
		}
		int rows = jdbc.sql("""
				INSERT INTO stock_move (id, owner_id, stock_id, moved_on, kind, qty, count_to, note)
				VALUES (:id, :owner, :stock, :on, :kind, :qty, :countTo, :note)
				ON CONFLICT (id) DO UPDATE SET stock_id = EXCLUDED.stock_id, moved_on = EXCLUDED.moved_on,
				  kind = EXCLUDED.kind, qty = EXCLUDED.qty, count_to = EXCLUDED.count_to, note = EXCLUDED.note,
				  updated_at = now()
				WHERE stock_move.owner_id = EXCLUDED.owner_id
				""")
			.param("id", id)
			.param("owner", owner)
			.param("stock", in.stockId())
			.param("on", in.movedOn())
			.param("kind", in.kind())
			.param("qty", qty)
			.param("countTo", countTo, Types.INTEGER)
			.param("note", Rows.text(in.note()), Types.VARCHAR)
			.update();
		if (rows == 0) {
			throw ApiException.notFound("Inventory change");
		}
		requireNotNegative(in.stockId());
		if (!existing.isEmpty() && !existing.getFirst().stockId().equals(in.stockId())) {
			requireNotNegative(existing.getFirst().stockId());
			events.publishEvent(ChangeEvent.upsert(owner, "stock", existing.getFirst().stockId(), null, source));
		}
		events.publishEvent(ChangeEvent.upsert(owner, "stock", in.stockId(), null, source));
		return find(owner, in.stockId()).orElseThrow();
	}

	@Transactional
	public void deleteMove(UUID owner, UUID id, String source) {
		jdbc.sql("DELETE FROM stock_move WHERE id = :id AND owner_id = :owner AND kind <> 'grow' RETURNING stock_id")
			.param("id", id)
			.param("owner", owner)
			.query(UUID.class)
			.optional()
			.ifPresent(stock -> {
				requireNotNegative(stock);
				events.publishEvent(ChangeEvent.upsert(owner, "stock", stock, null, source));
			});
	}

	/**
	 * Moves a plant group's plants into the inventory line for the species and variety (made if missing).
	 * One move per group: calling again changes it, so re-saving never counts twice.
	 */
	@Transactional
	public Stock moveFromGroup(UUID owner, UUID groupId, GroupStockInput in, String source) {
		record Group(UUID experimentId, String name, String experimentName) {
		}
		Group g = jdbc.sql("""
				SELECT g.experiment_id, g.name, e.name AS experiment_name
				FROM treatment_group g JOIN experiment e ON e.id = g.experiment_id
				WHERE g.id = :id AND g.owner_id = :owner
				""")
			.param("id", groupId)
			.param("owner", owner)
			.query((rs, n) -> new Group(Rows.uuid(rs, "experiment_id"), rs.getString("name"), rs.getString("experiment_name")))
			.optional()
			.orElseThrow(() -> ApiException.notFound("Group"));
		UUID line = findOrCreateLine(owner, in.species(), in.variety(), source);
		Optional<StockMove> previous = groupMove(owner, groupId);
		jdbc.sql("""
				INSERT INTO stock_move (id, owner_id, stock_id, moved_on, kind, qty, group_id, experiment_id, experiment_name,
				  group_name, note)
				VALUES (:id, :owner, :stock, :on, 'grow', :qty, :group, :exp, :expName, :groupName, :note)
				ON CONFLICT (owner_id, group_id) WHERE group_id IS NOT NULL DO UPDATE SET stock_id = EXCLUDED.stock_id,
				  moved_on = EXCLUDED.moved_on, qty = EXCLUDED.qty, experiment_id = EXCLUDED.experiment_id,
				  experiment_name = EXCLUDED.experiment_name, group_name = EXCLUDED.group_name, note = EXCLUDED.note,
				  updated_at = now()
				""")
			.param("id", previous.map(StockMove::id).orElseGet(UUID::randomUUID))
			.param("owner", owner)
			.param("stock", line)
			.param("on", in.movedOn())
			.param("qty", in.count())
			.param("group", groupId)
			.param("exp", g.experimentId())
			.param("expName", g.experimentName())
			.param("groupName", g.name())
			.param("note", Rows.text(in.note()), Types.VARCHAR)
			.update();
		previous.filter(m -> !m.stockId().equals(line)).ifPresent(m -> {
			requireNotNegative(m.stockId());
			events.publishEvent(ChangeEvent.upsert(owner, "stock", m.stockId(), null, source));
		});
		requireNotNegative(line);
		events.publishEvent(ChangeEvent.upsert(owner, "stock", line, null, source));
		events.publishEvent(ChangeEvent.upsert(owner, "group", groupId, g.experimentId(), source));
		return find(owner, line).orElseThrow();
	}

	@Transactional
	public void undoMoveFromGroup(UUID owner, UUID groupId, String source) {
		groupMove(owner, groupId).ifPresent(m -> {
			jdbc.sql("DELETE FROM stock_move WHERE id = :id AND owner_id = :owner").param("id", m.id()).param("owner", owner).update();
			requireNotNegative(m.stockId());
			events.publishEvent(ChangeEvent.upsert(owner, "stock", m.stockId(), null, source));
			events.publishEvent(ChangeEvent.upsert(owner, "group", groupId, m.experimentId(), source));
		});
	}

	private Optional<StockMove> groupMove(UUID owner, UUID groupId) {
		return jdbc.sql("SELECT * FROM stock_move WHERE group_id = :g AND owner_id = :owner")
			.param("g", groupId)
			.param("owner", owner)
			.query(MOVE)
			.optional();
	}

	private UUID findOrCreateLine(UUID owner, String species, String variety, String source) {
		Optional<UUID> found = lineByKey(owner, species, variety);
		if (found.isPresent()) {
			return found.get();
		}
		UUID id = UUID.randomUUID();
		jdbc.sql("INSERT INTO stock (id, owner_id, species, variety) VALUES (:id, :owner, :species, :variety)")
			.param("id", id)
			.param("owner", owner)
			.param("species", species.strip())
			.param("variety", Rows.text(variety), Types.VARCHAR)
			.update();
		events.publishEvent(ChangeEvent.upsert(owner, "stock", id, null, source));
		return id;
	}

	private Optional<UUID> lineByKey(UUID owner, String species, String variety) {
		return jdbc.sql("""
				SELECT id FROM stock
				WHERE owner_id = :owner
				  AND lower(trim(species)) = lower(trim(:species)) AND lower(coalesce(trim(variety), '')) = lower(coalesce(trim(:variety), ''))
				""")
			.param("owner", owner)
			.param("species", species)
			.param("variety", Rows.text(variety), Types.VARCHAR)
			.query(UUID.class)
			.optional();
	}

	private void requireUniqueKey(UUID owner, UUID id, String species, String variety) {
		lineByKey(owner, species, variety).filter(other -> !other.equals(id)).ifPresent(other -> {
			String name = species.strip() + (Rows.text(variety) == null ? "" : " · " + variety.strip());
			throw ApiException.unprocessable("There's already an inventory line for " + name);
		});
	}

	private void requireLine(UUID owner, UUID id) {
		if (!jdbc.sql("SELECT EXISTS (SELECT 1 FROM stock WHERE id = :id AND owner_id = :owner)")
			.param("id", id)
			.param("owner", owner)
			.query(Boolean.class)
			.single()) {
			throw ApiException.unprocessable("Inventory line " + id + " does not exist");
		}
	}

	private int countExcept(UUID stock, UUID moveId) {
		return jdbc.sql("SELECT coalesce(sum(qty), 0) FROM stock_move WHERE stock_id = :s AND id <> :m")
			.param("s", stock)
			.param("m", moveId)
			.query(Integer.class)
			.single();
	}

	private void requireNotNegative(UUID stock) {
		record Line(String name, int count) {
		}
		Line l = jdbc.sql("""
				SELECT concat_ws(' · ', s.species, s.variety) AS name, coalesce(sum(m.qty), 0)::int AS count
				FROM stock s LEFT JOIN stock_move m ON m.stock_id = s.id WHERE s.id = :id GROUP BY s.id
				""")
			.param("id", stock)
			.query((rs, n) -> new Line(rs.getString("name"), rs.getInt("count")))
			.single();
		if (l.count() < 0) {
			throw ApiException.unprocessable("That would leave " + l.count() + " " + l.name() + " on hand");
		}
	}

}
