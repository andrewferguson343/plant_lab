package dev.plantlab.observation;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * One lab-log entry. About the whole experiment (no group or plant), one group, or one plant, and it
 * can carry cumulative counts for any number of groups.
 */
public record Observation(UUID id, UUID experimentId, LocalDate observedOn, UUID groupId, UUID plantId,
		List<GroupCount> counts, Environment environment, String note, List<UUID> photoIds,
		OffsetDateTime createdAt, OffsetDateTime updatedAt) {
}
