package dev.plantlab.calendar;

import java.time.LocalDate;
import java.util.UUID;

/**
 * One thing on the calendar. {@code kind}: task, log (a grow is due a weekly log entry), grow-start, grow-end,
 * sow, strat-start or strat-end. {@code overdue} is set for a task or log reminder whose date has passed.
 * For a task, {@code id} is the task and {@code notes}/{@code done} are its own.
 */
public record CalendarItem(String key, LocalDate date, String kind, String title, String sub, UUID experimentId,
		UUID id, String notes, boolean done, boolean overdue) {
}
