package dev.plantlab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

import dev.plantlab.user.UserService;

/** The lab from before sign-in goes to the first sign-in with the owner's verified address, and only to that one. */
@TestPropertySource(properties = "plantlab.owner-email=Owner@Test.local")
class ClaimTest extends ApiTestBase {

	@Autowired
	JdbcClient jdbc;

	@Test
	void theOwnerTakesOverTheOldLabOnce() throws Exception {
		// as V16 leaves a database that had data: a placeholder user owning it
		UUID exp = newId();
		jdbc.sql("INSERT INTO app_user (id, name) VALUES (:id, 'Unclaimed lab') ON CONFLICT DO NOTHING")
			.param("id", UserService.UNCLAIMED)
			.update();
		jdbc.sql("INSERT INTO experiment (id, owner_id, name, status) VALUES (:id, :owner, 'From before', 'active')")
			.param("id", exp)
			.param("owner", UserService.UNCLAIMED)
			.update();

		// not the owner, and the owner's address unverified: neither gets it
		assertThat(users.signIn("test", "stranger", "someone@test.local", true, "Stranger").id()).isNotEqualTo(UserService.UNCLAIMED);
		assertThat(users.signIn("test", "spoof", "owner@test.local", false, "Spoof").id()).isNotEqualTo(UserService.UNCLAIMED);

		var owner = users.signIn("test", "owner", "OWNER@test.local", true, "The Owner");
		assertThat(owner.id()).isEqualTo(UserService.UNCLAIMED);
		assertThat(owner.name()).isEqualTo("The Owner");
		actAs(owner);
		getJson("/api/experiments/" + exp).andExpect(status().isOk()).andExpect(jsonPath("$.name").value("From before"));

		// the same address through another provider is a new account, not a second key to the lab
		assertThat(users.signIn("other", "owner", "owner@test.local", true, "Owner again").id()).isNotEqualTo(UserService.UNCLAIMED);
		// and the owner signing in again is still the owner
		assertThat(users.signIn("test", "owner", "owner@test.local", true, "x").id()).isEqualTo(UserService.UNCLAIMED);
	}

}
