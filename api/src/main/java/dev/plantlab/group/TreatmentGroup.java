package dev.plantlab.group;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * A treatment group (one arm of the experiment) as the API returns it. {@code parent1} (seed parent) and
 * {@code parent2} (pollen parent) are set for a seed lot from a cross, otherwise null. {@code seedLotId} is the inventory lot the seeds came from.
 */
public record TreatmentGroup(UUID id, UUID experimentId, String name, boolean control, int color, String species,
		String variety, String medium, Stratification stratification, String pretreatment, LocalDate sowDate,
		Integer seedsSown, String location, String notes, Parent parent1, Parent parent2, UUID seedLotId, String seedLotLabel, OffsetDateTime createdAt,
		OffsetDateTime updatedAt) {
}
