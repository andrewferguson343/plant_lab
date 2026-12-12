package dev.plantlab.stock;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Body of {@code PUT /api/stock/{id}}. Counts change through moves. */
public record StockInput(
		@NotBlank @Size(max = 200) String species,
		@Size(max = 200) String variety,
		@Size(max = 300) String location,
		@Size(max = 4000) String notes) {
}
