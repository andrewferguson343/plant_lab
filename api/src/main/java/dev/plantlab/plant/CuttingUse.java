package dev.plantlab.plant;

import java.time.LocalDate;
import java.util.UUID;

/** A group of cuttings taken from a mother plant: where it is, when, and how many. */
public record CuttingUse(UUID groupId, String groupName, UUID experimentId, String experimentName, LocalDate takenOn,
		Integer count) {
}
