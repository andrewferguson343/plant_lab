package dev.plantlab.experiment;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Body of {@code PUT /api/experiments/{id}}. {@code parentId}, when set, makes this a replate of that
 * experiment, which must be flasked.
 */
public record ExperimentInput(
		@NotBlank @Size(max = 200) String name,
		@Size(max = 4000) String hypothesis,
		@NotNull @Pattern(regexp = "planning|active|done") String status,
		LocalDate startDate,
		LocalDate endDate,
		@Size(max = 20000) String notes,
		Boolean flasked,
		LocalDate flaskedOn,
		UUID parentId) {

	/** {@code flasked} is optional, so clients that don't know about flasking keep working. */
	public ExperimentInput {
		flasked = Boolean.TRUE.equals(flasked);
	}

}
