package dev.plantlab.stock;

import java.time.LocalDate;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;

/**
 * Body of {@code PUT /api/groups/{id}/stock}: move this many of the group's plants into the inventory line
 * for this species and variety, which is created if there is none.
 */
public record GroupStockInput(
		@NotBlank @Size(max = 200) String species,
		@Size(max = 200) String variety,
		@NotNull @PositiveOrZero Integer count,
		@NotNull LocalDate movedOn,
		@Size(max = 2000) String note) {
}
