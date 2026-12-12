package dev.plantlab.seed;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import dev.plantlab.group.Parent;
import dev.plantlab.group.Stratification;

/**
 * A seed lot as the API returns it. {@code onHand} is derived: for lots counted in seeds it already
 * has {@code seedsUsed} taken off. {@code stratification} is the lot's recommended treatment.
 * {@code pelleted} marks coated seed. {@code species} is the common name; {@code scientificName} the botanical one.
 */
public record SeedLot(UUID id, String species, String scientificName, String variety, String sourceType, String source, String lotCode,
		LocalDate acquiredOn, Integer harvestYear, double onHand, String unit, Double lowStockAt, Double germTestPct,
		LocalDate germTestedOn, Stratification stratification, String storage, Parent parent1, Parent parent2,
		boolean pelleted, boolean archived, String notes, long seedsUsed, int timesUsed, List<SeedUse> uses, OffsetDateTime createdAt,
		OffsetDateTime updatedAt) {
}
