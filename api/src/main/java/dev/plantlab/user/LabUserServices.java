package dev.plantlab.user;

import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.core.ParameterizedTypeReference;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.userinfo.DefaultOAuth2UserService;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserRequest;
import org.springframework.security.oauth2.client.userinfo.OAuth2UserService;
import org.springframework.security.oauth2.core.oidc.OidcUserInfo;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.core.user.OAuth2User;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/**
 * Turns a provider sign-in into a lab user: Google (OpenID Connect) and GitHub (plain OAuth2). Either way the
 * principal ends up carrying the lab's user id (see {@link LabPrincipals}).
 */
@Component
public class LabUserServices {

	private final UserService users;
	private final OidcUserService oidc = new OidcUserService();
	private final DefaultOAuth2UserService oauth2 = new DefaultOAuth2UserService();
	private final RestClient github = RestClient.create("https://api.github.com");

	public LabUserServices(UserService users) {
		this.users = users;
	}

	/** OpenID Connect providers (Google): the ID token says whether the address is verified. */
	public OAuth2UserService<OidcUserRequest, OidcUser> oidc() {
		return request -> {
			OidcUser user = oidc.loadUser(request);
			String provider = request.getClientRegistration().getRegistrationId();
			UserService.User lab = signIn(provider, user.getSubject(), user.getEmail(),
					Boolean.TRUE.equals(user.getEmailVerified()), user.getFullName());
			Map<String, Object> claims = new HashMap<>(user.getUserInfo() != null ? user.getUserInfo().getClaims() : Map.of());
			claims.put("sub", user.getSubject());
			claims.put(LabPrincipals.UID, lab.id().toString());
			claims.put("lab_name", lab.name());
			return new DefaultOidcUser(LabPrincipals.USER, user.getIdToken(), new OidcUserInfo(claims), LabPrincipals.UID);
		};
	}

	/** Plain OAuth2 providers (GitHub): the verified address comes from a second call. */
	public OAuth2UserService<OAuth2UserRequest, OAuth2User> oauth2() {
		return request -> {
			OAuth2User user = oauth2.loadUser(request);
			String provider = request.getClientRegistration().getRegistrationId();
			Object login = user.getAttributes().get("login"), name = user.getAttributes().get("name");
			String display = name != null && !name.toString().isBlank() ? name.toString() : login != null ? login.toString() : "";
			String email = "github".equals(provider) ? githubVerifiedEmail(request.getAccessToken().getTokenValue()) : null;
			UserService.User lab = signIn(provider, user.getName(), email, email != null, display);
			return LabPrincipals.principal(lab.id(), lab.name(), user.getAttributes());
		};
	}

	/** A refusal becomes a failed sign-in whose error code the failure handler passes on to the sign-in screen. */
	private UserService.User signIn(String provider, String subject, String email, boolean verified, String name) {
		try {
			return users.signIn(provider, subject, email, verified, name);
		}
		catch (UserService.SignInRefused ex) {
			throw new org.springframework.security.oauth2.core.OAuth2AuthenticationException(
					new org.springframework.security.oauth2.core.OAuth2Error(ex.code(), ex.getMessage(), null), ex.getMessage());
		}
	}

	private record GitHubEmail(String email, boolean primary, boolean verified) {
	}

	/** The account's primary verified address, else any verified one, else none. Needs the user:email scope. */
	private String githubVerifiedEmail(String token) {
		try {
			List<GitHubEmail> emails = github.get()
				.uri("/user/emails")
				.header("Authorization", "Bearer " + token)
				.header("Accept", "application/vnd.github+json")
				.retrieve()
				.body(new ParameterizedTypeReference<>() {
				});
			if (emails == null) {
				return null;
			}
			return emails.stream()
				.filter(GitHubEmail::verified)
				.sorted((a, b) -> Boolean.compare(b.primary(), a.primary()))
				.map(GitHubEmail::email)
				.findFirst()
				.orElse(null);
		}
		catch (RestClientException ex) {
			return null; // signing in still works; there is just no address on file
		}
	}

}
