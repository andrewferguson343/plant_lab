package dev.plantlab.user;

import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** People who sign in, and the provider accounts they sign in with. */
@Service
public class UserService {

	public record User(UUID id, String name, String email, String handle, boolean publicLab) {
	}

	private final JdbcClient jdbc;

	public UserService(JdbcClient jdbc) {
		this.jdbc = jdbc;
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
		if (id == null) {
			id = UUID.randomUUID();
			jdbc.sql("INSERT INTO app_user (id, name, email) VALUES (:id, :name, :email)")
				.param("id", id)
				.param("name", display)
				.param("email", mail)
				.update();
			jdbc.sql("INSERT INTO app_user_identity (provider, subject, user_id, email) VALUES (:p, :s, :id, :email)")
				.param("p", provider)
				.param("s", subject)
				.param("id", id)
				.param("email", mail)
				.update();
		}
		// a newly verified address is worth keeping; the name is the user's to change, so only fill it in if blank
		jdbc.sql("""
				UPDATE app_user SET last_login_at = now(), email = coalesce(:email, email),
				  name = CASE WHEN name = '' THEN :name ELSE name END
				WHERE id = :id
				""")
			.param("id", id)
			.param("email", mail)
			.param("name", display)
			.update();
		return find(id).orElseThrow();
	}

	public Optional<User> find(UUID id) {
		return jdbc.sql("SELECT id, name, email, handle, public_lab FROM app_user WHERE id = :id")
			.param("id", id)
			.query((rs, n) -> new User(rs.getObject("id", UUID.class), rs.getString("name"), rs.getString("email"),
					rs.getString("handle"), rs.getBoolean("public_lab")))
			.optional();
	}

}
