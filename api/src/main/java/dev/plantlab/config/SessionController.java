package dev.plantlab.config;

import java.util.ArrayList;
import java.util.List;

import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.user.LabPrincipals;
import dev.plantlab.user.Me;
import dev.plantlab.user.UserService;

/** Tells the UI who is signed in, if anyone, and how to sign in. */
@RestController
class SessionController {

	private final UserService users;
	private final SecurityConfig.LoginProviders providers;
	private final List<SignInLinks> extraLinks;

	SessionController(UserService users, SecurityConfig.LoginProviders providers, List<SignInLinks> extraLinks) {
		this.users = users;
		this.providers = providers;
		this.extraLinks = extraLinks;
	}

	public record SessionUser(String id, String name, String email, boolean admin) {
	}

	/**
	 * @param canEdit whether this visitor is signed in (and so can change their lab)
	 * @param canSignIn whether they aren't yet
	 */
	record Session(boolean canEdit, boolean canSignIn, SessionUser user, List<SignInLinks.SignIn> signIn) {
	}

	@GetMapping("/api/session")
	Session session() {
		Me me = LabPrincipals.me(SecurityContextHolder.getContext().getAuthentication());
		SessionUser user = me == null ? null
				: users.find(me.id()).map(u -> new SessionUser(u.id().toString(), u.name(), u.email(), u.admin())).orElse(null);
		List<SignInLinks.SignIn> options = new ArrayList<>();
		if (user == null) {
			providers.list().forEach(r -> options.add(new SignInLinks.SignIn(r.getRegistrationId(), r.getClientName(),
					"/oauth2/authorization/" + r.getRegistrationId())));
			extraLinks.forEach(l -> options.addAll(l.signInLinks()));
		}
		return new Session(user != null, user == null, user, options);
	}

}
