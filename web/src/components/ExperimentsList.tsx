import { cal, openDialog, S, st } from '../lib/store';
import { dayInfo, lastActivity, loggedInfo, parentName, replatesOf, SORDER, STATUS } from '../lib/selectors';
import type { Exp } from '../lib/types';
import { fd, matches, plural, today } from '../lib/util';
import { Figs, SortTh, Tabs, useViewState } from './ui';

const SORTS: Record<string, (a: Exp, b: Exp) => number> = {
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }),
  status: (a, b) => (SORDER[a.status] ?? 3) - (SORDER[b.status] ?? 3) || lastActivity(b) - lastActivity(a),
  day: (a, b) => dayInfo(a).v - dayInfo(b).v,
  sown: (a, b) => (a.sum.seedsSown ?? -1) - (b.sum.seedsSown ?? -1),
  germ: (a, b) => (a.sum.germinationPct ?? -1) - (b.sum.germinationPct ?? -1),
  strat: (a, b) => (a.sum.nextStratEnd || '9999').localeCompare(b.sum.nextStratEnd || '9999'),
  logged: (a, b) => loggedInfo(a).v - loggedInfo(b).v,
};

export function ExperimentsList() {
  const [lf, set, sortBy] = useViewState('pl.list', { status: 'all', q: '', sort: 'status', dir: 1 });
  // Archived grows only show under their own tab, and don't count toward the totals.
  const every = [...S.exp.values()].map((e) => (e.sum ? e : { ...e, sum: {} }));
  const all = every.filter((e) => !e.archivedAt), archived = every.filter((e) => e.archivedAt);
  const n: Record<string, number> = { all: all.length, active: 0, planning: 0, done: 0, archived: archived.length };
  for (const e of all) n[e.status] = (n[e.status] || 0) + 1;
  const logsDue = cal.filter((i) => i.kind === 'log' && (i.overdue || i.date <= today())).length;
  const sub = ([[n.active, 'running'], [n.planning, 'planning'], [n.done, 'finished'], [n.archived, 'archived']] as [number, string][])
    .filter((x) => x[0]).map((x) => x.join(' ')).join(' · ');

  const run = all.filter((e) => e.status === 'active'), counted = run.filter((e) => e.sum.germinationPct != null);
  const sown = run.reduce((s, e) => s + (e.sum.seedsSown || 0), 0);
  const cs = counted.reduce((s, e) => s + (e.sum.seedsSown || 0), 0), cg = counted.reduce((s, e) => s + (e.sum.sprouted || 0), 0);
  const next = all.filter((e) => e.sum.nextStratEnd && e.status !== 'done')
    .sort((a, b) => a.sum.nextStratEnd!.localeCompare(b.sum.nextStratEnd!))[0];

  const q = lf.q.trim().toLowerCase();
  const rows = (lf.status === 'archived' ? archived : all)
    .filter((e) => lf.status === 'all' || lf.status === 'archived' || e.status === lf.status)
    .filter((e) => matches(q, [e.name, e.hyp, e.notes, e.sum.species, e.sum.bestGroup, e.parent && parentName(e), e.flasked && 'flasked']));
  const by = SORTS[lf.sort] || SORTS.status;
  rows.sort((a, b) => by(a, b) * lf.dir || a.name.localeCompare(b.name));
  const onSort = (k: string) => sortBy(k, ['name', 'status', 'strat']);
  const th = (k: string, label: string) => <SortTh k={k} label={label} state={lf} onSort={onSort} />;

  return (
    <div>
      <section className="band dark">
        <div className="wrap">
          <div className="head" style={{ margin: 0 }}>
            <div>
              <h1>Grows</h1>
              <p className="mut" style={{ marginTop: 10 }}>{sub}</p>
              {st.canEdit && logsDue > 0 && (
                <p className="due">
                  {logsDue === 1 ? '1 grow is' : `${logsDue} grows are`} due a weekly log entry. <a href="#calendar">See the calendar</a>
                </p>
              )}
            </div>
            {st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'exp' })}>New grow</button>}
          </div>
          <Figs items={[
            [n.active, 'running now'],
            [sown || '—', 'seeds and cuttings in running grows'],
            [cs ? Math.round((cg / cs) * 100) + '%' : '—', 'sprouted or rooted across running'],
            [next ? fd(next.sum.nextStratEnd) : '—', next ? `next out of strat: ${next.name}` : 'nothing in stratification'],
          ]} />
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          <div className="lbar">
            <Tabs label="Filter by status" defs={[['all', 'All'], ['active', 'Running'], ['planning', 'Planning'], ['done', 'Finished'], ['archived', 'Archived']]}
              counts={n} value={lf.status} onChange={(status) => set({ status })} />
            <input type="search" placeholder="Search name, species, notes" aria-label="Search grows" value={lf.q}
              onChange={(e) => set({ q: e.target.value })} />
          </div>
          <div className="scroll">
            <table className="stack xt">
              <thead>
                <tr>
                  {th('name', 'Grow')}
                  {th('status', 'Status')}
                  {th('day', 'Day')}
                  {th('sown', 'Started')}
                  {th('germ', 'Sprouted / rooted')}
                  <th>Leading group</th>
                  {th('strat', 'Out of strat')}
                  {th('logged', 'Last logged')}
                </tr>
              </thead>
              <tbody>
                {rows.length ? rows.map((e) => <Row key={e.id} e={e} />) : (
                  <tr><td colSpan={8} className="mut" style={{ textAlign: 'center', padding: 28 }}>No grows match.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

function Row({ e }: { e: Exp }) {
  const s = e.sum, d = dayInfo(e), lg = loggedInfo(e), pct = s.germinationPct == null ? null : Number(s.germinationPct);
  const nr = replatesOf(e.id).length;
  const sub = [
    e.parent && `Replate of ${parentName(e)}`,
    e.flasked && (nr ? `Flasked · ${plural(nr, 'replate')}` : 'Flasked'),
    s.species,
    s.groupCount ? plural(s.groupCount, 'group') : 'No groups yet',
  ].filter(Boolean).join(' · ');
  return (
    <tr data-id={e.id} onClick={(ev) => {
      if (!(ev.target as HTMLElement).closest('a')) location.hash = 'e-' + e.id;
    }}>
      <td data-l="Grow"><a href={`#e-${e.id}`}>{e.name}</a><small>{sub}</small></td>
      <td data-l="Status">
        <span className={`status ${e.status === 'active' && !e.archivedAt ? 'active' : ''}`}>{STATUS[e.status] || e.status}</span>
        {e.archivedAt && <small>Archived</small>}
      </td>
      <td data-l="Day" className="num">{d.text}</td>
      <td data-l="Started" className="num">{s.seedsSown ?? '—'}</td>
      <td data-l="Sprouted / rooted" className="num">
        {pct != null ? (
          <><span className="gb"><i style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} /></span>{Math.round(pct)}%</>
        ) : '—'}
      </td>
      <td data-l="Leading group">
        {s.bestGroup ? <>{s.bestGroup} <span className="mut num">{Math.round(Number(s.bestGroupPct))}%</span></> : '—'}
      </td>
      <td data-l="Out of strat" className="num">{s.nextStratEnd ? fd(s.nextStratEnd) : '—'}</td>
      <td data-l="Last logged" className={`num${lg.stale ? ' stale' : ''}`}>{lg.text}</td>
    </tr>
  );
}
