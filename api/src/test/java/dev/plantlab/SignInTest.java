package dev.plantlab;

import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;

/** Who gets in: the UI and the session check are open, the lab's API is not. */
class SignInTest extends ApiTestBase {

	@Test
	void signedOutVisitorsGet401FromTheApi() throws Exception {
		actAs(null);
		for (String path : new String[] { "/api/experiments", "/api/seed-lots", "/api/plants", "/api/stock", "/api/calendar",
				"/api/suggestions", "/api/events" }) {
			getJson(path).andExpect(status().isUnauthorized());
		}
		putJson("/api/experiments/" + newId(), grow("Sneaky")).andExpect(status().isUnauthorized());
	}

	@Test
	void sessionSaysWhoIsSignedIn() throws Exception {
		getJson("/api/session").andExpect(status().isOk())
			.andExpect(jsonPath("$.canEdit").value(true))
			.andExpect(jsonPath("$.user.name").value("Alice"))
			.andExpect(jsonPath("$.user.email").value("alice@test.local"));
		actAs(null);
		getJson("/api/session").andExpect(status().isOk())
			.andExpect(jsonPath("$.canEdit").value(false))
			.andExpect(jsonPath("$.canSignIn").value(true))
			.andExpect(jsonPath("$.user").doesNotExist());
	}

	@Test
	void theUiItselfIsOpen() throws Exception {
		actAs(null);
		getJson("/").andExpect(status().isOk());
		getJson("/actuator/health").andExpect(status().isOk());
	}

	@Test
	void signingInAgainFindsTheSameUser() throws Exception {
		var again = users.signIn("test", "alice", "alice@test.local", true, "Someone Else");
		org.assertj.core.api.Assertions.assertThat(again.id()).isEqualTo(alice.id());
		// the name is the user's to change, so a provider's new display name doesn't overwrite it
		org.assertj.core.api.Assertions.assertThat(again.name()).isEqualTo("Alice");
	}

	@Test
	void unverifiedAddressesAreNotKept() throws Exception {
		var u = users.signIn("test", "unverified-" + newId(), "victim@test.local", false, "Mallory");
		org.assertj.core.api.Assertions.assertThat(u.email()).isNull();
	}

	@Test
	void signingOutNeedsAPost() throws Exception {
		mvc.perform(as(post("/api/logout").header("X-Client", "test"))).andExpect(status().isNoContent());
		getJson("/api/logout").andExpect(r -> org.assertj.core.api.Assertions.assertThat(r.getResponse().getStatus()).isIn(404, 405));
	}

}
