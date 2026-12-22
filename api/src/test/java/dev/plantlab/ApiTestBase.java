package dev.plantlab;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;

import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;

import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.TestPropertySource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import dev.plantlab.user.LabPrincipals;
import dev.plantlab.user.UserService;

/**
 * Boots the whole API against a real Postgres and drives it over HTTP (MockMvc), the way the UI does: PUTs carry
 * the X-Client header the CSRF guard asks for. Requests go as Alice unless a test switches to Bob or to no one.
 */
@SpringBootTest
@AutoConfigureMockMvc
@Import(TestcontainersConfiguration.class)
// tests make changes faster than people; LimitsTest turns this back down
@TestPropertySource(properties = "plantlab.limits.writes-per-minute=1000000")
public abstract class ApiTestBase {

	@Autowired
	protected MockMvc mvc;

	@Autowired
	protected UserService users;

	/** Two people with a lab each. */
	protected UserService.User alice, bob;

	private UserService.User acting;

	@BeforeEach
	void signInAlice() {
		alice = users.signIn("test", "alice", "alice@test.local", true, "Alice");
		bob = users.signIn("test", "bob", "bob@test.local", true, "Bob");
		acting = alice;
	}

	/** Following requests go as this user, or signed out with null. */
	protected void actAs(UserService.User user) {
		acting = user;
	}

	protected static UUID newId() {
		return UUID.randomUUID();
	}

	protected MockHttpServletRequestBuilder as(MockHttpServletRequestBuilder request) {
		return acting == null ? request : request.with(authentication(LabPrincipals.authentication(acting.id(), acting.name(), "test")));
	}

	protected ResultActions getJson(String path) throws Exception {
		return mvc.perform(as(get(path)));
	}

	protected ResultActions putJson(String path, String json) throws Exception {
		return mvc.perform(as(put(path).header("X-Client", "test").contentType(MediaType.APPLICATION_JSON).content(json)));
	}

	/** A 2×2 PNG, or {@code size}×{@code size} of noise (which doesn't compress) for a bigger file. */
	protected UUID uploadPhoto(int size) throws Exception {
		var img = new java.awt.image.BufferedImage(size, size, java.awt.image.BufferedImage.TYPE_INT_RGB);
		var rnd = new java.util.Random(size);
		for (int x = 0; x < size; x++) {
			for (int y = 0; y < size; y++) {
				img.setRGB(x, y, rnd.nextInt());
			}
		}
		var out = new java.io.ByteArrayOutputStream();
		javax.imageio.ImageIO.write(img, "png", out);
		String body = mvc.perform(as(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post("/api/photos")
				.header("X-Client", "test").contentType("image/png").content(out.toByteArray())))
			.andReturn().getResponse().getContentAsString();
		return body.contains("\"id\"") ? UUID.fromString(com.jayway.jsonpath.JsonPath.read(body, "$.id")) : null;
	}

	protected ResultActions postJson(String path, String json) throws Exception {
		return mvc.perform(as(org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post(path)
			.header("X-Client", "test").contentType(MediaType.APPLICATION_JSON).content(json)));
	}

	protected ResultActions deleteJson(String path) throws Exception {
		return mvc.perform(as(delete(path).header("X-Client", "test")));
	}

	// ---------- request bodies, as the UI sends them ----------

	protected static String lot(String species, int onHand) {
		return """
				{"species":"%s","onHand":%d,"unit":"seeds","stratification":{"method":"none"},"pelleted":false,"archived":false}
				""".formatted(species, onHand);
	}

	protected static String grow(String name) {
		return """
				{"name":"%s","status":"active","startDate":"2026-12-01","flasked":false}
				""".formatted(name);
	}

	protected static String group(UUID experimentId, UUID lotId, int sown) {
		return """
				{"experimentId":"%s","name":"Group","seedLotId":"%s","seedsSown":%d,"sowDate":"2026-12-01","propagation":"seed"}
				""".formatted(experimentId, lotId, sown);
	}

	protected static String count(UUID experimentId, UUID groupId, int sprouted) {
		return """
				{"experimentId":"%s","observedOn":"2026-12-05","counts":[{"groupId":"%s","sprouted":%d,"alive":%d}]}
				""".formatted(experimentId, groupId, sprouted, sprouted);
	}

}
