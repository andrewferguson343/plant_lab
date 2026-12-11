package dev.plantlab.plant;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * A tracked plant, in an experiment (and maybe one of its groups) or in the inventory on its own.
 * {@code experimentName}, {@code groupName}, {@code groupSpecies}, {@code groupVariety} and
 * {@code seedLotLabel} are read-only context; a plant without its own species shows its group's.
 */
public record Plant(UUID id, UUID experimentId, UUID groupId, String tag, String status, LocalDate since,
		String notes, String species, String variety, String location, String source, LocalDate acquiredOn,
		UUID seedLotId, String experimentName, String groupName, String groupSpecies, String groupVariety,
		String seedLotLabel, OffsetDateTime createdAt, OffsetDateTime updatedAt) {
}
