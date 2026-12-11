package dev.plantlab.experiment;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/experiments/{id}}. */
public record ExperimentInput(
		@NotBlank @Size(max = 200) String name,
		@Size(max = 4000) String hypothesis,
		@NotNull @Pattern(regexp = "planning|active|done") String status,
		LocalDate startDate,
		LocalDate endDate,
		@Size(max = 20000) String notes) {
}
