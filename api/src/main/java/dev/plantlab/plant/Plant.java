package dev.plantlab.plant;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/** An individually tagged plant, optionally in a treatment group. */
public record Plant(UUID id, UUID experimentId, UUID groupId, String tag, String status, LocalDate since,
		String notes, OffsetDateTime createdAt, OffsetDateTime updatedAt) {
}
