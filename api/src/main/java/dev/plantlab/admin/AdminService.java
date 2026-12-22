package dev.plantlab.admin;

import java.sql.Array;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import dev.plantlab.account.AccountService;
import dev.plantlab.common.ApiException;

/**
 * What an admin can see: every account and how much its lab holds, and what has been happening lately. Counts and
 * times only, never what's in a lab (the privacy page promises as much).
 */
@Service
public class AdminService {

	public record Totals(long users, long joinedThisWeek, long activeThisWeek, long publicLabs, long grows, long plants,
			long observations, long photos, long photoBytes) {
	}

	public record UserRow(UUID id, String name, String email, String handle, boolean publicLab, boolean publicBlocked,
			boolean admin, Instant suspendedAt, String suspendedReason, List<String> signsInWith, Instant joined,
			Instant lastSignIn, Instant lastActive, long grows, long plants, long observations, long photos,
			long photoBytes) {
	}

	/** Things of one kind one user did within the same hour, rolled into one line. */
	public record Activity(UUID userId, String user, String kind, long count, Instant at) {
	}

	/** Someone's report of a public lab; {@code reporter} is null when they weren't signed in. */
	public record Report(UUID id, UUID ownerId, String owner, String handle, boolean publicNow, String reason,
			String reporter, Instant at) {
	}

	public record LogEntry(Instant at, String admin, String action, UUID targetId, String target, String detail) {
	}

	public record Settings(boolean signupsOpen) {
	}

	public record Overview(Totals totals, Settings settings, List<Report> reports, List<UserRow> users,
			List<Activity> activity, List<LogEntry> log) {
	}

	private final JdbcClient jdbc;

	private final AccountService accounts;

	private final dev.plantlab.events.EventStream events;

	public AdminService(JdbcClient jdbc, AccountService accounts, dev.plantlab.events.EventStream events) {
		this.jdbc = jdbc;
		this.accounts = accounts;
		this.events = events;
	}

	/** Read fresh on every request, so taking the flag away works at once. 403 for everyone else. */
	public void requireAdmin(UUID user) {
		boolean admin = jdbc.sql("SELECT admin FROM app_user WHERE id = :id")
			.param("id", user)
			.query(Boolean.class)
			.optional()
			.orElse(false);
		if (!admin) {
			throw ApiException.forbidden("Only admins can see this.");
		}
	}

	public Overview overview() {
		List<UserRow> users = users();
		Instant weekAgo = Instant.now().minus(7, ChronoUnit.DAYS);
		Totals totals = new Totals(users.size(),
				users.stream().filter(u -> u.joined().isAfter(weekAgo)).count(),
				users.stream().filter(u -> after(u.lastSignIn(), weekAgo) || after(u.lastActive(), weekAgo)).count(),
				users.stream().filter(u -> u.publicLab() && !u.publicBlocked() && u.suspendedAt() == null).count(),
				users.stream().mapToLong(UserRow::grows).sum(), users.stream().mapToLong(UserRow::plants).sum(),
				users.stream().mapToLong(UserRow::observations).sum(), users.stream().mapToLong(UserRow::photos).sum(),
				users.stream().mapToLong(UserRow::photoBytes).sum());
		boolean open = jdbc.sql("SELECT value FROM site_setting WHERE key = 'signups_open'").query(String.class).optional().map("true"::equals).orElse(true);
		return new Overview(totals, new Settings(open), reports(), users, activity(), log());
	}

	// ---------- what admins can do; each is written to the admin log ----------

	@Transactional
	public void suspend(UUID admin, UUID user, String reason) {
		String why = reason == null ? "" : reason.strip();
		if (why.isEmpty() || why.length() > 500) {
			throw ApiException.unprocessable("Say why, in up to 500 characters. The person doesn't see it; other admins do.");
		}
		Target t = target(admin, user, "suspend");
		jdbc.sql("UPDATE app_user SET suspended_at = now(), suspended_reason = :why WHERE id = :id")
			.param("id", user)
			.param("why", why)
			.update();
		endSessions(user);
		log(admin, "suspend", t, why);
	}

	@Transactional
	public void unsuspend(UUID admin, UUID user) {
		Target t = target(admin, user, null);
		jdbc.sql("UPDATE app_user SET suspended_at = NULL, suspended_reason = NULL WHERE id = :id").param("id", user).update();
		log(admin, "unsuspend", t, null);
	}

	/** Turns the public link off and keeps it off ({@code blocked}), or lets the owner turn it on again. */
	@Transactional
	public void blockPublicLab(UUID admin, UUID user, boolean blocked) {
		Target t = target(admin, user, null);
		jdbc.sql("UPDATE app_user SET public_blocked = :b, public_lab = public_lab AND NOT :b WHERE id = :id")
			.param("id", user)
			.param("b", blocked)
			.update();
		log(admin, blocked ? "hide-lab" : "allow-lab", t, null);
	}

	@Transactional
	public void setAdmin(UUID admin, UUID user, boolean on) {
		Target t = target(admin, user, on ? null : "remove your own admin");
		jdbc.sql("UPDATE app_user SET admin = :on WHERE id = :id").param("id", user).param("on", on).update();
		log(admin, on ? "grant-admin" : "revoke-admin", t, null);
	}

	/** Their whole lab goes, as when they delete it themselves. */
	@Transactional
	public void deleteAccount(UUID admin, UUID user, String reason) {
		Target t = target(admin, user, "delete your own account here; use Account and sharing");
		accounts.delete(user);
		events.disconnect(user);
		log(admin, "delete-account", t, reason == null || reason.isBlank() ? null : reason.strip());
	}

	@Transactional
	public void setSignupsOpen(UUID admin, boolean open) {
		jdbc.sql("UPDATE site_setting SET value = :v WHERE key = 'signups_open'").param("v", Boolean.toString(open)).update();
		log(admin, open ? "signups-open" : "signups-closed", null, null);
	}

	/**
	 * Closes a report, after doing what it asked for: {@code dismiss} (nothing), {@code hide} (the lab's public link,
	 * kept off) or {@code suspend} (the owner). Every open report of that lab closes with it.
	 */
	@Transactional
	public void resolveReport(UUID admin, UUID report, String action) {
		UUID owner = jdbc.sql("SELECT owner_id FROM lab_report WHERE id = :id AND resolved_at IS NULL")
			.param("id", report)
			.query(UUID.class)
			.optional()
			.orElseThrow(() -> ApiException.notFound("Open report"));
		switch (action == null ? "" : action) {
			case "dismiss" -> log(admin, "dismiss-report", target(admin, owner, null), null);
			case "hide" -> blockPublicLab(admin, owner, true);
			case "suspend" -> suspend(admin, owner, "Reported public lab");
			default -> throw ApiException.unprocessable("Resolve a report with dismiss, hide or suspend");
		}
		jdbc.sql("""
				UPDATE lab_report SET resolved_at = now(), resolved_by = :admin, resolution = :action
				WHERE owner_id = :owner AND resolved_at IS NULL
				""")
			.param("admin", admin)
			.param("action", action)
			.param("owner", owner)
			.update();
	}

	private record Target(UUID id, String name) {
	}

	/** The account an action is about; {@code notOnYourself} says what you can't do to yourself, if anything. */
	private Target target(UUID admin, UUID user, String notOnYourself) {
		if (notOnYourself != null && admin.equals(user)) {
			throw new ApiException(HttpStatus.CONFLICT, "You can't " + notOnYourself + ".");
		}
		return jdbc.sql("SELECT id, coalesce(nullif(name, ''), email, 'no name') AS label FROM app_user WHERE id = :id")
			.param("id", user)
			.query((rs, n) -> new Target(rs.getObject("id", UUID.class), rs.getString("label")))
			.optional()
			.orElseThrow(() -> ApiException.notFound("Account"));
	}

	private void endSessions(UUID user) {
		jdbc.sql("DELETE FROM spring_session WHERE principal_name = :p").param("p", user.toString()).update();
		events.disconnect(user);
	}

	private void log(UUID admin, String action, Target target, String detail) {
		jdbc.sql("""
				INSERT INTO admin_log (admin_id, admin_name, action, target_id, target_name, detail)
				SELECT :admin, coalesce(nullif(name, ''), email, 'an admin'), :action, :tid, :tname, :detail FROM app_user WHERE id = :admin
				""")
			.param("admin", admin)
			.param("action", action)
			.param("tid", target == null ? null : target.id(), java.sql.Types.OTHER)
			.param("tname", target == null ? null : target.name(), java.sql.Types.VARCHAR)
			.param("detail", detail, java.sql.Types.VARCHAR)
			.update();
	}

	private List<Report> reports() {
		return jdbc.sql("""
				SELECT r.id, r.owner_id, coalesce(nullif(o.name, ''), o.email) AS owner, o.handle,
				  (o.public_lab AND NOT o.public_blocked AND o.suspended_at IS NULL) AS public_now,
				  r.reason, p.name AS reporter, r.created_at
				FROM lab_report r JOIN app_user o ON o.id = r.owner_id LEFT JOIN app_user p ON p.id = r.reporter_id
				WHERE r.resolved_at IS NULL
				ORDER BY r.created_at DESC
				LIMIT 100
				""")
			.query((rs, n) -> new Report(rs.getObject("id", UUID.class), rs.getObject("owner_id", UUID.class),
					rs.getString("owner"), rs.getString("handle"), rs.getBoolean("public_now"), rs.getString("reason"),
					rs.getString("reporter"), instant(rs.getTimestamp("created_at"))))
			.list();
	}

	private List<LogEntry> log() {
		return jdbc.sql("SELECT at, admin_name, action, target_id, target_name, detail FROM admin_log ORDER BY at DESC, id DESC LIMIT 50")
			.query((rs, n) -> new LogEntry(instant(rs.getTimestamp("at")), rs.getString("admin_name"), rs.getString("action"),
					rs.getObject("target_id", UUID.class), rs.getString("target_name"), rs.getString("detail")))
			.list();
	}

	private static boolean after(Instant t, Instant since) {
		return t != null && t.isAfter(since);
	}

	/** People who have signed in at least once (not a lab that's still waiting to be claimed). */
	private List<UserRow> users() {
		return jdbc.sql("""
				SELECT u.id, u.name, u.email, u.handle, u.public_lab, u.public_blocked, u.admin, u.suspended_at,
				  u.suspended_reason, u.created_at, u.last_login_at,
				  (SELECT array_agg(DISTINCT i.provider ORDER BY i.provider) FROM app_user_identity i WHERE i.user_id = u.id) AS providers,
				  (SELECT count(*) FROM experiment x WHERE x.owner_id = u.id) AS grows,
				  (SELECT count(*) FROM plant x WHERE x.owner_id = u.id) AS plants,
				  (SELECT count(*) FROM observation x WHERE x.owner_id = u.id) AS observations,
				  (SELECT count(*) FROM photo x WHERE x.owner_id = u.id) AS photos,
				  (SELECT coalesce(sum(x.size_bytes), 0) FROM photo x WHERE x.owner_id = u.id) AS photo_bytes,
				  greatest(
				    (SELECT max(updated_at) FROM experiment x WHERE x.owner_id = u.id),
				    (SELECT max(updated_at) FROM treatment_group x WHERE x.owner_id = u.id),
				    (SELECT max(updated_at) FROM observation x WHERE x.owner_id = u.id),
				    (SELECT max(created_at) FROM photo x WHERE x.owner_id = u.id),
				    (SELECT max(updated_at) FROM plant x WHERE x.owner_id = u.id),
				    (SELECT max(updated_at) FROM seed_lot x WHERE x.owner_id = u.id),
				    (SELECT max(updated_at) FROM stock x WHERE x.owner_id = u.id),
				    (SELECT max(updated_at) FROM stock_move x WHERE x.owner_id = u.id),
				    (SELECT max(updated_at) FROM task x WHERE x.owner_id = u.id)) AS last_active
				FROM app_user u
				WHERE EXISTS (SELECT 1 FROM app_user_identity i WHERE i.user_id = u.id)
				ORDER BY coalesce(u.last_login_at, u.created_at) DESC
				""")
			.query((rs, n) -> new UserRow(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("email"),
					rs.getString("handle"), rs.getBoolean("public_lab"), rs.getBoolean("public_blocked"),
					rs.getBoolean("admin"), instant(rs.getTimestamp("suspended_at")), rs.getString("suspended_reason"),
					strings(rs.getArray("providers")), instant(rs.getTimestamp("created_at")),
					instant(rs.getTimestamp("last_login_at")), instant(rs.getTimestamp("last_active")), rs.getLong("grows"),
					rs.getLong("plants"), rs.getLong("observations"), rs.getLong("photos"), rs.getLong("photo_bytes")))
			.list();
	}

	/**
	 * The last 30 days, newest first: sign-ups, sign-ins and things added. A first sign-in is the sign-up, so it
	 * isn't listed twice.
	 */
	private List<Activity> activity() {
		return jdbc.sql("""
				WITH people AS (
				  SELECT u.* FROM app_user u WHERE EXISTS (SELECT 1 FROM app_user_identity i WHERE i.user_id = u.id)
				), ev AS (
				  SELECT id AS user_id, 'joined' AS kind, created_at AS at FROM people
				  UNION ALL SELECT id, 'signin', last_login_at FROM people
				    WHERE last_login_at > created_at + interval '1 minute'
				  UNION ALL SELECT owner_id, 'grow', created_at FROM experiment
				  UNION ALL SELECT owner_id, 'observation', created_at FROM observation
				  UNION ALL SELECT owner_id, 'photo', created_at FROM photo
				  UNION ALL SELECT owner_id, 'plant', created_at FROM plant
				  UNION ALL SELECT owner_id, 'lot', created_at FROM seed_lot
				  UNION ALL SELECT owner_id, 'task', created_at FROM task
				)
				SELECT ev.user_id, p.name, ev.kind, count(*) AS n, max(ev.at) AS at
				FROM ev JOIN people p ON p.id = ev.user_id
				WHERE ev.at > now() - interval '30 days'
				GROUP BY ev.user_id, p.name, ev.kind, date_trunc('hour', ev.at)
				ORDER BY at DESC
				LIMIT 80
				""")
			.query((rs, n) -> new Activity(rs.getObject("user_id", UUID.class), rs.getString("name"),
					rs.getString("kind"), rs.getLong("n"), instant(rs.getTimestamp("at"))))
			.list();
	}

	private static Instant instant(Timestamp t) {
		return t == null ? null : t.toInstant();
	}

	private static List<String> strings(Array a) throws SQLException {
		return a == null ? List.of() : List.of((String[]) a.getArray());
	}

}
