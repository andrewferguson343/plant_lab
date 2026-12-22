package dev.plantlab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;

/** Settings, a public link, a copy of everything, and deleting it all. */
class AccountTest extends ApiTestBase {

	@Autowired
	JdbcClient jdbc;

	private static String handle() {
		return "lab-" + UUID.randomUUID().toString().substring(0, 8);
	}

	private String settings(String handle, boolean pub) {
		return """
				{"handle":%s,"publicLab":%s}
				""".formatted(handle == null ? "null" : "\"" + handle + "\"", pub);
	}

	@Test
	void accountShowsWhoAndHowMuchSpace() throws Exception {
		getJson("/api/account").andExpect(status().isOk())
			.andExpect(jsonPath("$.name").value("Alice"))
			.andExpect(jsonPath("$.email").value("alice@test.local"))
			.andExpect(jsonPath("$.photoQuota").isNumber());
	}

	@Test
	void linkNamesAreCheckedAndUnique() throws Exception {
		putJson("/api/account", settings("Bad Name!", false)).andExpect(status().isUnprocessableContent());
		putJson("/api/account", settings("x", false)).andExpect(status().isUnprocessableContent());
		putJson("/api/account", settings("admin", false)).andExpect(status().isConflict());
		putJson("/api/account", settings(null, true)).andExpect(status().isUnprocessableContent());
		String h = handle();
		actAs(bob);
		putJson("/api/account", settings(h, false)).andExpect(status().isOk());
		actAs(alice);
		putJson("/api/account", settings(h.toUpperCase(), false)).andExpect(status().isConflict());
		actAs(bob);
		putJson("/api/account", settings(null, false)).andExpect(status().isOk());
	}

	@Test
	void aPublicLabIsReadableByAnyoneUntilItIsnt() throws Exception {
		UUID exp = newId(), lot = newId(), task = newId();
		String mark = "Pub" + newId().toString().substring(0, 6);
		putJson("/api/seed-lots/" + lot, lot(mark + " basil", 10)).andExpect(status().isOk());
		putJson("/api/experiments/" + exp, grow(mark + " grow")).andExpect(status().isOk());
		putJson("/api/tasks/" + task, """
				{"title":"%s secret task","dueOn":"2026-12-24"}
				""".formatted(mark)).andExpect(status().isNoContent());
		UUID photo = uploadPhoto(2);
		putJson("/api/observations/" + newId(), """
				{"experimentId":"%s","observedOn":"2026-12-05","note":"look","photoIds":["%s"]}
				""".formatted(exp, photo)).andExpect(status().isOk());
		String h = handle();
		putJson("/api/account", settings(h, true)).andExpect(status().isOk()).andExpect(jsonPath("$.publicLab").value(true));

		actAs(null);
		String lab = getJson("/api/u/" + h).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("Alice"))
			.andReturn().getResponse().getContentAsString();
		assertThat(lab).doesNotContain("alice@test.local");
		assertThat(getJson("/api/u/" + h + "/experiments").andExpect(status().isOk()).andReturn().getResponse()
			.getContentAsString()).contains(mark + " grow");
		getJson("/api/u/" + h + "/experiments/" + exp).andExpect(status().isOk());
		getJson("/api/u/" + h + "/experiments/" + exp + "/observations").andExpect(jsonPath("$[0].note").value("look"));
		getJson("/api/u/" + h + "/seed-lots").andExpect(status().isOk());
		getJson("/api/u/" + h + "/photos/" + photo).andExpect(status().isOk());
		getJson("/api/u/" + h + "/lineage/lot/" + lot).andExpect(status().isOk());
		// no tasks, no calendar, no writes
		getJson("/api/u/" + h + "/calendar").andExpect(r -> assertThat(r.getResponse().getStatus()).isIn(404, 405));
		putJson("/api/u/" + h + "/experiments/" + exp, grow("Defaced")).andExpect(r -> assertThat(r.getResponse().getStatus()).isIn(401, 403, 404, 405));
		// another lab's ids through this link: not found
		actAs(bob);
		UUID bobs = newId();
		putJson("/api/experiments/" + bobs, grow("Bob's private")).andExpect(status().isOk());
		actAs(null);
		getJson("/api/u/" + h + "/experiments/" + bobs).andExpect(status().isNotFound());

		actAs(alice);
		putJson("/api/account", settings(h, false)).andExpect(status().isOk());
		actAs(null);
		getJson("/api/u/" + h).andExpect(status().isNotFound());
		getJson("/api/u/" + h + "/experiments").andExpect(status().isNotFound());
		getJson("/api/u/" + h + "/photos/" + photo).andExpect(status().isNotFound());
		getJson("/api/u/nobody-here/experiments").andExpect(status().isNotFound());
	}

	@Test
	void exportHasTheWholeLabAndNothingElse() throws Exception {
		String mark = "Exp" + newId().toString().substring(0, 6);
		UUID exp = newId();
		putJson("/api/experiments/" + exp, grow(mark + " grow")).andExpect(status().isOk());
		actAs(bob);
		putJson("/api/experiments/" + newId(), grow(mark + " bob")).andExpect(status().isOk());
		actAs(alice);
		String body = getJson("/api/account/export").andExpect(status().isOk())
			.andExpect(r -> assertThat(r.getResponse().getHeader("Content-Disposition")).contains("attachment"))
			.andReturn().getResponse().getContentAsString();
		assertThat(body).contains(mark + " grow").doesNotContain(mark + " bob").contains("\"seedLots\"").contains("\"inventory\"");
	}

	@Test
	void deletingTheAccountDeletesTheLab() throws Exception {
		var carol = users.signIn("test", "carol-" + newId(), "carol@test.local", true, "Carol");
		actAs(carol);
		UUID lot = newId(), exp = newId(), grp = newId(), stock = newId();
		putJson("/api/seed-lots/" + lot, lot("Carol's seed", 30)).andExpect(status().isOk());
		putJson("/api/experiments/" + exp, grow("Carol's grow")).andExpect(status().isOk());
		putJson("/api/groups/" + grp, group(exp, lot, 10)).andExpect(status().isOk());
		UUID photo = uploadPhoto(2);
		putJson("/api/observations/" + newId(), """
				{"experimentId":"%s","observedOn":"2026-12-05","counts":[{"groupId":"%s","sprouted":4,"alive":4}],"photoIds":["%s"]}
				""".formatted(exp, grp, photo)).andExpect(status().isOk());
		putJson("/api/plants/" + newId(), """
				{"tag":"C-1","status":"growing","experimentId":"%s","groupId":"%s"}
				""".formatted(exp, grp)).andExpect(status().isOk());
		putJson("/api/stock/" + stock, "{\"species\":\"Carol's fern\"}").andExpect(status().isOk());
		putJson("/api/groups/" + grp + "/stock", """
				{"species":"Carol's fern","count":2,"movedOn":"2026-12-10"}
				""").andExpect(status().isOk());
		putJson("/api/tasks/" + newId(), "{\"title\":\"Water\",\"dueOn\":\"2026-12-24\"}").andExpect(status().isNoContent());
		long bobsBefore = rows(bob.id());

		deleteJson("/api/account").andExpect(status().isNoContent());

		assertThat(rows(carol.id())).isZero();
		assertThat(users.find(carol.id())).isEmpty();
		assertThat(rows(bob.id())).isEqualTo(bobsBefore);
		// its sessions are gone; even a credential that somehow outlived them sees nothing and can't write
		assertThat(jdbc.sql("SELECT count(*) FROM spring_session WHERE principal_name = :p").param("p", carol.id().toString())
			.query(Long.class).single()).isZero();
		getJson("/api/experiments").andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(0));
		putJson("/api/experiments/" + newId(), grow("Back from the dead"))
			.andExpect(r -> assertThat(r.getResponse().getStatus()).isBetween(400, 499));
		assertThat(rows(carol.id())).isZero();
	}

	/** Every row this user owns, across the lab's tables. */
	private long rows(UUID owner) {
		long n = 0;
		for (String t : new String[] { "experiment", "treatment_group", "plant", "observation", "observation_count", "photo",
				"observation_photo", "seed_lot", "seed_use", "stock", "stock_move", "task" }) {
			n += jdbc.sql("SELECT count(*) FROM " + t + " WHERE owner_id = :o").param("o", owner).query(Long.class).single();
		}
		return n;
	}

}
