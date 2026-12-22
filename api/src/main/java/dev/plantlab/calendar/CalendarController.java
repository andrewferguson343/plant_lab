package dev.plantlab.calendar;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import jakarta.validation.Valid;

import dev.plantlab.config.RequestGuardFilter;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import dev.plantlab.user.Me;

@RestController
class CalendarController {

	private final CalendarService calendar;

	CalendarController(CalendarService calendar) {
		this.calendar = calendar;
	}

	/**
	 * What's coming up from {@code today} (the viewer's date; the server's if omitted) for {@code days} days,
	 * plus anything overdue.
	 */
	@GetMapping("/api/calendar")
	List<CalendarItem> items(Me me, @RequestParam(required = false) LocalDate today, @RequestParam(defaultValue = "56") int days) {
		return calendar.items(me.id(), today == null ? LocalDate.now() : today, Math.max(1, Math.min(days, 366)));
	}

	@PutMapping("/api/tasks/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void putTask(Me me, @PathVariable UUID id, @Valid @RequestBody TaskInput body,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		calendar.upsertTask(me.id(), id, body, source);
	}

	@DeleteMapping("/api/tasks/{id}")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	void deleteTask(Me me, @PathVariable UUID id,
			@RequestHeader(name = RequestGuardFilter.CLIENT_HEADER, required = false) String source) {
		calendar.deleteTask(me.id(), id, source);
	}

}
