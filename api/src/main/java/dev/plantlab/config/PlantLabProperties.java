package dev.plantlab.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * App settings under {@code plantlab.*}. Every value can be set from the environment,
 * e.g. {@code PLANTLAB_LOGIN_GOOGLE_CLIENT_ID}.
 *
 * @param ownerEmail the lab that was here before sign-in existed belongs to whoever first signs in with this
 * verified address
 * @param contactEmail where people can reach whoever runs this site, shown on the privacy page; the owner's
 * address if not set
 */
@ConfigurationProperties("plantlab")
public record PlantLabProperties(@DefaultValue Login login, @DefaultValue("") String ownerEmail,
		@DefaultValue("") String contactEmail, @DefaultValue Photos photos, @DefaultValue Limits limits) {

	/** What the privacy page gives as the contact address, if any. */
	public String contact() {
		return !contactEmail.isBlank() ? contactEmail.strip() : ownerEmail.strip();
	}

	/** Sign-in providers. One without a client id is off; with none on, only development sign-in exists. */
	public record Login(@DefaultValue Provider google, @DefaultValue Provider github) {
	}

	public record Provider(@DefaultValue("") String clientId, @DefaultValue("") String clientSecret) {
		public boolean enabled() {
			return !clientId.isBlank() && !clientSecret.isBlank();
		}
	}

	/** Photo upload limit, and how long an unattached photo lives before the sweeper removes it. */
	public record Photos(@DefaultValue("33554432") long maxBytes, @DefaultValue("24h") Duration orphanGrace) {
	}

	/**
	 * What one user may use, since anyone can sign up.
	 *
	 * @param photoBytesPerUser total size of a user's photos (the UI shrinks photos before upload, to a few
	 * hundred KB, so 1 GB holds thousands)
	 * @param writesPerMinute changes per user per minute, with a burst of as many at once
	 * @param photosPerHour photo uploads per user per hour, with a burst of a fifth of that
	 */
	public record Limits(@DefaultValue("1073741824") long photoBytesPerUser, @DefaultValue("300") int writesPerMinute,
			@DefaultValue("200") int photosPerHour) {
	}

}
