package dev.plantlab.seed;

import java.sql.Types;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;
import dev.plantlab.group.ParentResolver;
import dev.plantlab.group.Stratification;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class SeedLotService {

	private static final String SELECT = """
			SELECT l.*,
			       coalesce(u.seeds_used, 0) AS seeds_used,
			       coalesce(u.times_used, 0) AS times_used,
			       CASE WHEN l.unit = 'seeds' THEN l.quantity - coalesce(u.seeds_used, 0) ELSE l.quantity END AS on_hand,
			       p1.tag AS parent1_tag, p1.experiment_id AS parent1_experiment_id,
			       p2.tag AS parent2_tag, p2.experiment_id AS parent2_experiment_id
			FROM seed_lot l
			LEFT JOIN (SELECT seed_lot_id, sum(seeds) AS seeds_used, count(*) AS times_used
			           FROM seed_use GROUP BY seed_lot_id) u ON u.seed_lot_id = l.id
			LEFT JOIN plant p1 ON p1.id = l.parent1_plant_id
			LEFT JOIN plant p2 ON p2.id = l.parent2_plant_id
			""";

	private final JdbcClient jdbc;

	private final ParentResolver parents;

	private final ApplicationEventPublisher events;

	public SeedLotService(JdbcClient jdbc, ParentResolver parents, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.parents = parents;
		this.events = events;
	}

	public List<SeedLot> list() {
		return load(SELECT + " ORDER BY l.species, l.variety NULLS FIRST, l.created_at", null);
	}

	public Optional<SeedLot> find(UUID id) {
		return load(SELECT + " WHERE l.id = :id", id).stream().findFirst();
	}

	public void requireExists(UUID id) {
		boolean exists = jdbc.sql("SELECT EXISTS (SELECT 1 FROM seed_lot WHERE id = :id)")
			.param("id", id)
			.query(Boolean.class)
			.single();
		if (!exists) {
			throw ApiException.unprocessable("Seed lot " + id + " does not exist");
		}
	}

	private List<SeedLot> load(String sql, UUID id) {
		Map<UUID, List<SeedUse>> uses = new HashMap<>();
		jdbc.sql("""
				SELECT u.*, EXISTS (SELECT 1 FROM treatment_group g WHERE g.id = u.group_id) AS group_exists
				FROM seed_use u
				WHERE (CAST(:id AS uuid) IS NULL OR u.seed_lot_id = :id)
				ORDER BY u.sown_on DESC NULLS LAST, u.updated_at DESC
				""")
			.param("id", id, Types.OTHER)
			.query(rs -> {
				uses.computeIfAbsent(Rows.uuid(rs, "seed_lot_id"), k -> new ArrayList<>())
					.add(new SeedUse(Rows.uuid(rs, "group_id"), Rows.uuid(rs, "experiment_id"),
							rs.getString("experiment_name"), rs.getString("group_name"), rs.getInt("seeds"),
							Rows.date(rs, "sown_on"), rs.getBoolean("group_exists")));
			});
		var spec = jdbc.sql(sql);
		if (id != null) {
			spec = spec.param("id", id);
		}
		return spec.query((rs, n) -> {
			UUID lotId = Rows.uuid(rs, "id");
			return new SeedLot(lotId, rs.getString("species"), rs.getString("scientific_name"), rs.getString("variety"), rs.getString("source_type"),
					rs.getString("source"), rs.getString("lot_code"), Rows.date(rs, "acquired_on"),
					Rows.integer(rs, "harvest_year"), rs.getBigDecimal("on_hand").doubleValue(), rs.getString("unit"),
					Rows.decimal(rs, "low_stock_at"), Rows.decimal(rs, "germ_test_pct"),
					Rows.date(rs, "germ_tested_on"),
					new Stratification(rs.getString("strat_method"), null, Rows.integer(rs, "strat_days"),
							Rows.decimal(rs, "strat_temp_c")),
					rs.getString("storage"), ParentResolver.read(rs, "parent1"), ParentResolver.read(rs, "parent2"),
					rs.getBoolean("pelleted"), rs.getBoolean("archived"), rs.getString("notes"), rs.getLong("seeds_used"),
					rs.getInt("times_used"), uses.getOrDefault(lotId, List.of()), Rows.timestamp(rs, "created_at"),
					Rows.timestamp(rs, "updated_at"));
		}).list();
	}

	@Transactional
	public SeedLot upsert(UUID id, SeedLotInput in, String source) {
		ParentResolver.Resolved p1 = parents.resolve(in.parent1(), "Parent 1");
		ParentResolver.Resolved p2 = parents.resolve(in.parent2(), "Parent 2");
		// The user gives what is on hand now; for seed counts, store the lot's total so sowings subtract.
		double sown = "seeds".equals(in.unit())
				? jdbc.sql("SELECT coalesce(sum(seeds), 0) FROM seed_use WHERE seed_lot_id = :id")
					.param("id", id)
					.query(Long.class)
					.single()
				: 0;
		Stratification s = in.stratification();
		jdbc.sql("""
				INSERT INTO seed_lot (id, species, scientific_name, variety, source_type, source, lot_code, acquired_on, harvest_year,
				  quantity, unit, low_stock_at, germ_test_pct, germ_tested_on, strat_method, strat_days, strat_temp_c,
				  storage, parent1_plant_id, parent1_name, parent2_plant_id, parent2_name, pelleted, archived, notes)
				VALUES (:id, :species, :scientific, :variety, :sourceType, :source, :lotCode, :acquiredOn, :harvestYear,
				  :quantity, :unit, :lowStockAt, :germTestPct, :germTestedOn, :stratMethod, :stratDays, :stratTemp,
				  :storage, :p1Plant, :p1Name, :p2Plant, :p2Name, :pelleted, :archived, :notes)
				ON CONFLICT (id) DO UPDATE SET
				  species = EXCLUDED.species, scientific_name = EXCLUDED.scientific_name, variety = EXCLUDED.variety, source_type = EXCLUDED.source_type,
				  source = EXCLUDED.source, lot_code = EXCLUDED.lot_code, acquired_on = EXCLUDED.acquired_on,
				  harvest_year = EXCLUDED.harvest_year, quantity = EXCLUDED.quantity, unit = EXCLUDED.unit,
				  low_stock_at = EXCLUDED.low_stock_at, germ_test_pct = EXCLUDED.germ_test_pct,
				  germ_tested_on = EXCLUDED.germ_tested_on, strat_method = EXCLUDED.strat_method,
				  strat_days = EXCLUDED.strat_days, strat_temp_c = EXCLUDED.strat_temp_c, storage = EXCLUDED.storage,
				  parent1_plant_id = EXCLUDED.parent1_plant_id, parent1_name = EXCLUDED.parent1_name,
				  parent2_plant_id = EXCLUDED.parent2_plant_id, parent2_name = EXCLUDED.parent2_name,
				  pelleted = EXCLUDED.pelleted, archived = EXCLUDED.archived, notes = EXCLUDED.notes, updated_at = now()
				""")
			.param("id", id)
			.param("species", in.species().strip())
			.param("scientific", Rows.text(in.scientificName()), Types.VARCHAR)
			.param("variety", Rows.text(in.variety()), Types.VARCHAR)
			.param("sourceType", in.sourceType(), Types.VARCHAR)
			.param("source", Rows.text(in.source()), Types.VARCHAR)
			.param("lotCode", Rows.text(in.lotCode()), Types.VARCHAR)
			.param("acquiredOn", in.acquiredOn(), Types.DATE)
			.param("harvestYear", in.harvestYear(), Types.INTEGER)
			.param("quantity", in.onHand() + sown, Types.NUMERIC)
			.param("unit", in.unit())
			.param("lowStockAt", in.lowStockAt(), Types.NUMERIC)
			.param("germTestPct", in.germTestPct(), Types.NUMERIC)
			.param("germTestedOn", in.germTestedOn(), Types.DATE)
			.param("stratMethod", s.method())
			.param("stratDays", s.days(), Types.INTEGER)
			.param("stratTemp", s.tempC(), Types.NUMERIC)
			.param("storage", Rows.text(in.storage()), Types.VARCHAR)
			.param("p1Plant", p1.plantId(), Types.OTHER)
			.param("p1Name", p1.name(), Types.VARCHAR)
			.param("p2Plant", p2.plantId(), Types.OTHER)
			.param("p2Name", p2.name(), Types.VARCHAR)
			.param("pelleted", in.pelleted())
			.param("archived", in.archived())
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.update();
		// Groups sown from the lot carry its names.
		jdbc.sql("""
				UPDATE treatment_group g SET species = l.species, scientific_name = l.scientific_name, variety = l.variety
				FROM seed_lot l
				WHERE l.id = :id AND g.seed_lot_id = l.id AND g.propagation = 'seed'
				  AND (g.species, g.scientific_name, g.variety) IS DISTINCT FROM (l.species, l.scientific_name, l.variety)
				""").param("id", id).update();
		events.publishEvent(ChangeEvent.upsert("seedlot", id, null, source));
		return find(id).orElseThrow();
	}

	/** Deletes the lot and its sowing history. Groups sown from it keep their data and lose the link. */
	@Transactional
	public void delete(UUID id, String source) {
		if (jdbc.sql("DELETE FROM seed_lot WHERE id = :id").param("id", id).update() > 0) {
			events.publishEvent(ChangeEvent.delete("seedlot", id, null, source));
		}
	}

}
