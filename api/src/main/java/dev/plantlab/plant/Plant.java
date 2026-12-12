package dev.plantlab.plant;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * A tracked plant, in an experiment (and maybe one of its groups) or in the inventory on its own.
 * {@code experimentName}, {@code groupName}, {@code groupSpecies}, {@code groupVariety} and
 * {@code seedLotLabel} are read-only context; a plant without its own species shows its group's.
 * {@code mother} is true for a plant marked as a mother plant; {@code cuttings} lists the groups of cuttings
 * taken from it (a plant with cuttings taken counts as a mother either way).
 */
public record Plant(UUID id, UUID experimentId, UUID groupId, String tag, String status, LocalDate since,
		String notes, String species, String variety, String location, String source, LocalDate acquiredOn,
		UUID seedLotId, String experimentName, String groupName, String groupSpecies, String groupVariety,
		String seedLotLabel, boolean mother, List<CuttingUse> cuttings, OffsetDateTime createdAt,
		OffsetDateTime updatedAt) {

	Plant withCuttings(List<CuttingUse> list) {
		return new Plant(id, experimentId, groupId, tag, status, since, notes, species, variety, location, source,
				acquiredOn, seedLotId, experimentName, groupName, groupSpecies, groupVariety, seedLotLabel,
				mother, list, createdAt, updatedAt);
	}

}
