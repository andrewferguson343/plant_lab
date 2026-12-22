package dev.plantlab.calendar;

import java.sql.Types;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;

import dev.plantlab.common.ApiException;
import dev.plantlab.common.Owned;
import dev.plantlab.common.Rows;
import dev.plantlab.events.ChangeEvent;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The calendar: tasks you plan, plus dates the lab already knows (grows starting and ending, sowings and
 * cuttings, stratification), plus a reminder to log every running grow at least weekly. Archived grows
 * are left out.
 */
@Service
public class CalendarService {

	/** A running grow is due a log entry this many days after its last one. */
	static final int LOG_EVERY_DAYS = 7;

	private final JdbcClient jdbc;

	private final ApplicationEventPublisher events;

	public CalendarService(JdbcClient jdbc, ApplicationEventPublisher events) {
		this.jdbc = jdbc;
		this.events = events;
	}

	/** Everything from {@code today} through {@code today + days}, plus overdue tasks and log reminders. */
	public List<CalendarItem> items(UUID owner, LocalDate today, int days) {
		LocalDate to = today.plusDays(days);
		List<CalendarItem> out = new ArrayList<>();

		jdbc.sql("""
				SELECT t.id, t.title, t.due_on, t.notes, t.done_at, t.experiment_id, e.name AS exp_name
				FROM task t LEFT JOIN experiment e ON e.id = t.experiment_id
				WHERE t.owner_id = :owner
				  AND t.due_on <= :to AND (t.done_at IS NULL OR t.done_at::date >= :today OR t.due_on >= :today)
				""")
			.param("owner", owner)
			.param("to", to)
			.param("today", today)
			.query((rs, n) -> {
				LocalDate due = Rows.date(rs, "due_on");
				boolean done = rs.getTimestamp("done_at") != null;
				return new CalendarItem("task:" + Rows.uuid(rs, "id"), due, "task", rs.getString("title"),
						rs.getString("exp_name"), Rows.uuid(rs, "experiment_id"), Rows.uuid(rs, "id"), rs.getString("notes"),
						done, !done && due.isBefore(today));
			})
			.list()
			.forEach(out::add);

		// Weekly log reminder for each running grow, counted from its last entry (or its start).
		jdbc.sql("""
				SELECT e.id, e.name, coalesce(max(o.observed_on), e.start_date, e.created_at::date) AS since,
				       max(o.observed_on) AS last_logged
				FROM experiment e LEFT JOIN observation o ON o.experiment_id = e.id
				WHERE e.owner_id = :owner AND e.status = 'active' AND e.archived_at IS NULL
				GROUP BY e.id
				""")
			.param("owner", owner)
			.query((rs, n) -> {
				LocalDate due = Rows.date(rs, "since").plusDays(LOG_EVERY_DAYS);
				LocalDate last = Rows.date(rs, "last_logged");
				String sub = last == null ? "Nothing logged yet" : "Last logged " + last;
				UUID exp = Rows.uuid(rs, "id");
				return new CalendarItem("log:" + exp, due, "log", "Log " + rs.getString("name"), sub, exp, null, null,
						false, due.isBefore(today));
			})
			.list()
			.stream()
			.filter(i -> !i.date().isAfter(to))
			.forEach(out::add);

		// Dates on grows.
		jdbc.sql("""
				SELECT id, name, status, start_date, end_date FROM experiment
				WHERE owner_id = :owner AND archived_at IS NULL
				  AND (start_date BETWEEN :today AND :to OR end_date BETWEEN :today AND :to)
				""")
			.param("owner", owner)
			.param("today", today)
			.param("to", to)
			.query((rs, n) -> {
				List<CalendarItem> l = new ArrayList<>();
				UUID exp = Rows.uuid(rs, "id");
				String name = rs.getString("name");
				LocalDate start = Rows.date(rs, "start_date"), end = Rows.date(rs, "end_date");
				if (start != null && !start.isBefore(today) && !start.isAfter(to)) {
					l.add(new CalendarItem("start:" + exp, start, "grow-start", name + " starts",
							"planning".equals(rs.getString("status")) ? "Planned" : null, exp, null, null, false, false));
				}
				if (end != null && !end.isBefore(today) && !end.isAfter(to)) {
					l.add(new CalendarItem("end:" + exp, end, "grow-end", name + " ends", null, exp, null, null, false, false));
				}
				return l;
			})
			.list()
			.forEach(out::addAll);

		// Dates on plant groups: sowing or taking cuttings, and stratification.
		jdbc.sql("""
				SELECT g.id, g.name, g.propagation, g.sow_date, g.strat_start, g.strat_days, e.id AS exp_id, e.name AS exp_name
				FROM treatment_group g JOIN experiment e ON e.id = g.experiment_id
				WHERE g.owner_id = :owner AND e.archived_at IS NULL
				  AND (g.sow_date BETWEEN :today AND :to OR g.strat_start IS NOT NULL)
				""")
			.param("owner", owner)
			.param("today", today)
			.param("to", to)
			.query((rs, n) -> {
				List<CalendarItem> l = new ArrayList<>();
				UUID g = Rows.uuid(rs, "id"), exp = Rows.uuid(rs, "exp_id");
				String name = rs.getString("name"), grow = rs.getString("exp_name");
				LocalDate sow = Rows.date(rs, "sow_date"), strat = Rows.date(rs, "strat_start");
				Integer stratDays = Rows.integer(rs, "strat_days");
				boolean cut = "cutting".equals(rs.getString("propagation"));
				if (sow != null && !sow.isBefore(today) && !sow.isAfter(to)) {
					l.add(new CalendarItem("sow:" + g, sow, "sow", (cut ? "Take cuttings: " : "Sow ") + name, grow, exp, null,
							null, false, false));
				}
				if (strat != null && !strat.isBefore(today) && !strat.isAfter(to)) {
					l.add(new CalendarItem("stratin:" + g, strat, "strat-start", "Into stratification: " + name, grow, exp,
							null, null, false, false));
				}
				if (strat != null && stratDays != null) {
					LocalDate out2 = strat.plusDays(stratDays);
					if (!out2.isBefore(today) && !out2.isAfter(to)) {
						l.add(new CalendarItem("stratout:" + g, out2, "strat-end", "Out of stratification: " + name, grow, exp,
								null, null, false, false));
					}
				}
				return l;
			})
			.list()
			.forEach(out::addAll);

		out.sort(Comparator.comparing(CalendarItem::date).thenComparing(i -> !"log".equals(i.kind())).thenComparing(CalendarItem::title));
		return out;
	}

	@Transactional
	public void upsertTask(UUID owner, UUID id, TaskInput in, String source) {
		Owned.requireOwnOrNew(jdbc, owner, "task", id, "Task");
		if (in.experimentId() != null && !jdbc.sql("SELECT EXISTS (SELECT 1 FROM experiment WHERE id = :id AND owner_id = :owner)")
			.param("id", in.experimentId())
			.param("owner", owner)
			.query(Boolean.class)
			.single()) {
			throw ApiException.unprocessable("Grow " + in.experimentId() + " does not exist");
		}
		int rows = jdbc.sql("""
				INSERT INTO task (id, owner_id, title, due_on, experiment_id, notes, done_at)
				VALUES (:id, :owner, :title, :due, :exp, :notes, CASE WHEN :done THEN now() END)
				ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, due_on = EXCLUDED.due_on,
				  experiment_id = EXCLUDED.experiment_id, notes = EXCLUDED.notes,
				  done_at = CASE WHEN :done THEN coalesce(task.done_at, now()) END, updated_at = now()
				WHERE task.owner_id = EXCLUDED.owner_id
				""")
			.param("id", id)
			.param("owner", owner)
			.param("title", in.title().strip())
			.param("due", in.dueOn())
			.param("exp", in.experimentId(), Types.OTHER)
			.param("notes", Rows.text(in.notes()), Types.VARCHAR)
			.param("done", in.done())
			.update();
		if (rows == 0) {
			throw ApiException.notFound("Task");
		}
		events.publishEvent(ChangeEvent.upsert(owner, "task", id, in.experimentId(), source));
	}

	@Transactional
	public void deleteTask(UUID owner, UUID id, String source) {
		if (jdbc.sql("DELETE FROM task WHERE id = :id AND owner_id = :owner").param("id", id).param("owner", owner).update() > 0) {
			events.publishEvent(ChangeEvent.delete(owner, "task", id, null, source));
		}
	}

}
