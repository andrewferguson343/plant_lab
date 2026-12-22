package dev.plantlab.user;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.springframework.security.core.Authentication;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken;
import org.springframework.security.oauth2.core.user.DefaultOAuth2User;
import org.springframework.security.oauth2.core.user.OAuth2User;

/**
 * The signed-in user travels in the session as one of Spring's own OAuth2User types, carrying the lab's user id as
 * the {@value #UID} attribute. No class of ours is ever serialized into a session, so sessions survive a redeploy (and
 * a DevTools restart) without class-loading trouble.
 */
public final class LabPrincipals {

	/** Attribute holding the app_user id. */
	public static final String UID = "lab_uid";

	public static final List<GrantedAuthority> USER = List.of(new SimpleGrantedAuthority("ROLE_USER"));

	private LabPrincipals() {
	}

	/** A principal for this user, keeping the provider's own attributes alongside. */
	public static OAuth2User principal(UUID userId, String name, Map<String, Object> providerAttributes) {
		Map<String, Object> attrs = new HashMap<>(providerAttributes);
		attrs.put(UID, userId.toString());
		attrs.put("lab_name", name == null ? "" : name);
		return new DefaultOAuth2User(USER, attrs, UID);
	}

	/** A signed-in session for this user, as if they had come back from the provider. */
	public static OAuth2AuthenticationToken authentication(UUID userId, String name, String provider) {
		return new OAuth2AuthenticationToken(principal(userId, name, Map.of()), USER, provider);
	}

	/** The signed-in user, or null. */
	public static Me me(Authentication auth) {
		if (auth == null || !auth.isAuthenticated() || !(auth.getPrincipal() instanceof OAuth2User user)) {
			return null;
		}
		Object uid = user.getAttributes().get(UID);
		if (uid == null) {
			return null;
		}
		Object name = user.getAttributes().get("lab_name");
		return new Me(UUID.fromString(uid.toString()), name == null ? "" : name.toString());
	}

}
