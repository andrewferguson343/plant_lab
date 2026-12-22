package dev.plantlab.admin;

import java.sql.Array;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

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

	public record UserRow(UUID id, String name, String email, String handle, boolean publicLab, boolean admin,
			List<String> signsInWith, Instant joined, Instant lastSignIn, Instant lastActive, long grows, long plants,
			long observations, long photos, long photoBytes) {
	}

	/** Things of one kind one user did within the same hour, rolled into one line. */
	public record Activity(UUID userId, String user, String kind, long count, Instant at) {
	}

	public record Overview(Totals totals, List<UserRow> users, List<Activity> activity) {
	}

	private final JdbcClient jdbc;

	public AdminService(JdbcClient jdbc) {
		this.jdbc = jdbc;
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
				users.stream().filter(UserRow::publicLab).count(),
				users.stream().mapToLong(UserRow::grows).sum(), users.stream().mapToLong(UserRow::plants).sum(),
				users.stream().mapToLong(UserRow::observations).sum(), users.stream().mapToLong(UserRow::photos).sum(),
				users.stream().mapToLong(UserRow::photoBytes).sum());
		return new Overview(totals, users, activity());
	}

	private static boolean after(Instant t, Instant since) {
		return t != null && t.isAfter(since);
	}

	/** People who have signed in at least once (not a lab that's still waiting to be claimed). */
	private List<UserRow> users() {
		return jdbc.sql("""
				SELECT u.id, u.name, u.email, u.handle, u.public_lab, u.admin, u.created_at, u.last_login_at,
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
					rs.getString("handle"), rs.getBoolean("public_lab"), rs.getBoolean("admin"),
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
