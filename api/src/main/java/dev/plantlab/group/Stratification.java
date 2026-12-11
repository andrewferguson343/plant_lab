package dev.plantlab.group;

import java.time.LocalDate;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;

/** How seeds were stratified before sowing. Temperatures are stored in °C. */
public record Stratification(
		@NotNull @Pattern(regexp = "none|cold-moist|warm-moist|warm-cold|cold-dry|outdoor|other") String method,
		LocalDate startDate,
		@PositiveOrZero Integer days,
		@DecimalMin("-50") @DecimalMax("80") Double tempC) {

	public static final Stratification NONE = new Stratification("none", null, null, null);

}
