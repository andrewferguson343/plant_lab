package dev.plantlab.plant;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

/**
 * A tracked plant, in an experiment (and maybe one of its groups) or in the inventory on its own.
 * {@code experimentName}, {@code groupName}, {@code groupSpecies}, {@code groupVariety} and
 * {@code seedLotLabel} are read-only context; a plant without its own species shows its group's.
 * {@code role} is {@code mother} (kept for taking cuttings) or {@code special}; {@code cuttings} lists the
 * groups of cuttings taken from it. Plants kept by count live in the inventory instead.
 */
public record Plant(UUID id, UUID experimentId, UUID groupId, String tag, String status, LocalDate since,
		String notes, String species, String variety, String location, String source, LocalDate acquiredOn,
		UUID seedLotId, String experimentName, String groupName, String groupSpecies, String groupVariety,
		String seedLotLabel, String role, List<CuttingUse> cuttings, OffsetDateTime createdAt,
		OffsetDateTime updatedAt) {

	Plant withCuttings(List<CuttingUse> list) {
		return new Plant(id, experimentId, groupId, tag, status, since, notes, species, variety, location, source,
				acquiredOn, seedLotId, experimentName, groupName, groupSpecies, groupVariety, seedLotLabel,
				role, list, createdAt, updatedAt);
	}

}
