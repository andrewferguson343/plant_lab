package dev.plantlab.group;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.UUID;

/**
 * A plant group (one arm of the experiment) as the API returns it.
 * {@code species} is the common name and {@code scientificName} the botanical one. {@code parent1} (seed parent) and
 * {@code parent2} (pollen parent) are set for a seed lot from a cross, otherwise null. {@code seedLotId} is the inventory lot the seeds came from.
 * {@code propagation} is {@code seed} or {@code cutting}; a cutting group has a {@code mother} plant, and its
 * {@code sowDate} and {@code seedsSown} are when and how many cuttings were taken. {@code stock} is set once
 * plants from the group have been moved into the inventory.
 */
public record TreatmentGroup(UUID id, UUID experimentId, String name, boolean control, int color, String species,
		String scientificName,
		String variety, String medium, Stratification stratification, String pretreatment, LocalDate sowDate,
		Integer seedsSown, String location, String notes, Parent parent1, Parent parent2, UUID seedLotId, String seedLotLabel, String propagation, Parent mother, StockTransfer stock, OffsetDateTime createdAt,
		OffsetDateTime updatedAt) {

	/** Plants moved from this group into an inventory line. */
	public record StockTransfer(UUID stockId, int count, LocalDate movedOn) {
	}

}
