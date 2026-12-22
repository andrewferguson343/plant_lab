package dev.plantlab;

import static org.hamcrest.Matchers.hasItem;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.UUID;

import org.junit.jupiter.api.Test;

/** The core loop end to end: a seed lot, a grow sown from it, a count, and the numbers that come out. */
class GrowFlowTest extends ApiTestBase {

	@Test
	void sowingTakesSeedAndCountsRollUp() throws Exception {
		UUID lot = newId(), exp = newId(), grp = newId();
		putJson("/api/seed-lots/" + lot, lot("Flow tomato", 50)).andExpect(status().isOk());
		putJson("/api/experiments/" + exp, grow("Flow grow")).andExpect(status().isOk());
		putJson("/api/groups/" + grp, group(exp, lot, 20)).andExpect(status().isOk());
		putJson("/api/observations/" + newId(), count(exp, grp, 15)).andExpect(status().isOk());

		getJson("/api/seed-lots").andExpect(status().isOk())
			.andExpect(jsonPath("$[?(@.id == '%s')].onHand", lot).value(hasItem(30.0)));
		getJson("/api/experiments/" + exp).andExpect(status().isOk())
			.andExpect(jsonPath("$.summary.seedsSown").value(20))
			.andExpect(jsonPath("$.summary.germinationPct").value(75.0));
	}

	@Test
	void writesNeedTheClientHeader() throws Exception {
		mvc.perform(as(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put("/api/experiments/" + newId())
			.contentType("application/json").content(grow("No header"))))
			.andExpect(status().isForbidden());
	}

}
