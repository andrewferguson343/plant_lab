package dev.plantlab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

import dev.plantlab.user.UserService;

/** The admin page: admins only, checked on every request, and accounts and counts but never what's in a lab. */
@TestPropertySource(properties = "plantlab.owner-email=Boss@Test.local")
class AdminTest extends ApiTestBase {

	@Autowired
	JdbcClient jdbc;

	private UserService.User boss() {
		return users.signIn("test", "boss", "boss@test.local", true, "Boss");
	}

	@Test
	void onlyAdminsGetIn() throws Exception {
		getJson("/api/admin").andExpect(status().isForbidden());
		getJson("/api/session").andExpect(jsonPath("$.user.admin").value(false));
		actAs(null);
		getJson("/api/admin").andExpect(status().isUnauthorized());
		// a verified owner address is needed: the same address unverified is just another user
		actAs(users.signIn("test", "boss-unverified", "boss@test.local", false, "Not the boss"));
		getJson("/api/admin").andExpect(status().isForbidden());
	}

	@Test
	void theOwnerSeesEveryAccountButNotWhatsInTheirLabs() throws Exception {
		putJson("/api/experiments/" + newId(), grow("Secret orchid cross")).andExpect(status().is2xxSuccessful());

		actAs(boss());
		getJson("/api/session").andExpect(jsonPath("$.user.admin").value(true));
		String body = getJson("/api/admin")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.users[*].email", hasItem("alice@test.local")))
			.andExpect(jsonPath("$.users[*].email", hasItem("bob@test.local")))
			.andExpect(jsonPath("$.users[?(@.email == 'alice@test.local')].grows", hasItem(org.hamcrest.Matchers.greaterThanOrEqualTo(1))))
			.andExpect(jsonPath("$.users[?(@.email == 'boss@test.local')].admin", hasItem(true)))
			.andExpect(jsonPath("$.activity[?(@.user == 'Alice')].kind", hasItem("grow")))
			.andExpect(jsonPath("$.totals.users").value(org.hamcrest.Matchers.greaterThanOrEqualTo(3)))
			.andReturn()
			.getResponse()
			.getContentAsString();
		assertThat(body).doesNotContain("Secret orchid cross");
	}

	@Test
	void takingTheFlagAwayWorksAtOnce() throws Exception {
		UserService.User carol = users.signIn("test", "carol", "carol@test.local", true, "Carol");
		jdbc.sql("UPDATE app_user SET admin = true WHERE id = :id").param("id", carol.id()).update();
		actAs(carol);
		getJson("/api/admin").andExpect(status().isOk());
		jdbc.sql("UPDATE app_user SET admin = false WHERE id = :id").param("id", carol.id()).update();
		getJson("/api/admin").andExpect(status().isForbidden());
	}

}
