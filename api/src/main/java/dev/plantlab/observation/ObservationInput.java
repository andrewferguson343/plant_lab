package dev.plantlab.observation;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/observations/{id}}. Counts and photos replace what was there. */
public record ObservationInput(
		@NotNull UUID experimentId,
		@NotNull LocalDate observedOn,
		UUID groupId,
		UUID plantId,
		@Size(max = 50) List<@Valid @NotNull GroupCount> counts,
		@Valid Environment environment,
		@Size(max = 20000) String note,
		@Size(max = 30) List<@NotNull UUID> photoIds) {

	public ObservationInput {
		counts = counts == null ? List.of() : counts;
		photoIds = photoIds == null ? List.of() : photoIds;
	}

}
