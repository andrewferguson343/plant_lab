package dev.plantlab.experiment;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * An experiment as the API returns it. {@code lastActivityAt} includes its newest log entry;
 * {@code summary} is the rollup the experiments table shows.
 */
public record Experiment(UUID id, String name, String hypothesis, String status, LocalDate startDate,
		LocalDate endDate, String notes, OffsetDateTime createdAt, OffsetDateTime updatedAt,
		OffsetDateTime lastActivityAt, ExperimentSummary summary) {
}
