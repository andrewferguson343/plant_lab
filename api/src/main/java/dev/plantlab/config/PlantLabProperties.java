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
 */
@ConfigurationProperties("plantlab")
public record PlantLabProperties(@DefaultValue Login login, @DefaultValue("") String ownerEmail, @DefaultValue Photos photos) {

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

}
