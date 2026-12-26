package dev.plantlab.account;

import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import dev.plantlab.common.ApiException;
import dev.plantlab.experiment.ExperimentService;
import dev.plantlab.group.GroupService;
import dev.plantlab.observation.ObservationService;
import dev.plantlab.photo.PhotoService;
import dev.plantlab.plant.PlantService;
import dev.plantlab.seed.SeedLotService;
import dev.plantlab.stock.StockService;
import dev.plantlab.user.UserService;

/** A user's own account: settings, a copy of everything, and deleting it all. */
@Service
public class AccountService {

	public record Account(String name, String email, String handle, boolean publicLab, boolean publicBlocked,
			long photoBytes, long photoQuota) {
	}

	/** @param handle for the public link, /u/handle; blank for none */
	public record Settings(String name, String handle, Boolean publicLab) {
	}

	static final Pattern HANDLE = Pattern.compile("^[a-z0-9][a-z0-9-]{1,38}$");

	/** Handles that would look official. */
	static final Set<String> RESERVED = Set.of("admin", "administrator", "api", "help", "support", "staff", "official",
			"root", "system", "seedandflask", "seed-and-flask", "plantlab", "privacy", "login", "logout", "settings");

	private final JdbcClient jdbc;
	private final UserService users;
	private final PhotoService photos;
	private final ExperimentService experiments;
	private final GroupService groups;
	private final ObservationService observations;
	private final PlantService plants;
	private final SeedLotService lots;
	private final StockService stock;

	AccountService(JdbcClient jdbc, UserService users, PhotoService photos, ExperimentService experiments,
			GroupService groups, ObservationService observations, PlantService plants, SeedLotService lots,
			StockService stock) {
		this.jdbc = jdbc;
		this.users = users;
		this.photos = photos;
		this.experiments = experiments;
		this.groups = groups;
		this.observations = observations;
		this.plants = plants;
		this.lots = lots;
		this.stock = stock;
	}

	public Account get(UUID owner) {
		UserService.User u = users.find(owner).orElseThrow(() -> ApiException.notFound("Account"));
		boolean blocked = jdbc.sql("SELECT public_blocked FROM app_user WHERE id = :id").param("id", owner).query(Boolean.class).single();
		return new Account(u.name(), u.email(), u.handle(), u.publicLab(), blocked, photos.usedBytes(owner), photos.quotaBytes());
	}

	@Transactional
	public Account update(UUID owner, Settings in) {
		String name = in.name() == null ? null : in.name().strip();
		if (name != null && (name.isEmpty() || name.length() > 80)) {
			throw ApiException.unprocessable("A name is 1 to 80 characters");
		}
		String handle = in.handle() == null || in.handle().isBlank() ? null : in.handle().strip().toLowerCase(Locale.ROOT);
		if (handle != null && (!HANDLE.matcher(handle).matches() || handle.endsWith("-"))) {
			throw ApiException.unprocessable("A link name is 2 to 39 lowercase letters, digits and dashes, starting with a letter or digit");
		}
		if (handle != null && RESERVED.contains(handle)) {
			throw new ApiException(HttpStatus.CONFLICT, "That link name is taken");
		}
		boolean publicLab = Boolean.TRUE.equals(in.publicLab());
		if (publicLab && handle == null) {
			throw ApiException.unprocessable("Pick a link name to make your lab public");
		}
		if (publicLab && get(owner).publicBlocked()) {
			throw ApiException.unprocessable("An admin turned off sharing for your lab, so it can't be made public.");
		}
		try {
			jdbc.sql("""
					UPDATE app_user SET name = coalesce(:name, name), handle = :handle, public_lab = :pub WHERE id = :id
					""")
				.param("id", owner)
				.param("name", name, java.sql.Types.VARCHAR)
				.param("handle", handle, java.sql.Types.VARCHAR)
				.param("pub", publicLab)
				.update();
		}
		catch (DuplicateKeyException ex) {
			throw new ApiException(HttpStatus.CONFLICT, "That link name is taken");
		}
		return get(owner);
	}

	/**
	 * Everything in the lab, as JSON: what the API serves for each part. Photos are listed by id with their URL
	 * (fetch them signed in); the bytes are not inlined.
	 */
	public Map<String, Object> export(UUID owner) {
		Map<String, Object> out = new LinkedHashMap<>();
		out.put("format", "seed-and-flask-export/1");
		out.put("exportedAt", OffsetDateTime.now());
		Account account = get(owner);
		out.put("account", Map.of("name", account.name(), "email", account.email() == null ? "" : account.email()));
		out.put("grows", experiments.list(owner).stream().map(e -> {
			Map<String, Object> g = new LinkedHashMap<>();
			g.put("grow", e);
			g.put("groups", groups.listByExperiment(owner, e.id()));
			g.put("plants", plants.listByExperiment(owner, e.id()));
			g.put("log", observations.listByExperiment(owner, e.id()));
			return g;
		}).toList());
		out.put("seedLots", lots.list(owner));
		out.put("plants", plants.listAll(owner));
		out.put("inventory", stock.list(owner));
		out.put("tasks", jdbc.sql("""
				SELECT id, title, due_on, experiment_id, notes, done_at FROM task WHERE owner_id = :owner ORDER BY due_on
				""").param("owner", owner).query().listOfRows());
		out.put("lists", jdbc.sql("""
				SELECT kind, value, hidden FROM pick_value WHERE owner_id = :owner ORDER BY kind, position
				""").param("owner", owner).query().listOfRows());
		List<Map<String, Object>> pics = jdbc.sql("""
				SELECT id, content_type, size_bytes, created_at FROM photo WHERE owner_id = :owner ORDER BY created_at
				""").param("owner", owner).query().listOfRows();
		pics.forEach(p -> p.put("url", "/api/photos/" + p.get("id")));
		out.put("photos", pics);
		return out;
	}

	/** Deletes the user and, by cascade, every row of their lab and their sign-ins. Signs out all their sessions. */
	@Transactional
	public void delete(UUID owner) {
		jdbc.sql("DELETE FROM app_user WHERE id = :id").param("id", owner).update();
		jdbc.sql("DELETE FROM spring_session WHERE principal_name = :p").param("p", owner.toString()).update();
	}

}
