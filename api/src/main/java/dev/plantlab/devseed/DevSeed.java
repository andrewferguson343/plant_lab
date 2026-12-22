package dev.plantlab.devseed;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import dev.plantlab.calendar.CalendarService;
import dev.plantlab.calendar.TaskInput;
import dev.plantlab.experiment.ExperimentInput;
import dev.plantlab.experiment.ExperimentService;
import dev.plantlab.group.GroupInput;
import dev.plantlab.group.GroupService;
import dev.plantlab.group.ParentInput;
import dev.plantlab.group.Stratification;
import dev.plantlab.observation.Environment;
import dev.plantlab.observation.GroupCount;
import dev.plantlab.observation.ObservationInput;
import dev.plantlab.observation.ObservationService;
import dev.plantlab.plant.PlantInput;
import dev.plantlab.plant.PlantService;
import dev.plantlab.seed.SeedLotInput;
import dev.plantlab.seed.SeedLotService;
import dev.plantlab.stock.GroupStockInput;
import dev.plantlab.stock.StockInput;
import dev.plantlab.stock.StockMoveInput;
import dev.plantlab.stock.StockService;
import dev.plantlab.user.UserService;

/**
 * Fills an empty development database with a lab worth looking at: seed lots, mother plants, grows in every state
 * (running with germination curves, overdue for a log, planned, flasked with a replate, cuttings, finished and
 * archived), individual plants, inventory and tasks. Dates are relative to the day it runs.
 *
 * <p>Only in the {@code dev} profile, which {@code ./mvnw spring-boot:run} turns on (see the pom) and the packaged
 * jar never does. It goes through the services, so the seed ledger, lineage and summaries come out as they would
 * from the UI. It leaves a lab that has anything in it alone; to start over, wipe the dev volume:
 * {@code docker compose -f api/compose.yaml down -v}.
 */
@Component
@Profile("dev")
class DevSeed implements ApplicationRunner {

	private static final Logger log = LoggerFactory.getLogger(DevSeed.class);
	private static final String SRC = "dev-seed";

	private final ExperimentService experiments;
	private final GroupService groups;
	private final SeedLotService lots;
	private final ObservationService observations;
	private final PlantService plants;
	private final StockService stock;
	private final CalendarService calendar;
	private final TransactionTemplate tx;
	private final UserService users;
	private final LocalDate today = LocalDate.now();

	DevSeed(ExperimentService experiments, GroupService groups, SeedLotService lots, ObservationService observations,
			PlantService plants, StockService stock, CalendarService calendar, TransactionTemplate tx, UserService users) {
		this.users = users;
		this.experiments = experiments;
		this.groups = groups;
		this.lots = lots;
		this.observations = observations;
		this.plants = plants;
		this.stock = stock;
		this.calendar = calendar;
		this.tx = tx;
	}

	/** Whose lab is being filled. */
	private UUID owner;

	@Override
	public void run(ApplicationArguments args) {
		// Alice gets the full lab (and, signing in first, the lab from before sign-in: dev's owner-email is hers),
		// Bob a small one of his own, so keeping labs apart can be tried by hand.
		fill("alice", this::seed);
		fill("bob", this::seedBob);
	}

	private void fill(String who, Runnable seed) {
		owner = users.signIn("dev", who, DevLogin.email(who), true, DevLogin.ACCOUNTS.get(who)).id();
		if (!experiments.list(owner).isEmpty() || !lots.list(owner).isEmpty() || !plants.listAll(owner).isEmpty()
				|| !stock.list(owner).isEmpty()) {
			log.info("Dev seed: {} has a lab already, leaving it alone", who);
			return;
		}
		// all or nothing: a half-seeded lab would never be seeded again
		tx.executeWithoutResult(status -> seed.run());
		log.info("Dev seed: loaded test data for {} (wipe with `docker compose -f api/compose.yaml down -v` to start over)", who);
	}

	/** Bob's lab: a lot, a grow sown from it, a count. */
	private void seedBob() {
		UUID lot = id("bob:lot:sungold"), exp = id("bob:exp:windowsill"), grp = id("bob:grp:windowsill");
		lots.upsert(owner, lot, new SeedLotInput("Tomato", "Solanum lycopersicum", "Sungold", "purchased", "Garden centre", null,
				d(-30), 2026, 25.0, "seeds", null, null, null, null, null, null, null, false, false, null), SRC);
		experiments.upsert(owner, exp, new ExperimentInput("Windowsill tomatoes", null, "active", d(-10), null, null, false, null, null), SRC);
		groups.upsert(owner, grp, new GroupInput(exp, "Sungold", false, 0, null, null, null, "Seed-starting mix", null, null,
				d(-10), 12, "Kitchen window", null, null, null, lot, "seed", null), SRC);
		observations.upsert(owner, id("bob:obs:1"), new ObservationInput(exp, d(-3), null, null, List.of(count(grp, 7, 7)), null,
				"Bob's first sprouts.", List.of()), SRC);
	}

	/** Stable ids, so links to the test grows survive a wipe and reseed. */
	private static UUID id(String name) {
		return UUID.nameUUIDFromBytes(("plantlab-dev-seed:" + name).getBytes(StandardCharsets.UTF_8));
	}

	private LocalDate d(int days) {
		return today.plusDays(days);
	}

	private static Stratification strat(String method, LocalDate start, Integer days, Double tempC) {
		return new Stratification(method, start, days, tempC);
	}

	private static ParentInput plant(UUID id) {
		return new ParentInput(id, null);
	}

	private static ParentInput named(String name) {
		return new ParentInput(null, name);
	}

	private static GroupCount count(UUID group, Integer sprouted, Integer alive) {
		return new GroupCount(group, sprouted, alive);
	}

	private void obs(String key, UUID exp, int day, List<GroupCount> counts, Environment env, String note) {
		observations.upsert(owner, id(key), new ObservationInput(exp, d(day), null, null, counts, env, note, List.of()), SRC);
	}

	private static Environment env(double tempC, double rh, double light, String moisture) {
		return new Environment(tempC, rh, light, moisture);
	}

	private void seed() {
		// ---------- seed lots ----------
		UUID tomatoLot = id("lot:tomato"), milkweedLot = id("lot:milkweed"), lupineLot = id("lot:lupine"), pepperLot = id("lot:pepper"),
				phalLot = id("lot:phal"), basilLot = id("lot:basil");
		lots.upsert(owner, tomatoLot, new SeedLotInput("Tomato", "Solanum lycopersicum", "Cherokee Purple", "purchased", "Baker Creek", "BC-4471",
				d(-210), 2025, 60.0, "seeds", 20.0, 88.0, d(-200), null, "Seed box, fridge", null, null, false, false,
				"Heirloom beefsteak. Saving seed from the best plant."), SRC);
		lots.upsert(owner, milkweedLot, new SeedLotInput("Butterfly milkweed", "Asclepias tuberosa", null, "saved", "Back garden", null,
				d(-90), 2026, 150.0, "seeds", 40.0, null, null, strat("cold-moist", null, 30, 4.0), "Envelope, fridge", null, null, false, false,
				"Collected from the plants by the fence before the pods split."), SRC);
		lots.upsert(owner, lupineLot, new SeedLotInput("Wild lupine", "Lupinus perennis", null, "trade", "Seed swap", null,
				d(-120), 2025, 80.0, "seeds", null, null, null, strat("cold-moist", null, 14, 4.0), "Seed box", null, null, false, false,
				"Hard seed coat: scarify before sowing."), SRC);
		lots.upsert(owner, pepperLot, new SeedLotInput("Pepper", "Capsicum annuum", "Shishito", "purchased", "Johnny's", null,
				d(-30), 2026, 2.0, "packets", null, null, null, null, "Seed box", null, null, false, false, null), SRC);

		// ---------- tracked plants: mothers and special plants ----------
		UUID fig = id("plant:fig"), phalMom = id("plant:phal"), pothos = id("plant:pothos");
		plants.upsert(owner, fig, new PlantInput(null, null, "Fig-01", "healthy", d(-400), "Fruits in August. Cuttings root easily in perlite.",
				"Fig", "Chicago Hardy", "South window", "Friend's yard", d(-400), null, "mother"), SRC);
		plants.upsert(owner, phalMom, new PlantInput(null, null, "Phal-PC", "flowering", d(-700), "Seed parent of the 2026 cross.",
				"Phalaenopsis", "Pink Cloud", "Orchid shelf", "Orchid show", d(-700), null, "special"), SRC);
		plants.upsert(owner, pothos, new PlantInput(null, null, "Pothos-01", "healthy", d(-900), null,
				"Golden pothos", null, "Bookshelf", "Grocery store", d(-900), null, "mother"), SRC);

		lots.upsert(owner, phalLot, new SeedLotInput("Phalaenopsis", null, "Pink Cloud × equestris", "saved", "Own cross", null,
				d(-160), 2026, 2.0, "pods", null, null, null, null, "Desiccated, fridge", plant(phalMom), named("Phal. equestris"), false, false,
				"Hand-pollinated; two pods ripened."), SRC);

		// ---------- 1: milkweed strat trial, running, with full germination curves ----------
		UUID mw = id("exp:milkweed"), mwA = id("grp:milkweed-strat"), mwB = id("grp:milkweed-none");
		experiments.upsert(owner, mw, new ExperimentInput("Milkweed: does cold strat matter?",
				"30 days cold-moist stratification against none, on our own saved A. tuberosa seed.", "active", d(-24), null,
				"Both trays on the same heat mat, swapped sides every few days.", false, null, null), SRC);
		groups.upsert(owner, mwA, new GroupInput(mw, "Stratified 30 d", false, 0, null, null, null, "Seed-starting mix",
				strat("cold-moist", d(-54), 30, 4.0), null, d(-24), 24, "Shelf 1, heat mat", null, null, null, milkweedLot, "seed", null), SRC);
		groups.upsert(owner, mwB, new GroupInput(mw, "No strat", true, 1, null, null, null, "Seed-starting mix",
				Stratification.NONE, null, d(-24), 24, "Shelf 1, heat mat", null, null, null, milkweedLot, "seed", null), SRC);
		int[][] mwCounts = { { 0, 0 }, { 3, 0 }, { 9, 1 }, { 14, 2 }, { 17, 4 }, { 18, 5 }, { 19, 5 } };
		int[] mwDays = { -21, -18, -15, -12, -9, -5, -1 };
		for (int i = 0; i < mwDays.length; i++) {
			int a = mwCounts[i][0], b = mwCounts[i][1];
			obs("obs:mw-" + i, mw, mwDays[i], List.of(count(mwA, a, Math.max(0, a - i / 3)), count(mwB, b, b)),
					env(22.5 + (i % 3) * 0.5, 62 + i, 16, "moist"),
					switch (i) {
						case 1 -> "First hooks showing in the stratified tray.";
						case 3 -> "Damping off in one cell of the stratified tray. Added a fan.";
						case 6 -> "Stratified tray is mostly done; the control is still trickling in.";
						default -> null;
					});
		}
		obs("obs:mw-note", mw, -7, List.of(), null, "Thinned to one seedling per cell.");
		plants.upsert(owner, id("plant:mw-a1"), new PlantInput(mw, mwA, "MW-A1", "growing", d(-15), "Biggest of the tray.",
				null, null, "Shelf 1", null, null, null, "special"), SRC);
		plants.upsert(owner, id("plant:mw-a2"), new PlantInput(mw, mwA, "MW-A2", "seedling", d(-12), null,
				null, null, "Shelf 1", null, null, null, "special"), SRC);
		plants.upsert(owner, id("plant:mw-b1"), new PlantInput(mw, mwB, "MW-B1", "poor", d(-9), "Leggy; light too far away.",
				null, null, "Shelf 1", null, null, null, "special"), SRC);

		// ---------- 2: tomato bottom heat, running, a few days in ----------
		UUID tom = id("exp:tomato"), tomHeat = id("grp:tomato-heat"), tomRoom = id("grp:tomato-room");
		experiments.upsert(owner, tom, new ExperimentInput("Tomato bottom heat", "Does a heat mat at 80°F speed up germination?", "active",
				d(-10), null, null, false, null, null), SRC);
		groups.upsert(owner, tomHeat, new GroupInput(tom, "Heat mat", false, 2, null, null, null, "Peat + perlite 1:1", null, null,
				d(-10), 12, "Shelf 2, heat mat", null, null, null, tomatoLot, "seed", null), SRC);
		groups.upsert(owner, tomRoom, new GroupInput(tom, "Room temperature", true, 3, null, null, null, "Peat + perlite 1:1", null, null,
				d(-10), 12, "Shelf 2", null, null, null, tomatoLot, "seed", null), SRC);
		obs("obs:tom-0", tom, -6, List.of(count(tomHeat, 4, 4), count(tomRoom, 0, 0)), env(26.5, 55, 16, "moist"), null);
		obs("obs:tom-1", tom, -4, List.of(count(tomHeat, 9, 9), count(tomRoom, 2, 2)), env(26.0, 58, 16, "moist"), null);
		obs("obs:tom-2", tom, -2, List.of(count(tomHeat, 11, 11), count(tomRoom, 6, 6)), env(25.5, 57, 16, "moist"),
				"Heat mat tray nearly all up. Lids off.");

		// ---------- 3: lupine scarification, running but overdue for a log ----------
		UUID lup = id("exp:lupine"), lupScar = id("grp:lupine-scar"), lupNo = id("grp:lupine-none");
		experiments.upsert(owner, lup, new ExperimentInput("Lupine scarification", "Sanding the seed coat against sowing as is.", "active",
				d(-40), null, null, false, null, null), SRC);
		groups.upsert(owner, lupScar, new GroupInput(lup, "Scarified", false, 4, null, null, null, "Coco coir + perlite",
				strat("cold-moist", d(-54), 14, 4.0), "Sanded the seed coat, soaked 12 h", d(-40), 16, "Garage, cold frame", null, null, null,
				lupineLot, "seed", null), SRC);
		groups.upsert(owner, lupNo, new GroupInput(lup, "As is", true, 5, null, null, null, "Coco coir + perlite",
				strat("cold-moist", d(-54), 14, 4.0), null, d(-40), 16, "Garage, cold frame", null, null, null, lupineLot, "seed", null), SRC);
		obs("obs:lup-0", lup, -30, List.of(count(lupScar, 6, 6), count(lupNo, 1, 1)), env(14.0, 70, 10, "moist"), null);
		obs("obs:lup-1", lup, -20, List.of(count(lupScar, 11, 10), count(lupNo, 3, 3)), env(12.5, 72, 10, "wet"), null);
		obs("obs:lup-2", lup, -12, List.of(count(lupScar, 12, 10), count(lupNo, 4, 3)), env(11.0, 75, 10, "wet"),
				"Cold snap. Moved the flat inside for two nights.");

		// ---------- 4 and 5: an orchid flask, finished, and its replate ----------
		UUID phal = id("exp:phal"), phalG = id("grp:phal");
		experiments.upsert(owner, phal, new ExperimentInput("Phal Pink Cloud × equestris, flask", "Green pod sowing on half-strength MS.", "active",
				d(-150), null, "Sterile technique: flow hood, 10% bleach dip on the pod.", true, d(-150), null), SRC);
		groups.upsert(owner, phalG, new GroupInput(phal, "Mother flask", false, 4, null, null, null, "Agar (½ MS)", null, null,
				d(-150), 100, "Flask shelf", "Seed count is an estimate.", null, null, phalLot, "seed", null), SRC);
		obs("obs:phal-0", phal, -120, List.of(count(phalG, 25, 25)), env(25.0, 50, 14, null), "Protocorms visible.");
		obs("obs:phal-1", phal, -90, List.of(count(phalG, 55, 52)), env(25.0, 50, 14, null), null);
		obs("obs:phal-2", phal, -62, List.of(count(phalG, 60, 58)), env(25.0, 50, 14, null), "Crowded. Ready to replate.");
		UUID rep = id("exp:phal-replate"), repG = id("grp:phal-replate");
		experiments.upsert(owner, rep, new ExperimentInput("Phal cross, replate 1", "Green pod sowing on half-strength MS.", "active",
				d(-60), null, null, false, null, phal), SRC);
		groups.upsert(owner, repG, new GroupInput(rep, "Replate", false, 0, null, null, null, "Agar (½ MS) + banana", null, null,
				d(-60), 30, "Flask shelf", null, null, null, phalLot, "seed", null), SRC);
		obs("obs:rep-0", rep, -30, List.of(count(repG, 30, 29)), env(25.0, 50, 14, null), "One contaminated; pulled it.");
		obs("obs:rep-1", rep, -4, List.of(count(repG, 30, 28)), env(25.0, 50, 14, null), "First roots on the biggest plantlets.");
		experiments.upsert(owner, phal, new ExperimentInput("Phal Pink Cloud × equestris, flask", "Green pod sowing on half-strength MS.", "done",
				d(-150), d(-60), "Sterile technique: flow hood, 10% bleach dip on the pod.", true, d(-150), null), SRC);

		// ---------- 6: fig cuttings from a mother plant ----------
		UUID figExp = id("exp:fig"), figG = id("grp:fig");
		experiments.upsert(owner, figExp, new ExperimentInput("Fig cuttings, winter", "Do hardwood cuttings root on a heat mat in winter?",
				"active", d(-35), null, null, false, null, null), SRC);
		groups.upsert(owner, figG, new GroupInput(figExp, "Cuttings", false, 2, "Fig", null, "Chicago Hardy", "Perlite", null,
				"Rooting hormone (IBA 0.1%)", d(-35), 8, "Heat mat, humidity dome", null, null, null, null, "cutting", plant(fig)), SRC);
		obs("obs:fig-0", figExp, -20, List.of(count(figG, 1, 8)), env(24.0, 85, 14, "moist"), "First white root nub.");
		obs("obs:fig-1", figExp, -6, List.of(count(figG, 5, 7)), env(24.0, 85, 14, "moist"), "One cutting rotted at the base.");

		// ---------- 7: a planned pepper grow ----------
		UUID pep = id("exp:pepper"), pepG = id("grp:pepper");
		experiments.upsert(owner, pep, new ExperimentInput("Shishito, spring start", null, "planning", d(20), null, null, false, null, null), SRC);
		groups.upsert(owner, pepG, new GroupInput(pep, "Shishito", false, 1, null, null, null, "Seed-starting mix", null, null,
				d(20), 12, null, null, null, null, pepperLot, "seed", null), SRC);

		// ---------- 8: last year's basil, finished, moved to inventory, archived ----------
		lots.upsert(owner, basilLot, new SeedLotInput("Basil", "Ocimum basilicum", "Genovese", "purchased", "Hardware store", null,
				d(-330), 2025, 24.0, "seeds", null, null, null, null, null, null, null, false, false, null), SRC);
		UUID bas = id("exp:basil"), basG = id("grp:basil");
		experiments.upsert(owner, bas, new ExperimentInput("Basil 2025", "Windowsill basil, no grow light.", "active", d(-300), null, null, false, null, null), SRC);
		groups.upsert(owner, basG, new GroupInput(bas, "Windowsill", false, 0, null, null, null, "Seed-starting mix", null, null,
				d(-300), 24, "Kitchen window", null, null, null, basilLot, "seed", null), SRC);
		obs("obs:bas-0", bas, -290, List.of(count(basG, 14, 14)), null, null);
		obs("obs:bas-1", bas, -270, List.of(count(basG, 20, 12)), null, "Leggy. Needs more light.");
		stock.moveFromGroup(owner, basG, new GroupStockInput("Basil", "Genovese", 10, d(-250), "Potted up the survivors."), SRC);
		experiments.upsert(owner, bas, new ExperimentInput("Basil 2025", "Windowsill basil, no grow light.", "done", d(-300), d(-250), null, false, null, null), SRC);
		experiments.setArchived(owner, bas, true, SRC);
		lots.upsert(owner, basilLot, new SeedLotInput("Basil", "Ocimum basilicum", "Genovese", "purchased", "Hardware store", null,
				d(-330), 2025, 0.0, "seeds", null, null, null, null, null, null, null, false, true, "Used up."), SRC);

		// ---------- inventory kept by count ----------
		UUID snake = id("stock:snake");
		stock.upsert(owner, snake, new StockInput("Snake plant", null, "Living room", null), SRC);
		stock.upsertMove(owner, id("move:snake-buy"), new StockMoveInput(snake, d(-60), "bought", 3, "Nursery sale"), SRC);
		stock.upsertMove(owner, id("move:snake-gift"), new StockMoveInput(snake, d(-20), "gave-away", 1, "To Mom"), SRC);

		// ---------- tasks ----------
		calendar.upsertTask(owner, id("task:order-perlite"), new TaskInput("Order perlite", d(-2), null, null, false), SRC);
		calendar.upsertTask(owner, id("task:flasks"), new TaskInput("Check flasks for contamination", today, rep, null, false), SRC);
		calendar.upsertTask(owner, id("task:pot-up"), new TaskInput("Pot up milkweed seedlings", d(3), mw, "Into 3\" pots, deep ones.", false), SRC);
		calendar.upsertTask(owner, id("task:agar"), new TaskInput("Mix agar for the next replate", d(-5), rep, null, true), SRC);
	}
}
