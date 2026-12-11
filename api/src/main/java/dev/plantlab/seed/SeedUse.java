package dev.plantlab.seed;

import java.time.LocalDate;
import java.util.UUID;

/**
 * One sowing from a seed lot. Names are snapshots, so the record still reads after the group or
 * experiment is gone ({@code groupExists} false).
 */
public record SeedUse(UUID groupId, UUID experimentId, String experimentName, String groupName, int seeds,
		LocalDate sownOn, boolean groupExists) {
}
