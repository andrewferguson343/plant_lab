package dev.plantlab.group;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/groups/{id}}. */
public record GroupInput(
		@NotNull UUID experimentId,
		@NotBlank @Size(max = 120) String name,
		Boolean control,
		@Min(0) @Max(5) Integer color,
		@Size(max = 200) String species,
		@Size(max = 200) String variety,
		@Size(max = 200) String medium,
		@Valid Stratification stratification,
		@Size(max = 500) String pretreatment,
		LocalDate sowDate,
		@PositiveOrZero Integer seedsSown,
		@Size(max = 300) String location,
		@Size(max = 20000) String notes,
		@Valid ParentInput parent1,
		@Valid ParentInput parent2,
		UUID seedLotId) {

	// Boxed + defaulted: Jackson 3 rejects a missing primitive (FAIL_ON_NULL_FOR_PRIMITIVES is on).
	public GroupInput {
		control = control != null && control;
		color = color == null ? 0 : color;
		if (stratification == null) {
			stratification = Stratification.NONE;
		}
	}

}
