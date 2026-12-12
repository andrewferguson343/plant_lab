package dev.plantlab.stock;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/** An inventory line: plants of one species and variety kept by count. {@code count} is on hand now. */
public record Stock(UUID id, String species, String variety, String location, String notes, int count,
		List<StockMove> moves, OffsetDateTime createdAt, OffsetDateTime updatedAt) {
}
