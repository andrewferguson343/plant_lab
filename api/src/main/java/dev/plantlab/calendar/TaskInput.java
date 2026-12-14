package dev.plantlab.calendar;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/tasks/{id}}. */
public record TaskInput(
		@NotBlank @Size(max = 300) String title,
		@NotNull LocalDate dueOn,
		UUID experimentId,
		@Size(max = 4000) String notes,
		Boolean done) {

	public TaskInput {
		done = Boolean.TRUE.equals(done);
	}

}
