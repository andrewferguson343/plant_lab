package dev.plantlab.config;

import java.io.IOException;
import java.util.Set;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * What Spring Security doesn't do here (sign-in is {@link SecurityConfig}):
 * <ul>
 * <li>CSRF guard: mutating /api calls must carry the custom {@code X-Client} header, which a
 * cross-site form cannot send and a cross-site fetch cannot send without a CORS preflight we never
 * approve,</li>
 * <li>baseline security headers, and a content security policy for the UI.</li>
 * </ul>
 */
@Component
public class RequestGuardFilter extends OncePerRequestFilter {

	public static final String CLIENT_HEADER = "X-Client";

	private static final Set<String> SAFE_METHODS = Set.of("GET", "HEAD", "OPTIONS");

	private static final String CSP = String.join("; ",
			"default-src 'self'",
			"script-src 'self' 'unsafe-inline'",
			"style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
			"font-src https://fonts.gstatic.com",
			"img-src 'self' blob: data:",
			"connect-src 'self'",
			// signing in leaves for the provider's page with a plain navigation; forms never post anywhere else
			"form-action 'self'",
			"frame-ancestors 'none'");

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		response.setHeader("X-Content-Type-Options", "nosniff");
		response.setHeader("Referrer-Policy", "no-referrer");
		response.setHeader("X-Frame-Options", "DENY");
		response.setHeader("Content-Security-Policy", CSP);

		String path = request.getRequestURI();
		if (path.startsWith("/api/") && !SAFE_METHODS.contains(request.getMethod())
				&& request.getHeader(CLIENT_HEADER) == null) {
			response.setStatus(HttpServletResponse.SC_FORBIDDEN);
			response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
			response.getWriter().write("{\"title\":\"Forbidden\",\"status\":403,\"detail\":\"Missing X-Client header\"}");
			return;
		}
		chain.doFilter(request, response);
	}

}
