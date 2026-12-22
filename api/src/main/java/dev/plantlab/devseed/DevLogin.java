package dev.plantlab.devseed;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.context.annotation.Profile;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.config.SignInLinks;
import dev.plantlab.user.LabPrincipals;
import dev.plantlab.user.UserService;

/**
 * Development sign-in, no OAuth keys needed: two accounts, Alice (who owns the test lab) and Bob (who starts with
 * his own small one), so keeping labs apart can be tried by hand. Only in the {@code dev} profile; the path is open
 * to anyone in {@link dev.plantlab.config.SecurityConfig} and simply doesn't exist anywhere else.
 */
@RestController
@Profile("dev")
class DevLogin implements SignInLinks {

	static final Map<String, String> ACCOUNTS = new LinkedHashMap<>();
	static {
		ACCOUNTS.put("alice", "Alice (dev)");
		ACCOUNTS.put("bob", "Bob (dev)");
	}

	static String email(String who) {
		return who + "@dev.local";
	}

	private final UserService users;
	private final SecurityContextRepository contexts = new HttpSessionSecurityContextRepository();

	DevLogin(UserService users) {
		this.users = users;
	}

	@GetMapping("/api/dev/login")
	void login(@RequestParam("as") String who, HttpServletRequest request, HttpServletResponse response) throws IOException {
		String name = ACCOUNTS.get(who);
		if (name == null) {
			response.sendError(HttpServletResponse.SC_NOT_FOUND);
			return;
		}
		UserService.User user;
		try {
			user = users.signIn("dev", who, email(who), true, name);
		}
		catch (UserService.SignInRefused ex) {
			response.sendRedirect("/?signin=" + ex.code());
			return;
		}
		// a fresh session id on sign-in, as with the real providers
		request.getSession(true);
		request.changeSessionId();
		SecurityContext context = SecurityContextHolder.createEmptyContext();
		context.setAuthentication(LabPrincipals.authentication(user.id(), user.name(), "dev"));
		SecurityContextHolder.setContext(context);
		contexts.saveContext(context, request, response);
		response.sendRedirect("/");
	}

	@Override
	public List<SignIn> signInLinks() {
		return ACCOUNTS.entrySet().stream().map(a -> new SignIn("dev-" + a.getKey(), a.getValue(), "/api/dev/login?as=" + a.getKey())).toList();
	}

}
