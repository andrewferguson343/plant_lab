package dev.plantlab.config;

import java.time.Duration;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * App settings under {@code plantlab.*}. Every value can be set from the environment,
 * e.g. {@code PLANTLAB_AUTH_PASSWORD}.
 */
@ConfigurationProperties("plantlab")
public record PlantLabProperties(@DefaultValue Auth auth, @DefaultValue Photos photos) {

	/**
	 * Optional HTTP basic auth. Disabled while {@code password} is blank. With {@code publicRead}, anyone can view
	 * the lab and only changes need the password.
	 */
	public record Auth(@DefaultValue("plant") String username, @DefaultValue("") String password,
			@DefaultValue("false") boolean publicRead) {
		public boolean enabled() {
			return password != null && !password.isBlank();
		}
	}

	/** Photo upload limit, and how long an unattached photo lives before the sweeper removes it. */
	public record Photos(@DefaultValue("33554432") long maxBytes, @DefaultValue("24h") Duration orphanGrace) {
	}

}
