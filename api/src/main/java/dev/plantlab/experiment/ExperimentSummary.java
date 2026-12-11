package dev.plantlab.experiment;

import java.time.LocalDate;

/**
 * Rollup from the {@code experiment_summary} view, for the experiments table.
 *
 * @param germinationPct sprouted / sown across groups with seeds sown, or null before the first count
 * @param bestGroup      the group with the highest germination so far
 * @param nextStratEnd   the soonest stratification end date that is today or later
 */
public record ExperimentSummary(int groupCount, int plantCount, int observationCount, String species,
		Long seedsSown, Long sprouted, Long alive, Double germinationPct, String bestGroup, Double bestGroupPct,
		LocalDate nextStratEnd, LocalDate lastObservedOn) {
}
