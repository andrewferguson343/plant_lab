package dev.plantlab.user;

import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import dev.plantlab.config.PlantLabProperties;

/** People who sign in, and the provider accounts they sign in with. */
@Service
public class UserService {

	public record User(UUID id, String name, String email, String handle, boolean publicLab, boolean admin) {
	}

	/** Why someone can't sign in; the sign-in screen explains each code. */
	public static class SignInRefused extends RuntimeException {

		public static final java.util.Set<String> CODES = java.util.Set.of("suspended", "closed");

		private final String code;

		SignInRefused(String code, String message) {
			super(message);
			this.code = code;
		}

		public String code() {
			return code;
		}

	}

	/** Owns everything from before sign-in existed, until its owner signs in (V16__owners.sql). */
	public static final UUID UNCLAIMED = UUID.fromString("00000000-0000-0000-0000-000000000001");

	private final JdbcClient jdbc;

	private final String ownerEmail;

	public UserService(JdbcClient jdbc, PlantLabProperties properties) {
		this.jdbc = jdbc;
		this.ownerEmail = properties.ownerEmail().strip().toLowerCase(Locale.ROOT);
	}

	/**
	 * Called on every sign-in: the user behind this provider account, created on first sign-in (open signup). An
	 * address only counts when the provider says it is verified.
	 */
	@Transactional
	public User signIn(String provider, String subject, String email, boolean emailVerified, String name) {
		String mail = emailVerified && email != null && !email.isBlank() ? email.strip().toLowerCase(Locale.ROOT) : null;
		String display = name == null || name.isBlank() ? (mail != null ? mail.substring(0, mail.indexOf('@')) : "") : name.strip();
		UUID id = jdbc.sql("SELECT user_id FROM app_user_identity WHERE provider = :p AND subject = :s")
			.param("p", provider)
			.param("s", subject)
			.query(UUID.class)
			.optional()
			.orElse(null);
		boolean owner = mail != null && !ownerEmail.isEmpty() && mail.equals(ownerEmail);
		if (id != null && suspended(id)) {
			throw new SignInRefused("suspended", "This account is suspended.");
		}
		if (id == null) {
			boolean claims = claimsTheOldLab(mail);
			if (!claims && !owner && !signupsOpen()) {
				throw new SignInRefused("closed", "New accounts aren't being made right now.");
			}
			id = claims ? UNCLAIMED : UUID.randomUUID();
			if (UNCLAIMED.equals(id)) {
				// becomes theirs: the name is filled in below, like any new user's
				jdbc.sql("UPDATE app_user SET name = '' WHERE id = :id").param("id", id).update();
			}
			else {
				jdbc.sql("INSERT INTO app_user (id, name, email) VALUES (:id, :name, :email)")
					.param("id", id)
					.param("name", display)
					.param("email", mail)
					.update();
			}
			jdbc.sql("INSERT INTO app_user_identity (provider, subject, user_id, email) VALUES (:p, :s, :id, :email)")
				.param("p", provider)
				.param("s", subject)
				.param("id", id)
				.param("email", mail)
				.update();
		}
		// a newly verified address is worth keeping; the name is the user's to change, so only fill it in if blank.
		// The site's owner (plantlab.owner-email, verified) is an admin; taking it away is done in the database.
		jdbc.sql("""
				UPDATE app_user SET last_login_at = now(), email = coalesce(:email, email),
				  name = CASE WHEN name = '' THEN :name ELSE name END,
				  admin = admin OR :owner
				WHERE id = :id
				""")
			.param("id", id)
			.param("email", mail)
			.param("name", display)
			.param("owner", owner)
			.update();
		return find(id).orElseThrow();
	}

	private boolean suspended(UUID id) {
		return jdbc.sql("SELECT suspended_at IS NOT NULL FROM app_user WHERE id = :id").param("id", id).query(Boolean.class).optional().orElse(false);
	}

	/** Whether people without an account can make one (an admin can close it; the owner can always get in). */
	public boolean signupsOpen() {
		return jdbc.sql("SELECT value FROM site_setting WHERE key = 'signups_open'").query(String.class).optional().map("true"::equals).orElse(true);
	}

	/**
	 * Whether this sign-in takes over the lab from before sign-in: a verified address matching
	 * {@code plantlab.owner-email}, and nobody has signed in as that user yet. Locks the row, so two first
	 * sign-ins at once can't both have it.
	 */
	private boolean claimsTheOldLab(String mail) {
		if (mail == null || ownerEmail.isEmpty() || !mail.equals(ownerEmail)) {
			return false;
		}
		return jdbc.sql("""
				SELECT NOT EXISTS (SELECT 1 FROM app_user_identity WHERE user_id = u.id)
				FROM app_user u WHERE u.id = :id FOR UPDATE
				""")
			.param("id", UNCLAIMED)
			.query(Boolean.class)
			.optional()
			.orElse(false);
	}

	public Optional<User> find(UUID id) {
		return jdbc.sql("SELECT id, name, email, handle, public_lab, admin FROM app_user WHERE id = :id")
			.param("id", id)
			.query((rs, n) -> new User(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("email"),
					rs.getString("handle"), rs.getBoolean("public_lab"), rs.getBoolean("admin")))
			.optional();
	}

}
