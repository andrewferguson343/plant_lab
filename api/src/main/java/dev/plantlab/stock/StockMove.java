package dev.plantlab.stock;

import java.time.LocalDate;
import java.util.UUID;

/**
 * One dated change to an inventory line. {@code qty} is signed (+ in, − out); a recount also has
 * {@code countTo}, the total counted. A move from a grow names the group it came from.
 */
public record StockMove(UUID id, UUID stockId, LocalDate movedOn, String kind, int qty, Integer countTo,
		UUID groupId, UUID experimentId, String experimentName, String groupName, String note) {
}
