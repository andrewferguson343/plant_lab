package dev.plantlab;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.test.context.TestPropertySource;

/** Signing up is open, so one account can't use everything: photo space and how fast it can make changes. */
@TestPropertySource(properties = { "plantlab.limits.photo-bytes-per-user=40000", "plantlab.limits.writes-per-minute=6",
		"plantlab.limits.photos-per-hour=1000" })
class LimitsTest extends ApiTestBase {

	@Test
	void photosStopAtTheQuota() throws Exception {
		actAs(users.signIn("test", "dave-" + newId(), null, false, "Dave"));
		// 100×100 of noise is ~30 KB as PNG: one fits in 40 KB, two don't
		assertThat(uploadPhoto(100)).isNotNull();
		assertThat(uploadPhoto(100)).isNull();
		getJson("/api/account").andExpect(r -> assertThat(r.getResponse().getContentAsString()).contains("\"photoQuota\":40000"));
	}

	@Test
	void changesAreRateLimitedPerUser() throws Exception {
		actAs(users.signIn("test", "erin-" + newId(), null, false, "Erin"));
		for (int i = 0; i < 6; i++) {
			putJson("/api/experiments/" + newId(), grow("Fast " + i)).andExpect(status().isOk());
		}
		putJson("/api/experiments/" + newId(), grow("Too fast")).andExpect(status().isTooManyRequests())
			.andExpect(header().exists("Retry-After"));
		// reading isn't limited, and someone else isn't slowed down by Erin
		getJson("/api/experiments").andExpect(status().isOk());
		actAs(users.signIn("test", "frank-" + newId(), null, false, "Frank"));
		putJson("/api/experiments/" + newId(), grow("Frank's")).andExpect(status().isOk());
	}

}
