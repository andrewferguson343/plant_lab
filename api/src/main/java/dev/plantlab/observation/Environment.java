package dev.plantlab.observation;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Pattern;

/** Conditions at the time of the entry. Temperature in °C. */
public record Environment(
		@DecimalMin("-50") @DecimalMax("80") Double tempC,
		@DecimalMin("0") @DecimalMax("100") Double humidityPct,
		@DecimalMin("0") @DecimalMax("24") Double lightHours,
		@Pattern(regexp = "dry|moist|wet|soaked") String moisture) {

	boolean isEmpty() {
		return tempC == null && humidityPct == null && lightHours == null && moisture == null;
	}

}
