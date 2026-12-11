package dev.plantlab.observation;

import java.util.UUID;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;

/** Totals to date for one group: seeds sprouted and seedlings alive. At least one is set. */
public record GroupCount(@NotNull UUID groupId, @PositiveOrZero Integer sprouted, @PositiveOrZero Integer alive) {
}
