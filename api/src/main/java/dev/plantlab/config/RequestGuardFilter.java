package dev.plantlab.config;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.Set;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Small, single-user security layer:
 * <ul>
 * <li>optional HTTP basic auth (on when {@code plantlab.auth.password} is set); with
 * {@code plantlab.auth.public-read}, reads are open to anyone and only writes need the password,</li>
 * <li>CSRF guard: mutating /api calls must carry the custom {@code X-Client} header, which a
 * cross-site form cannot send and a cross-site fetch cannot send without a CORS preflight we never
 * approve,</li>
 * <li>baseline security headers.</li>
 * </ul>
 */
@Component
public class RequestGuardFilter extends OncePerRequestFilter {

	public static final String CLIENT_HEADER = "X-Client";

	/** Request attribute: whether this request may change data. */
	public static final String CAN_EDIT = "plantlab.canEdit";

	/** Always asks for the password, so the browser prompts and then remembers it for all of /api/. */
	public static final String SIGN_IN_PATH = "/api/sign-in";

	private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS");

	private static final String CSP = String.join("; ",
			"default-src 'self'",
			"script-src 'self' 'unsafe-inline'",
			"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
			"font-src https://fonts.gstatic.com",
			"img-src 'self' blob: data:",
			"connect-src 'self'",
			"frame-ancestors 'none'");

	private final PlantLabProperties.Auth auth;

	public RequestGuardFilter(PlantLabProperties properties) {
		this.auth = properties.auth();
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		response.setHeader("X-Content-Type-Options", "nosniff");
		response.setHeader("Referrer-Policy", "no-referrer");
		response.setHeader("X-Frame-Options", "DENY");
		response.setHeader("Content-Security-Policy", CSP);

		String path = request.getRequestURI();
		if (path.startsWith("/actuator/health")) {
			chain.doFilter(request, response);
			return;
		}
		boolean signedIn = !auth.enabled() || authorized(request.getHeader(HttpHeaders.AUTHORIZATION));
		boolean read = SAFE_METHODS.contains(request.getMethod());
		boolean open = auth.publicRead() && read && !path.equals(SIGN_IN_PATH);
		if (!signedIn && !open) {
			response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Basic realm=\"Seed & Flask\", charset=\"UTF-8\"");
			response.sendError(HttpServletResponse.SC_UNAUTHORIZED);
			return;
		}
		request.setAttribute(CAN_EDIT, signedIn);
		if (path.startsWith("/api/") && !SAFE_METHODS.contains(request.getMethod())
				&& request.getHeader(CLIENT_HEADER) == null) {
			response.setStatus(HttpServletResponse.SC_FORBIDDEN);
			response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
			response.getWriter().write("{\"title\":\"Forbidden\",\"status\":403,\"detail\":\"Missing X-Client header\"}");
			return;
		}
		chain.doFilter(request, response);
	}

	private boolean authorized(String header) {
		if (header == null || !header.startsWith("Basic ")) {
			return false;
		}
		String decoded;
		try {
			decoded = new String(Base64.getDecoder().decode(header.substring(6).trim()), StandardCharsets.UTF_8);
		}
		catch (IllegalArgumentException ex) {
			return false;
		}
		int colon = decoded.indexOf(':');
		if (colon < 0) {
			return false;
		}
		boolean userOk = constantTimeEquals(decoded.substring(0, colon), auth.username());
		boolean passOk = constantTimeEquals(decoded.substring(colon + 1), auth.password());
		return userOk & passOk;
	}

	private static boolean constantTimeEquals(String a, String b) {
		return MessageDigest.isEqual(sha256(a), sha256(b));
	}

	private static byte[] sha256(String s) {
		try {
			return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
		}
		catch (NoSuchAlgorithmException ex) {
			throw new IllegalStateException(ex);
		}
	}

}
