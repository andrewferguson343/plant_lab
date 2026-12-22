package dev.plantlab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;

import dev.plantlab.user.UserService;

/** What admins can do about accounts and public labs, and that nobody else can. */
@TestPropertySource(properties = "plantlab.owner-email=Boss@Test.local")
class ModerationTest extends ApiTestBase {

	@Autowired
	JdbcClient jdbc;

	private UserService.User boss() {
		return users.signIn("test", "boss", "boss@test.local", true, "Boss");
	}

	/** Someone new, with a public lab at the returned user's handle. */
	private record Sharer(UserService.User user, String handle) {
	}

	private Sharer sharer(String name) throws Exception {
		String tag = UUID.randomUUID().toString().substring(0, 8);
		UserService.User u = users.signIn("test", name + "-" + tag, null, false, name);
		String handle = "lab-" + tag;
		actAs(u);
		putJson("/api/account", """
				{"name":"%s","handle":"%s","publicLab":true}
				""".formatted(name, handle)).andExpect(status().isOk());
		return new Sharer(u, handle);
	}

	@Test
	void nobodyElseCanModerate() throws Exception {
		postJson("/api/admin/users/" + bob.id() + "/suspend", "{\"reason\":\"no\"}").andExpect(status().isForbidden());
		putJson("/api/admin/users/" + bob.id() + "/admin", "{\"on\":true}").andExpect(status().isForbidden());
		putJson("/api/admin/settings/signups-open", "{\"on\":false}").andExpect(status().isForbidden());
		deleteJson("/api/admin/users/" + bob.id()).andExpect(status().isForbidden());
		actAs(null);
		postJson("/api/admin/users/" + bob.id() + "/unsuspend", "{}").andExpect(status().isUnauthorized());
	}

	@Test
	void suspendingSignsThemOutKeepsThemOutAndHidesTheirLab() throws Exception {
		Sharer dave = sharer("Dave");
		getJson("/api/experiments").andExpect(status().isOk());
		actAs(null);
		getJson("/api/u/" + dave.handle()).andExpect(status().isOk());

		actAs(boss());
		postJson("/api/admin/users/" + dave.user().id() + "/suspend", "{\"reason\":\"\"}").andExpect(status().isUnprocessableContent());
		postJson("/api/admin/users/" + boss().id() + "/suspend", "{\"reason\":\"oops\"}").andExpect(status().isConflict());
		postJson("/api/admin/users/" + dave.user().id() + "/suspend", "{\"reason\":\"Spam photos\"}").andExpect(status().isNoContent());

		// the session they already have stops working, and they can't get a new one
		actAs(dave.user());
		getJson("/api/experiments").andExpect(status().isUnauthorized());
		getJson("/api/session").andExpect(jsonPath("$.user").doesNotExist());
		assertThatThrownBy(() -> users.signIn("test", "Dave-" + dave.handle().substring(4), null, false, "Dave"))
			.isInstanceOf(UserService.SignInRefused.class)
			.extracting(e -> ((UserService.SignInRefused) e).code())
			.isEqualTo("suspended");
		actAs(null);
		getJson("/api/u/" + dave.handle()).andExpect(status().isNotFound());

		actAs(boss());
		getJson("/api/admin")
			.andExpect(jsonPath("$.users[?(@.name == 'Dave')].suspendedReason", hasItem("Spam photos")))
			.andExpect(jsonPath("$.log[0].action").value("suspend"))
			.andExpect(jsonPath("$.log[0].target").value("Dave"));
		postJson("/api/admin/users/" + dave.user().id() + "/unsuspend", "{}").andExpect(status().isNoContent());
		actAs(dave.user());
		getJson("/api/experiments").andExpect(status().isOk());
		actAs(null);
		getJson("/api/u/" + dave.handle()).andExpect(status().isOk());
	}

	@Test
	void aHiddenLabStaysHiddenUntilAnAdminAllowsIt() throws Exception {
		Sharer erin = sharer("Erin");
		actAs(boss());
		putJson("/api/admin/users/" + erin.user().id() + "/public-blocked", "{\"on\":true}").andExpect(status().isNoContent());
		actAs(null);
		getJson("/api/u/" + erin.handle()).andExpect(status().isNotFound());

		actAs(erin.user());
		getJson("/api/account").andExpect(jsonPath("$.publicLab").value(false)).andExpect(jsonPath("$.publicBlocked").value(true));
		putJson("/api/account", "{\"name\":\"Erin\",\"handle\":\"" + erin.handle() + "\",\"publicLab\":true}")
			.andExpect(status().isUnprocessableContent());
		// the rest of their account still works
		getJson("/api/experiments").andExpect(status().isOk());

		actAs(boss());
		putJson("/api/admin/users/" + erin.user().id() + "/public-blocked", "{\"on\":false}").andExpect(status().isNoContent());
		actAs(erin.user());
		putJson("/api/account", "{\"name\":\"Erin\",\"handle\":\"" + erin.handle() + "\",\"publicLab\":true}").andExpect(status().isOk());
		actAs(null);
		getJson("/api/u/" + erin.handle()).andExpect(status().isOk());
	}

	@Test
	void closingSignupsKeepsNewPeopleOutButNotExistingOnesOrTheOwner() throws Exception {
		actAs(boss());
		putJson("/api/admin/settings/signups-open", "{\"on\":false}").andExpect(status().isNoContent());
		try {
			getJson("/api/admin").andExpect(jsonPath("$.settings.signupsOpen").value(false));
			assertThatThrownBy(() -> users.signIn("test", "newcomer-" + UUID.randomUUID(), "new@test.local", true, "New"))
				.isInstanceOf(UserService.SignInRefused.class)
				.extracting(e -> ((UserService.SignInRefused) e).code())
				.isEqualTo("closed");
			assertThat(users.signIn("test", "alice", "alice@test.local", true, "Alice").id()).isEqualTo(alice.id());
			// the owner's address always gets in, even from a provider they haven't used before
			assertThat(users.signIn("other-provider", "boss", "boss@test.local", true, "Boss").admin()).isTrue();
		}
		finally {
			putJson("/api/admin/settings/signups-open", "{\"on\":true}").andExpect(status().isNoContent());
		}
		users.signIn("test", "newcomer-" + UUID.randomUUID(), "new@test.local", true, "New");
	}

	@Test
	void reportsGoToTheQueueAndResolvingOneActsOnIt() throws Exception {
		Sharer finn = sharer("Finn");
		actAs(null);
		postJson("/api/u/" + finn.handle() + "/report", "{\"reason\":\"Not plants at all\"}").andExpect(status().isAccepted());
		postJson("/api/u/" + finn.handle() + "/report", "{\"reason\":\"  \"}").andExpect(status().isUnprocessableContent());
		postJson("/api/u/no-such-lab-here/report", "{\"reason\":\"x\"}").andExpect(status().isNotFound());

		actAs(boss());
		String id = com.jayway.jsonpath.JsonPath.<java.util.List<String>>read(getJson("/api/admin")
			.andExpect(jsonPath("$.reports[?(@.handle == '" + finn.handle() + "')].reason", hasItem("Not plants at all")))
			.andReturn().getResponse().getContentAsString(), "$.reports[?(@.handle == '" + finn.handle() + "')].id").get(0);
		postJson("/api/admin/reports/" + id + "/resolve", "{\"action\":\"bogus\"}").andExpect(status().isUnprocessableContent());
		postJson("/api/admin/reports/" + id + "/resolve", "{\"action\":\"hide\"}").andExpect(status().isNoContent());
		postJson("/api/admin/reports/" + id + "/resolve", "{\"action\":\"hide\"}").andExpect(status().isNotFound());
		getJson("/api/admin")
			.andExpect(jsonPath("$.reports[*].handle", not(hasItem(finn.handle()))))
			.andExpect(jsonPath("$.log[0].action").value("hide-lab"));
		actAs(null);
		getJson("/api/u/" + finn.handle()).andExpect(status().isNotFound());
	}

	@Test
	void reportsAreRateLimited() throws Exception {
		Sharer gus = sharer("Gus");
		actAs(users.signIn("test", "reporter-" + UUID.randomUUID(), null, false, "Reporter"));
		for (int i = 0; i < 5; i++) {
			postJson("/api/u/" + gus.handle() + "/report", "{\"reason\":\"report " + i + "\"}").andExpect(status().isAccepted());
		}
		postJson("/api/u/" + gus.handle() + "/report", "{\"reason\":\"one more\"}")
			.andExpect(status().isTooManyRequests())
			.andExpect(header().exists("Retry-After"));
	}

	@Test
	void adminsCanDeleteAnAccountButNotTheirOwnHere() throws Exception {
		Sharer hal = sharer("Hal");
		putJson("/api/experiments/" + newId(), grow("Hal's grow")).andExpect(status().is2xxSuccessful());
		actAs(boss());
		deleteJson("/api/admin/users/" + boss().id()).andExpect(status().isConflict());
		deleteJson("/api/admin/users/" + hal.user().id()).andExpect(status().isNoContent());
		assertThat(jdbc.sql("SELECT count(*) FROM experiment WHERE owner_id = :id").param("id", hal.user().id()).query(Long.class).single()).isZero();
		getJson("/api/admin")
			.andExpect(jsonPath("$.users[*].name", not(hasItem("Hal"))))
			.andExpect(jsonPath("$.log[0].action").value("delete-account"))
			.andExpect(jsonPath("$.log[0].target").value("Hal"));
		actAs(hal.user());
		getJson("/api/experiments").andExpect(status().isUnauthorized());
	}

	@Test
	void adminsCanMakeAndUnmakeOtherAdminsButNotThemselves() throws Exception {
		UserService.User ivy = users.signIn("test", "ivy-" + UUID.randomUUID(), null, false, "Ivy");
		actAs(boss());
		putJson("/api/admin/users/" + boss().id() + "/admin", "{\"on\":false}").andExpect(status().isConflict());
		putJson("/api/admin/users/" + ivy.id() + "/admin", "{\"on\":true}").andExpect(status().isNoContent());
		actAs(ivy);
		getJson("/api/admin").andExpect(status().isOk());
		actAs(boss());
		putJson("/api/admin/users/" + ivy.id() + "/admin", "{\"on\":false}").andExpect(status().isNoContent());
		actAs(ivy);
		getJson("/api/admin").andExpect(status().isForbidden());
	}

}
