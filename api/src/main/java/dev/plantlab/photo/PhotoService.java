package dev.plantlab.photo;

import java.util.Optional;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import dev.plantlab.common.ApiException;
import dev.plantlab.config.PlantLabProperties;

import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PhotoService {

	private static final Logger log = LoggerFactory.getLogger(PhotoService.class);

	public record PhotoRef(UUID id, String url, long sizeBytes, String contentType) {
	}

	public record StoredPhoto(String contentType, byte[] data) {
	}

	private final JdbcClient jdbc;

	private final PlantLabProperties.Photos settings;

	private final long quotaBytes;

	public PhotoService(JdbcClient jdbc, PlantLabProperties properties) {
		this.jdbc = jdbc;
		this.settings = properties.photos();
		this.quotaBytes = properties.limits().photoBytesPerUser();
	}

	public long maxBytes() {
		return settings.maxBytes();
	}

	/** Stores a photo, within the user's storage quota. */
	@Transactional
	public PhotoRef store(UUID owner, byte[] data) {
		String type = ImageType.sniff(data)
			.orElseThrow(() -> new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE,
					"Only JPEG, PNG, WebP and GIF images are accepted"));
		// one upload at a time per user, so two at once can't both squeeze under the quota
		jdbc.sql("SELECT 1 FROM app_user WHERE id = :owner FOR UPDATE").param("owner", owner).query(Integer.class).optional();
		if (usedBytes(owner) + data.length > quotaBytes) {
			throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, "Your photos are using all " + (quotaBytes >> 20)
					+ " MB of your space. Delete some log entries with photos to make room.");
		}
		UUID id = UUID.randomUUID();
		jdbc.sql("INSERT INTO photo (id, owner_id, content_type, size_bytes, data) VALUES (:id, :owner, :type, :size, :data)")
			.param("id", id)
			.param("owner", owner)
			.param("type", type)
			.param("size", data.length)
			.param("data", data)
			.update();
		return new PhotoRef(id, "/api/photos/" + id, data.length, type);
	}

	/** Bytes of photos this user keeps, attached or waiting for the sweeper. */
	public long usedBytes(UUID owner) {
		return jdbc.sql("SELECT coalesce(sum(size_bytes), 0) FROM photo WHERE owner_id = :owner")
			.param("owner", owner)
			.query(Long.class)
			.single();
	}

	public long quotaBytes() {
		return quotaBytes;
	}

	public Optional<StoredPhoto> find(UUID owner, UUID id) {
		return jdbc.sql("SELECT content_type, data FROM photo WHERE id = :id AND owner_id = :owner")
			.param("id", id)
			.param("owner", owner)
			.query((rs, n) -> new StoredPhoto(rs.getString("content_type"), rs.getBytes("data")))
			.optional();
	}

	/**
	 * Photos are uploaded before their log entry is saved, and survive a deleted entry long enough for
	 * Undo. Anything still unattached after the grace period goes.
	 */
	@Scheduled(initialDelayString = "PT5M", fixedDelayString = "PT1H")
	public int sweepOrphans() {
		int removed = jdbc.sql("""
				DELETE FROM photo p
				WHERE p.created_at < now() - make_interval(secs => :graceSeconds)
				  AND NOT EXISTS (SELECT 1 FROM observation_photo op WHERE op.photo_id = p.id)
				""")
			.param("graceSeconds", (double) settings.orphanGrace().toSeconds())
			.update();
		if (removed > 0) {
			log.info("Removed {} unattached photo(s)", removed);
		}
		return removed;
	}

}
