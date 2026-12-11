package dev.plantlab.plant;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/plants/{id}}. */
public record PlantInput(
		@NotNull UUID experimentId,
		UUID groupId,
		@NotBlank @Size(max = 60) String tag,
		@NotNull @Pattern(regexp = "seedling|growing|transplanted|flowering|fruiting|dormant|died|gave-away") String status,
		LocalDate since,
		@Size(max = 4000) String notes) {
}
