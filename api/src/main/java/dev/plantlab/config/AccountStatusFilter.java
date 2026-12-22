package dev.plantlab.config;

import java.io.IOException;
import java.util.UUID;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.authentication.AnonymousAuthenticationToken;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.filter.OncePerRequestFilter;

import dev.plantlab.user.LabPrincipals;
import dev.plantlab.user.Me;

/**
 * A session whose account was suspended or deleted counts as signed out, from the next request on: the session is
 * ended and the request goes on anonymous (so {@code /api/session} says "signed out" and the rest of /api answers
 * 401). One indexed lookup per API request.
 */
class AccountStatusFilter extends OncePerRequestFilter {

	private final JdbcClient jdbc;

	AccountStatusFilter(JdbcClient jdbc) {
		this.jdbc = jdbc;
	}

	@Override
	protected boolean shouldNotFilter(HttpServletRequest request) {
		return !request.getRequestURI().startsWith("/api/");
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
			throws ServletException, IOException {
		Me me = LabPrincipals.me(SecurityContextHolder.getContext().getAuthentication());
		if (me != null && !active(me.id())) {
			HttpSession session = request.getSession(false);
			if (session != null) {
				session.invalidate();
			}
			SecurityContext anonymous = SecurityContextHolder.createEmptyContext();
			anonymous.setAuthentication(new AnonymousAuthenticationToken("signed-out", "anonymousUser",
					AuthorityUtils.createAuthorityList("ROLE_ANONYMOUS")));
			SecurityContextHolder.setContext(anonymous);
		}
		chain.doFilter(request, response);
	}

	private boolean active(UUID user) {
		return jdbc.sql("SELECT suspended_at IS NULL FROM app_user WHERE id = :id")
			.param("id", user)
			.query(Boolean.class)
			.optional()
			.orElse(false);
	}

}
