package dev.plantlab.plant;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/plants/{id}}. No experiment means a plant on its own; {@code role} is mother or special (the default). */
public record PlantInput(
		UUID experimentId,
		UUID groupId,
		@NotBlank @Size(max = 60) String tag,
		@NotNull @Pattern(regexp = "seedling|growing|healthy|poor|ready|transplanted|flowering|fruiting|dormant|died|gave-away") String status,
		LocalDate since,
		@Size(max = 4000) String notes,
		@Size(max = 200) String species,
		@Size(max = 200) String variety,
		@Size(max = 300) String location,
		@Size(max = 200) String source,
		LocalDate acquiredOn,
		UUID seedLotId,
		@Pattern(regexp = "mother|special") String role) {

	public PlantInput {
		if (role == null) {
			role = "special";
		}
	}

}
