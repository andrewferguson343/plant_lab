package dev.plantlab.admin;

import java.util.UUID;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import dev.plantlab.common.ApiException;
import dev.plantlab.config.RateLimiter;
import dev.plantlab.user.LabPrincipals;
import dev.plantlab.user.Me;

/**
 * "Report this lab", on a public lab: anyone may send one, signed in or not. It goes to the admins' queue. The
 * reporter's address is used for rate limiting only, never stored.
 */
@RestController
class ReportController {

	record Body(String reason) {
	}

	/** Past this many open reports of one lab, more are accepted but not kept: admins have the point already. */
	private static final int OPEN_PER_LAB = 50;

	private final JdbcClient jdbc;
	private final RateLimiter limiter;

	ReportController(JdbcClient jdbc, RateLimiter limiter) {
		this.jdbc = jdbc;
		this.limiter = limiter;
	}

	@PostMapping("/api/u/{handle}/report")
	@ResponseStatus(HttpStatus.ACCEPTED)
	void report(@PathVariable String handle, @RequestBody Body body, HttpServletRequest request, HttpServletResponse response) {
		String reason = body.reason() == null ? "" : body.reason().strip();
		if (reason.isEmpty() || reason.length() > 1000) {
			throw ApiException.unprocessable("Say what's wrong, in up to 1000 characters.");
		}
		UUID owner = jdbc.sql("""
				SELECT id FROM app_user
				WHERE handle = lower(:h) AND public_lab AND NOT public_blocked AND suspended_at IS NULL
				""")
			.param("h", handle)
			.query(UUID.class)
			.optional()
			.orElseThrow(() -> ApiException.notFound("Lab"));
		Me me = LabPrincipals.me(SecurityContextHolder.getContext().getAuthentication());
		limiter.checkReport(me != null ? me.id().toString() : "ip:" + request.getRemoteAddr(), response);
		jdbc.sql("""
				INSERT INTO lab_report (id, owner_id, reason, reporter_id)
				SELECT :id, :owner, :reason, :reporter
				WHERE (SELECT count(*) FROM lab_report WHERE owner_id = :owner AND resolved_at IS NULL) < :cap
				""")
			.param("id", UUID.randomUUID())
			.param("owner", owner)
			.param("reason", reason)
			.param("reporter", me == null ? null : me.id(), java.sql.Types.OTHER)
			.param("cap", OPEN_PER_LAB)
			.update();
	}

}
