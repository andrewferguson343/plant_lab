package dev.plantlab.stock;

import java.time.LocalDate;
import java.util.UUID;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * Body of {@code PUT /api/stock-moves/{id}}. {@code amount}: how many for bought, sold, died and gave-away
 * (always positive; the kind gives the direction), the signed change for other, and the new total for recount.
 * Moves from a grow are made on the group instead.
 */
public record StockMoveInput(
		@NotNull UUID stockId,
		@NotNull LocalDate movedOn,
		@NotNull @Pattern(regexp = "bought|sold|died|gave-away|recount|other") String kind,
		@NotNull Integer amount,
		@Size(max = 2000) String note) {
}
