package dev.plantlab.config;

import jakarta.servlet.http.HttpServletRequest;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/** Tells the UI whether this visitor can make changes, and gives signing in a URL. */
@RestController
class SessionController {

	private final PlantLabProperties.Auth auth;

	SessionController(PlantLabProperties properties) {
		this.auth = properties.auth();
	}

	/**
	 * @param canEdit whether this request carried the password (or none is needed)
	 * @param canSignIn whether a visitor who can't edit could sign in to
	 */
	record Session(boolean canEdit, boolean canSignIn) {
	}

	@GetMapping("/api/session")
	Session session(HttpServletRequest request) {
		boolean canEdit = Boolean.TRUE.equals(request.getAttribute(RequestGuardFilter.CAN_EDIT));
		return new Session(canEdit, auth.enabled() && !canEdit);
	}

	/** The filter only lets this through with the password; until then the browser shows its sign-in prompt. */
	@GetMapping(RequestGuardFilter.SIGN_IN_PATH)
	Session signIn(HttpServletRequest request) {
		return session(request);
	}

}
