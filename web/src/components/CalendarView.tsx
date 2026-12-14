import { cal, openDialog, S, saveTask, st, toast } from '../lib/store';
import type { CalItem } from '../lib/types';
import { errText } from '../lib/api';
import { dd, fdy, pd, today } from '../lib/util';

const KIND: Record<CalItem['kind'], { tag: string; color: string }> = {
  task: { tag: 'Task', color: 'var(--s2)' },
  log: { tag: 'Log', color: 'var(--s1)' },
  'grow-start': { tag: 'Grow', color: 'var(--s5)' },
  'grow-end': { tag: 'Grow', color: 'var(--s5)' },
  sow: { tag: 'Sow', color: 'var(--s0)' },
  'strat-start': { tag: 'Strat', color: 'var(--s3)' },
  'strat-end': { tag: 'Strat', color: 'var(--s3)' },
};

function dayLabel(d: string) {
  const n = dd(today(), d);
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  const w = pd(d).toLocaleDateString(undefined, { weekday: 'long' });
  return n < 7 ? w : `${w}, ${fdy(d)}`;
}

/** Day-by-day agenda: overdue first, then today and the weeks ahead. */
export function CalendarView() {
  const td = today();
  const overdue = cal.filter((i) => i.overdue && !i.done);
  const upcoming = cal.filter((i) => !(i.overdue && !i.done));
  const days = new Map<string, CalItem[]>([[td, []]]);
  for (const i of upcoming) days.set(i.date, [...(days.get(i.date) || []), i]);
  const logsDue = cal.filter((i) => i.kind === 'log' && (i.overdue || i.date <= td)).length;

  return (
    <div>
      <section className="band dark">
        <div className="wrap">
          <div className="head" style={{ margin: 0 }}>
            <div>
              <h1>Calendar</h1>
              <p className="mut" style={{ marginTop: 10 }}>
                Tasks you plan, dates from your grows, and a reminder to log every running grow at least once a week.
              </p>
            </div>
            {st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'task', date: td })}>Add task</button>}
          </div>
          <div className="figs">
            <div className="fig"><b>{overdue.length || '—'}</b><span>overdue</span></div>
            <div className="fig"><b>{(days.get(td) || []).filter((i) => !i.done).length || '—'}</b><span>today</span></div>
            <div className="fig"><b>{logsDue || '—'}</b><span>{logsDue === 1 ? 'grow due a log' : 'grows due a log'}</span></div>
            <div className="fig"><b>{cal.filter((i) => i.kind === 'task' && !i.done).length || '—'}</b><span>open tasks</span></div>
          </div>
        </div>
      </section>
      <section className="band">
        <div className="wrap agenda">
          {overdue.length > 0 && (
            <div className="day overdue">
              <h2>Overdue</h2>
              <ul>{overdue.map((i) => <Item key={i.key} i={i} />)}</ul>
            </div>
          )}
          {[...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([d, items]) => (
            <div className="day" key={d}>
              <h2>{dayLabel(d)}<span className="mut"> {d === td || dd(td, d) === 1 ? fdy(d) : ''}</span></h2>
              {items.length ? <ul>{items.map((i) => <Item key={i.key} i={i} />)}</ul> : <p className="mut">Nothing planned.</p>}
            </div>
          ))}
          <p className="mut">Showing the next 8 weeks.</p>
        </div>
      </section>
    </div>
  );
}

function Item({ i }: { i: CalItem }) {
  const k = KIND[i.kind];
  const grow = i.experimentId && S.exp.has(i.experimentId) ? i.experimentId : null;
  const toggle = async () => {
    try {
      await saveTask(i.id!, { title: i.title, dueOn: i.date, experimentId: i.experimentId, notes: i.notes || '', done: !i.done });
    } catch (e) {
      toast(errText(e));
    }
  };
  return (
    <li className={`citem${i.done ? ' done' : ''}`}>
      {i.kind === 'task' && st.canEdit
        ? <input type="checkbox" checked={i.done} onChange={toggle} aria-label={`Done: ${i.title}`} />
        : <span className="ctag" style={{ background: k.color }}>{k.tag}</span>}
      <div className="cbody">
        {i.kind === 'task' && st.canEdit
          ? <button className="link ctitle" onClick={() => openDialog({ type: 'task', id: i.id })}>{i.title}</button>
          : <b className="ctitle">{i.title}</b>}
        <small>
          {[i.overdue && `Due ${fdy(i.date)}`, i.sub].filter(Boolean).join(' · ')}
          {grow && <> · <a href={`#e-${grow}`}>{i.kind === 'log' ? 'Open grow to log' : 'Open grow'}</a></>}
        </small>
        {i.kind === 'task' && i.notes && <small className="note">{i.notes}</small>}
      </div>
    </li>
  );
}
