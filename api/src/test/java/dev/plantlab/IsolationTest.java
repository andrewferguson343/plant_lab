package dev.plantlab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.test.web.servlet.MvcResult;

import com.jayway.jsonpath.JsonPath;

/**
 * The spec for separate labs: Alice builds a lab with one of everything, then Bob, signed in as himself, tries to
 * see it, change it, delete it and borrow pieces of it. He must not manage any of that, and must not even be able to
 * tell it exists: what isn't yours is a 404, exactly like what doesn't exist.
 */
class IsolationTest extends ApiTestBase {

	/** Alice's lab: one of everything, its text marked so a leak shows up in any response. */
	private record Lab(String mark, UUID lot, UUID exp, UUID grp, UUID obs, UUID plant, UUID stock, UUID move, UUID task,
			UUID photo) {
	}

	private Lab a;

	@org.springframework.beans.factory.annotation.Autowired
	private org.springframework.jdbc.core.simple.JdbcClient jdbc;

	@BeforeEach
	void aliceBuildsALab() throws Exception {
		String mark = "Mk" + newId().toString().substring(0, 8);
		UUID lot = newId(), exp = newId(), grp = newId(), obs = newId(), plant = newId(), stock = newId(), move = newId(),
				task = newId();
		actAs(alice);
		UUID photo = uploadPhoto();
		putJson("/api/seed-lots/" + lot, lot(mark + " tomato", 50)).andExpect(status().isOk());
		putJson("/api/experiments/" + exp, grow(mark + " grow")).andExpect(status().isOk());
		putJson("/api/groups/" + grp, group(exp, lot, 20)).andExpect(status().isOk());
		putJson("/api/observations/" + obs, """
				{"experimentId":"%s","observedOn":"2026-12-05","counts":[{"groupId":"%s","sprouted":5,"alive":5}],
				 "note":"%s note","photoIds":["%s"]}
				""".formatted(exp, grp, mark, photo)).andExpect(status().isOk());
		putJson("/api/plants/" + plant, plant(mark + "-01", exp, grp, null)).andExpect(status().isOk());
		putJson("/api/stock/" + stock, stock(mark + " snake plant")).andExpect(status().isOk());
		putJson("/api/stock-moves/" + move, move(stock, 4)).andExpect(status().isOk());
		putJson("/api/tasks/" + task, task(mark + " repot", exp)).andExpect(status().isNoContent());
		a = new Lab(mark, lot, exp, grp, obs, plant, stock, move, task, photo);
		actAs(bob);
	}

	// ---------- seeing ----------

	@Test
	void bobsListsHoldNothingOfAlices() throws Exception {
		for (String path : List.of("/api/experiments", "/api/seed-lots", "/api/plants", "/api/stock",
				"/api/calendar?today=2026-12-01&days=366", "/api/suggestions")) {
			String body = getJson(path).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
			assertThat(body).as(path).doesNotContain(a.mark());
			for (UUID id : ids()) {
				assertThat(body).as(path).doesNotContain(id.toString());
			}
		}
	}

	@Test
	void alicesThingsAreNotFoundForBob() throws Exception {
		for (String path : List.of("/api/experiments/" + a.exp(), "/api/seed-lots/" + a.lot(), "/api/groups/" + a.grp(),
				"/api/observations/" + a.obs(), "/api/plants/" + a.plant(), "/api/stock/" + a.stock(),
				"/api/photos/" + a.photo(), "/api/lineage/lot/" + a.lot(), "/api/lineage/grp/" + a.grp(),
				"/api/lineage/plant/" + a.plant(), "/api/lineage/stock/" + a.stock(), "/api/lineage/exp/" + a.exp())) {
			getJson(path).andExpect(status().isNotFound());
		}
	}

	@Test
	void alicesGrowHasNothingInsideForBob() throws Exception {
		for (String path : List.of("/api/experiments/" + a.exp() + "/groups", "/api/experiments/" + a.exp() + "/observations",
				"/api/experiments/" + a.exp() + "/plants")) {
			var res = getJson(path).andReturn().getResponse();
			// either answer hides it: not found, or nothing there
			assertThat(res.getStatus() == 404 || res.getContentAsString().equals("[]"))
				.as(path + " gave " + res.getStatus() + " " + res.getContentAsString()).isTrue();
		}
	}

	@Test
	void liveUpdatesOnlyGoToTheirOwner() throws Exception {
		actAs(bob);
		MvcResult bobs = mvc.perform(as(get("/api/events"))).andExpect(request().asyncStarted()).andReturn();
		actAs(alice);
		MvcResult alices = mvc.perform(as(get("/api/events"))).andExpect(request().asyncStarted()).andReturn();
		UUID lot = newId();
		putJson("/api/seed-lots/" + lot, lot(a.mark() + " pepper", 10)).andExpect(status().isOk());
		assertThat(alices.getResponse().getContentAsString()).as("Alice's own stream").contains(lot.toString());
		assertThat(bobs.getResponse().getContentAsString()).as("Bob's stream").doesNotContain(lot.toString());
	}

	// ---------- changing ----------

	@Test
	void bobCannotOverwriteAlicesThings() throws Exception {
		putJson("/api/seed-lots/" + a.lot(), lot("Bob's now", 1)).andExpect(status().isNotFound());
		putJson("/api/experiments/" + a.exp(), grow("Bob's now")).andExpect(status().isNotFound());
		putJson("/api/groups/" + a.grp(), group(a.exp(), a.lot(), 1)).andExpect(status().isNotFound());
		putJson("/api/observations/" + a.obs(), count(a.exp(), a.grp(), 1)).andExpect(status().isNotFound());
		putJson("/api/plants/" + a.plant(), plant("Bob's now", null, null, null)).andExpect(status().isNotFound());
		putJson("/api/stock/" + a.stock(), stock("Bob's now")).andExpect(status().isNotFound());
		putJson("/api/stock-moves/" + a.move(), move(a.stock(), 99)).andExpect(status().isNotFound());
		putJson("/api/tasks/" + a.task(), task("Bob's now", null)).andExpect(status().isNotFound());
		mvc.perform(as(post("/api/experiments/" + a.exp() + "/archive").header("X-Client", "test"))).andExpect(status().isNotFound());
		putJson("/api/groups/" + a.grp() + "/stock", """
				{"species":"Bob's now","count":3,"movedOn":"2026-12-10"}
				""").andExpect(status().isNotFound());

		aliceStillHasItAll();
	}

	/** Deleting is idempotent: someone else's thing, like a missing one, is a 204 that changes nothing. */
	@Test
	void bobCannotDeleteAlicesThings() throws Exception {
		for (String path : List.of("/api/groups/" + a.grp() + "/stock", "/api/stock-moves/" + a.move(),
				"/api/observations/" + a.obs(), "/api/plants/" + a.plant(), "/api/tasks/" + a.task(),
				"/api/groups/" + a.grp(), "/api/stock/" + a.stock(), "/api/experiments/" + a.exp(),
				"/api/seed-lots/" + a.lot())) {
			deleteJson(path).andExpect(status().isNoContent());
		}
		aliceStillHasItAll();
	}

	// ---------- borrowing ----------

	@Test
	void bobCannotPointHisThingsAtAlices() throws Exception {
		UUID exp = newId();
		putJson("/api/experiments/" + exp, grow("Bob's grow")).andExpect(status().isOk());

		// sowing from her seed lot (which would also spend her seed)
		refused(putJson("/api/groups/" + newId(), group(exp, a.lot(), 10)));
		// a group of his inside her grow
		UUID ownLot = newId();
		putJson("/api/seed-lots/" + ownLot, lot("Bob's seed", 10)).andExpect(status().isOk());
		refused(putJson("/api/groups/" + newId(), group(a.exp(), ownLot, 1)));
		// her plant as a mother, or as a parent
		refused(putJson("/api/groups/" + newId(), """
				{"experimentId":"%s","name":"Cuttings","propagation":"cutting","mother":{"plantId":"%s"}}
				""".formatted(exp, a.plant())));
		refused(putJson("/api/groups/" + newId(), """
				{"experimentId":"%s","name":"Cross","parent1":{"plantId":"%s"}}
				""".formatted(exp, a.plant())));
		refused(putJson("/api/seed-lots/" + newId(), """
				{"species":"Cross","onHand":1,"unit":"seeds","parent1":{"plantId":"%s"}}
				""".formatted(a.plant())));
		// replating her grow, tasks on her grow
		refused(putJson("/api/experiments/" + newId(), """
				{"name":"Replate","status":"active","parentId":"%s"}
				""".formatted(a.exp())));
		refused(putJson("/api/tasks/" + newId(), task("Spy", a.exp())));
		// a plant in her grow or from her lot
		refused(putJson("/api/plants/" + newId(), plant("B-01", a.exp(), a.grp(), null)));
		refused(putJson("/api/plants/" + newId(), plant("B-02", null, null, a.lot())));
		// logging into her grow, or taking her photo
		refused(putJson("/api/observations/" + newId(), count(a.exp(), a.grp(), 1)));
		refused(putJson("/api/observations/" + newId(), """
				{"experimentId":"%s","observedOn":"2026-12-05","photoIds":["%s"]}
				""".formatted(exp, a.photo())));
		// moving plants in or out of her stock
		refused(putJson("/api/stock-moves/" + newId(), move(a.stock(), -4)));

		aliceStillHasItAll();
	}

	/** The backstop under the service checks: Postgres itself won't link one lab's rows to another's. */
	@Test
	void theDatabaseRefusesLinksBetweenLabs() {
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.sql("""
				INSERT INTO treatment_group (id, owner_id, experiment_id, name, seed_lot_id)
				VALUES (gen_random_uuid(), :bob, :exp, 'Sneaky', NULL)
				""").param("bob", bob.id()).param("exp", a.exp()).update())
			.isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
		org.assertj.core.api.Assertions.assertThatThrownBy(() -> jdbc.sql("""
				INSERT INTO stock_move (id, owner_id, stock_id, moved_on, kind, qty)
				VALUES (gen_random_uuid(), :bob, :stock, current_date, 'bought', 1)
				""").param("bob", bob.id()).param("stock", a.stock()).update())
			.isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
	}

	// ---------- same names ----------

	@Test
	void bothCanKeepStockOfTheSamePlant() throws Exception {
		// stock is one line per species and variety, which must be per lab
		putJson("/api/stock/" + newId(), stock(a.mark() + " snake plant")).andExpect(status().isOk());
	}

	@Test
	void movingIntoStockLandsInYourOwn() throws Exception {
		UUID lot = newId(), exp = newId(), grp = newId();
		putJson("/api/seed-lots/" + lot, lot("Bob's seed", 10)).andExpect(status().isOk());
		putJson("/api/experiments/" + exp, grow("Bob's grow")).andExpect(status().isOk());
		putJson("/api/groups/" + grp, group(exp, lot, 5)).andExpect(status().isOk());
		// same species as Alice's stock line: must start a line of his own, not add to hers
		String body = putJson("/api/groups/" + grp + "/stock", """
				{"species":"%s snake plant","count":3,"movedOn":"2026-12-10"}
				""".formatted(a.mark())).andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
		assertThat(JsonPath.<String>read(body, "$.id")).isNotEqualTo(a.stock().toString());
		aliceStillHasItAll();
	}

	// ---------- helpers ----------

	private List<UUID> ids() {
		return List.of(a.lot(), a.exp(), a.grp(), a.obs(), a.plant(), a.stock(), a.move(), a.task(), a.photo());
	}

	/** A reference to something that isn't yours: as if it didn't exist. */
	private static void refused(org.springframework.test.web.servlet.ResultActions result) throws Exception {
		int s = result.andReturn().getResponse().getStatus();
		assertThat(s).as("status, body " + result.andReturn().getResponse().getContentAsString()).isIn(404, 422);
	}

	private void aliceStillHasItAll() throws Exception {
		var who = bob;
		actAs(alice);
		getJson("/api/seed-lots/" + a.lot()).andExpect(status().isOk())
			.andExpect(jsonPath("$.species").value(a.mark() + " tomato"))
			.andExpect(jsonPath("$.onHand").value(30.0));
		getJson("/api/experiments/" + a.exp()).andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value(a.mark() + " grow"))
			.andExpect(jsonPath("$.archivedAt").value(org.hamcrest.Matchers.nullValue()));
		getJson("/api/groups/" + a.grp()).andExpect(status().isOk()).andExpect(jsonPath("$.seedsSown").value(20));
		getJson("/api/observations/" + a.obs()).andExpect(status().isOk())
			.andExpect(jsonPath("$.note").value(a.mark() + " note"));
		getJson("/api/plants/" + a.plant()).andExpect(status().isOk()).andExpect(jsonPath("$.tag").value(a.mark() + "-01"));
		getJson("/api/stock/" + a.stock()).andExpect(status().isOk())
			.andExpect(jsonPath("$.species").value(a.mark() + " snake plant"))
			.andExpect(jsonPath("$.count").value(4));
		String cal = getJson("/api/calendar?today=2026-12-01&days=366").andExpect(status().isOk()).andReturn().getResponse()
			.getContentAsString();
		assertThat(cal).contains(a.mark() + " repot");
		getJson("/api/photos/" + a.photo()).andExpect(status().isOk());
		actAs(who);
	}

	private UUID uploadPhoto() throws Exception {
		var img = new java.awt.image.BufferedImage(2, 2, java.awt.image.BufferedImage.TYPE_INT_RGB);
		var out = new java.io.ByteArrayOutputStream();
		javax.imageio.ImageIO.write(img, "png", out);
		String body = mvc.perform(as(post("/api/photos").header("X-Client", "test").contentType("image/png").content(out.toByteArray())))
			.andExpect(status().isCreated())
			.andReturn()
			.getResponse()
			.getContentAsString();
		return UUID.fromString(JsonPath.read(body, "$.id"));
	}

	private static String plant(String tag, UUID exp, UUID grp, UUID lot) {
		return """
				{"tag":"%s","status":"growing","experimentId":%s,"groupId":%s,"seedLotId":%s}
				""".formatted(tag, q(exp), q(grp), q(lot));
	}

	private static String stock(String species) {
		return """
				{"species":"%s"}
				""".formatted(species);
	}

	private static String move(UUID stock, int amount) {
		return """
				{"stockId":"%s","movedOn":"2026-12-02","kind":"bought","amount":%d}
				""".formatted(stock, amount);
	}

	private static String task(String title, UUID exp) {
		return """
				{"title":"%s","dueOn":"2026-12-20","experimentId":%s}
				""".formatted(title, q(exp));
	}

	private static String q(UUID id) {
		return id == null ? "null" : "\"" + id + "\"";
	}

}
