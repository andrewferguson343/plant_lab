package dev.plantlab;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.empty;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import dev.plantlab.user.UserService;

/** The lists screen: kept values come first in suggestions, hidden ones drop out, and each lab has its own. */
class PickListTest extends ApiTestBase {

	private UserService.User dana;

	@BeforeEach
	void freshLab() {
		dana = users.signIn("test", "dana-" + newId(), "dana@test.local", true, "Dana");
		actAs(dana);
	}

	private void lotFrom(String source) throws Exception {
		putJson("/api/seed-lots/" + newId(), """
				{"species":"Tomato","onHand":10,"unit":"seeds","source":"%s","stratification":{"method":"none"},"pelleted":false,"archived":false}
				""".formatted(source)).andExpect(status().is2xxSuccessful());
	}

	@Test
	void keptValuesComeFirstAndHiddenOnesDropOut() throws Exception {
		lotFrom("Baker Creek");
		lotFrom("baker creek ");
		lotFrom("Bakr Creek");

		getJson("/api/lists")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.suppliers.kept", empty()))
			.andExpect(jsonPath("$.suppliers.entered", hasItem("Bakr Creek")))
			.andExpect(jsonPath("$.media.starters", hasItem("Coco coir")));

		putJson("/api/lists/suppliers", """
				{"kept":["  Johnny's Seeds ", "Fedco", "johnny's seeds", ""],"hidden":["Bakr Creek", "Fedco"]}
				""")
			.andExpect(status().isOk())
			.andExpect(jsonPath("$.kept", contains("Johnny's Seeds", "Fedco")))
			.andExpect(jsonPath("$.hidden", contains("Bakr Creek")))
			.andExpect(jsonPath("$.entered", contains("Baker Creek")));

		getJson("/api/suggestions")
			.andExpect(jsonPath("$.suppliers", contains("Johnny's Seeds", "Fedco", "Baker Creek")));
	}

	@Test
	void startersStopOnceYouKeepYourOwn() throws Exception {
		getJson("/api/suggestions").andExpect(jsonPath("$.media", hasItem("Coco coir")));
		putJson("/api/lists/media", """
				{"kept":["Pon"],"hidden":[]}
				""").andExpect(status().isOk());
		getJson("/api/suggestions")
			.andExpect(jsonPath("$.media", contains("Pon")))
			.andExpect(jsonPath("$.pretreatments", hasItem("GA3 soak")));
	}

	@Test
	void eachLabHasItsOwnLists() throws Exception {
		putJson("/api/lists/storage", """
				{"kept":["Dana's wine fridge"],"hidden":[]}
				""").andExpect(status().isOk());
		actAs(bob);
		getJson("/api/lists").andExpect(jsonPath("$.storage.kept", not(hasItem("Dana's wine fridge"))));
		getJson("/api/suggestions").andExpect(jsonPath("$.storage", not(hasItem("Dana's wine fridge"))));
		actAs(null);
		getJson("/api/lists").andExpect(status().isUnauthorized());
	}

	@Test
	void badInputIsRefused() throws Exception {
		putJson("/api/lists/colours", """
				{"kept":["Red"],"hidden":[]}
				""").andExpect(status().isNotFound());
		putJson("/api/lists/media", """
				{"kept":["%s"],"hidden":[]}
				""".formatted("x".repeat(301))).andExpect(status().isUnprocessableEntity());
	}

}
