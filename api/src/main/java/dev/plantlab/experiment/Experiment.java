package dev.plantlab.experiment;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * An experiment as the API returns it. {@code lastActivityAt} includes its newest log entry;
 * {@code summary} is the rollup the experiments table shows. {@code parentId} is the flasked experiment
 * this one is a replate of, and {@code replateCount} how many replates were made from this one.
 * {@code archivedAt} is set while the grow is archived, and so read-only.
 */
public record Experiment(UUID id, String name, String hypothesis, String status, LocalDate startDate,
		LocalDate endDate, String notes, boolean flasked, LocalDate flaskedOn, UUID parentId, String parentName,
		int replateCount, OffsetDateTime archivedAt, OffsetDateTime createdAt, OffsetDateTime updatedAt,
		OffsetDateTime lastActivityAt, ExperimentSummary summary) {
}
