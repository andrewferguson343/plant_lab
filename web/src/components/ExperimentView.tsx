import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import { delLog } from '../lib/actions';
import { canChange, curId, openDialog, S, setArchived, st } from '../lib/store';
import {
  aboutText, col, envText, grpsOf, gStats, isCut, logsOf, took, tookAll, parentName, PLANT_STATUS, plantsOf, replatesOf, STATUS, strat, type GStats,
} from '../lib/selectors';
import type { Exp, Grp, Log } from '../lib/types';
import { dd, fd, fdy, r1, today } from '../lib/util';
import { Curve } from './Curve';
import { treeHref } from './TreeView';
import { Figs, ParLink } from './ui';

const P = (v: number) => Math.round(v) + '%';
/** The grow on screen. */
const e_id = () => curId();
const cvar = (c: string) => ({ '--c': c }) as CSSProperties;

export function ExperimentView({ id }: { id: string }) {
  const e = S.exp.get(id)!;
  const groups = grpsOf(id), logs = logsOf(id);
  const stats = new Map(groups.map((g) => [g.id, gStats(g, logs)]));
  const day = e.start && e.start <= today() ? dd(e.start, e.status === 'done' && e.end ? e.end : today()) + 1 : null;
  const reps = replatesOf(e.id);
  const parent = e.parent ? S.exp.get(e.parent) : undefined;

  const ranked = groups.map((g) => ({ g, s: stats.get(g.id)! })).filter((x) => x.s.pct != null).sort((a, b) => b.s.pct! - a.s.pct!);
  let sown = 0, germ = 0, alive = 0, anyA = false;
  for (const g of groups) {
    const s = stats.get(g.id)!;
    if (g.sown) {
      sown += g.sown;
      germ += s.germ || 0;
    }
    if (s.alive != null) {
      alive += s.alive;
      anyA = true;
    }
  }
  const envLog = [...logs].reverse().find((l) => l.env && Object.keys(l.env).length);

  return (
    <div>
      <section className="band dark hero">
        <div className="wrap">
          <div>
            <p className="meta">
              <span className={`pill ${e.status === 'active' ? 'active' : ''}`}>{STATUS[e.status] || 'Planning'}</span>
              {e.flasked && <span className="pill flask">Flasked{e.flaskedOn ? ` ${fdy(e.flaskedOn)}` : ''}</span>}
              {e.start && <span>{e.start > today() ? 'Starts' : 'Started'} {fdy(e.start)}</span>}
              {e.end && <span>Ends {fdy(e.end)}</span>}
              <a className="treelink" href={treeHref('exp', e.id)}>Family tree</a>
            </p>
            <h1>{e.name || 'Untitled grow'}</h1>
            {e.hyp && <p className="hyp">{e.hyp}</p>}
            {(e.parent || reps.length > 0) && (
              <p className="lineage">
                {e.parent && <>Replate of {parent ? <a href={`#e-${parent.id}`}>{parent.name}</a> : parentName(e)}</>}
                {e.parent && reps.length > 0 && ' · '}
                {reps.length > 0 && <>Replates: {reps.map((r, i) => <span key={r.id}>{i > 0 && ', '}<a href={`#e-${r.id}`}>{r.name}</a></span>)}</>}
              </p>
            )}
            <p className="finding">{finding(groups, ranked)}</p>
            {e.archivedAt && (
              <div className="archived">
                <span>Archived {fdy(e.archivedAt.slice(0, 10))}. Everything is kept, read-only.</span>
                {st.canEdit && <button className="small" onClick={() => setArchived(e, false)}>Unarchive</button>}
              </div>
            )}
            {canChange(e.id) && (
              <div className="acts">
                <button className="pri" onClick={() => openDialog({ type: 'log' })}>Log observation</button>
                <button onClick={() => openDialog({ type: 'grp' })}>Add group</button>
                {e.flasked && <button onClick={() => openDialog({ type: 'exp', parentId: e.id })}>Replate</button>}
                <button className="ghost" onClick={() => openDialog({ type: 'exp', id: e.id })}>Edit grow</button>
                <button className="ghost" onClick={() => openDialog({ type: 'task', experimentId: e.id })}>Add task</button>
                <button className="ghost" onClick={() => setArchived(e, true)}>Archive</button>
              </div>
            )}
            {e.archivedAt && st.canEdit && e.flasked && (
              <div className="acts">
                <button onClick={() => openDialog({ type: 'exp', parentId: e.id })}>Replate</button>
              </div>
            )}
            <Figs items={[
              [sown || '—', tookAll(groups, 'seeds sown', 'cuttings taken').replace(' or ', ' and ')],
              [sown && ranked.length ? P((germ / sown) * 100) : '—', `${tookAll(groups)}${germ ? ` (${germ})` : ''}`],
              [anyA ? alive : '—', 'alive now'],
              [day ?? '—', e.status === 'done' ? 'days run' : 'day of grow'],
            ]} />
            <p className="env">{envLog ? `Latest conditions, ${fd(envLog.date)}: ${envText(envLog.env)}` : ''}</p>
          </div>
          <figure className="chart">
            <Curve label={`Cumulative % ${tookAll(groups)} by group`}
              data={groups.map((g) => ({ name: g.name, color: col(g), pts: stats.get(g.id)!.curve }))} />
            <figcaption>
              {groups.some(isCut)
                ? `Cumulative % ${tookAll(groups)}, of ${tookAll(groups, 'seeds sown', 'cuttings taken')}, by days since ${tookAll(groups, 'sowing', 'taking them')}`
                : 'Cumulative germination as % of seeds sown, by days since sowing'}
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="band">
        <div className="wrap">
          <div className="head">
            <h2>Plant groups</h2>
            {canChange(e_id()) && <button onClick={() => openDialog({ type: 'grp' })}>Add group</button>}
          </div>
          <div className="groups">
            {groups.map((g) => <GroupCard key={g.id} g={g} s={stats.get(g.id)!} />)}
            {canChange(e_id()) && <button className="add" onClick={() => openDialog({ type: 'grp' })}>+ Add a plant group</button>}
          </div>
        </div>
      </section>

      <section className="band lower">
        <div className="wrap">
          <Timeline e={e} groups={groups} logs={logs} />
          <div>
            <div className="head">
              <h2>Plants</h2>
              {canChange(e_id()) && <button onClick={() => openDialog({ type: 'plant', kind: 'plant' })}>Add plant</button>}
            </div>
            <ExpPlants id={id} />
          </div>
        </div>
      </section>
    </div>
  );
}

function finding(groups: Grp[], ranked: { g: Grp; s: GStats }[]) {
  if (!groups.length) return canChange(e_id()) ? 'Add a plant group to get started.' : 'No plant groups yet.';
  if (!ranked.length) return groups.some(isCut) ? 'Nothing counted yet.' : 'No germination counted yet.';
  if (ranked.length === 1) {
    const x = ranked[0];
    return `${x.g.name}: ${P(x.s.pct!)} ${took(x.g)}${x.s.day != null && x.s.day >= 0 ? ` by day ${x.s.day}` : ''}.`;
  }
  const [a, b] = ranked, ctrl = ranked.find((x) => x.g.control);
  if (ctrl && ctrl !== a) return `${a.g.name} leads at ${P(a.s.pct!)}, ${Math.round(a.s.pct! - ctrl.s.pct!)} points over the control.`;
  if (ctrl) return `The control leads at ${P(a.s.pct!)}. Best group so far: ${b.g.name} at ${P(b.s.pct!)}.`;
  return a.s.pct === b.s.pct
    ? `${a.g.name} and ${b.g.name} are tied at ${P(a.s.pct!)}.`
    : `${a.g.name} leads at ${P(a.s.pct!)}, ahead of ${b.g.name} at ${P(b.s.pct!)}.`;
}

function GroupCard({ g, s }: { g: Grp; s: GStats }) {
  const sx = strat(g.strat);
  const rows: [string, ReactNode][] = [
    ['Alive', s.alive != null ? `${s.alive}${s.surv != null ? ` (${Math.round(s.surv)}% of ${isCut(g) ? 'rooted' : 'sprouted'})` : ''}` : '—'],
    [isCut(g) ? 'First rooted' : 'First sprout', s.first != null ? `Day ${s.first}` : '—'],
    ['T50', s.t50 != null ? `Day ${r1(s.t50)}` : '—'],
  ];
  if (isCut(g)) rows.push(['Mother', <ParLink p={g.mother} />]);
  if (g.p1 || g.p2) rows.push(['Parents', <><ParLink p={g.p1} /> × <ParLink p={g.p2} /></>]);
  if (g.lot && !st.canEdit) rows.push(['Seed lot', g.lotLabel || 'Seed lot']);
  else if (g.lot) {
    rows.push(['Seed lot', (
      <button className="link" style={{ padding: 0, minHeight: 0, fontWeight: 600, color: 'inherit' }}
        onClick={() => openDialog({ type: 'lot', id: g.lot })}>
        {g.lotLabel || 'Seed lot'}
      </button>
    )]);
  }
  if (g.medium) rows.push(['Medium', g.medium]);
  if (!isCut(g)) rows.push(['Stratification', <>{sx.text}{sx.state && <span className="st">{sx.state}</span>}</>]);
  if (g.pre) rows.push([isCut(g) ? 'Rooting treatment' : 'Pretreatment', g.pre]);
  rows.push([isCut(g) ? 'Taken' : 'Sown', g.sow ? (
    <>{fdy(g.sow)}{s.day != null && <span className="st">{s.day < 0 ? `In ${-s.day} d` : `Day ${s.day}`}</span>}</>
  ) : 'Not set']);
  if (g.loc) rows.push(['Location', g.loc]);
  if (g.stock) rows.push(['Inventory', <a href="#inventory">{g.stock.count} moved in {fdy(g.stock.movedOn)}</a>]);

  return (
    <article className="grp" style={cvar(col(g))}>
      <header>
        <span className="dot" />
        <h3>{g.name}</h3>
        {g.control && <span className="tag">Control</span>}
        {isCut(g) && <span className="tag">Cuttings</span>}
        {(g.p1 || g.p2) && <span className="tag">Hybrid</span>}
      </header>
      {(g.species || g.sci || g.variety) && (
        <p className="sp">{[g.species, g.variety].filter(Boolean).join(' · ')}{g.sci && <>{g.species || g.variety ? ' · ' : ''}<i>{g.sci}</i></>}</p>
      )}
      <div className="big">
        <b>{s.pct != null ? Math.round(s.pct) + '%' : '—'}</b>
        <span>{took(g)}<br />{s.germ ?? 0} of {g.sown || '?'} {isCut(g) ? 'cuttings' : 'seeds'}</span>
      </div>
      <div className="bar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, s.pct || 0)}%` }} />
        <i className="al" style={{ width: `${g.sown && s.alive != null ? Math.min(100, (s.alive / g.sown) * 100) : 0}%` }} />
      </div>
      <dl>
        {rows.map(([k, v]) => (
          <Fragment key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </Fragment>
        ))}
      </dl>
      {g.notes && <p className="note mut" style={{ fontSize: 15 }}>{g.notes}</p>}
      {canChange(e_id()) && (
        <div className="row">
          <button className="small pri" onClick={() => openDialog({ type: 'log', about: 'g:' + g.id })}>Log count</button>
          <button className="small ghost" onClick={() => openDialog({ type: 'grp', id: g.id })}>Edit</button>
        </div>
      )}
      <div className="row">
        {st.canEdit && (
          <button className="small ghost" onClick={() => openDialog({ type: 'tostock', groupId: g.id })}>
            {g.stock ? 'Change inventory move' : 'Move to inventory'}
          </button>
        )}
        <a className="small-link" href={treeHref('grp', g.id)}>Family tree</a>
      </div>
    </article>
  );
}

function Timeline({ e, groups, logs }: { e: Exp; groups: Grp[]; logs: Log[] }) {
  const [fgRaw, setFg] = useState('');
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);
  // a filter on a group that was since deleted falls back to all entries
  const fg = !fgRaw || fgRaw === '_notes' || groups.some((g) => g.id === fgRaw) ? fgRaw : '';
  const ql = q.trim().toLowerCase();
  let rows = [...logs].reverse();
  if (fg === '_notes') rows = rows.filter((l) => l.note || l.photos.length);
  else if (fg) rows = rows.filter((l) => l.grp === fg || l.counts?.[fg] || (l.plant && S.plant.get(l.plant)?.grp === fg));
  if (ql) rows = rows.filter((l) => String(l.note || '').toLowerCase().includes(ql) || aboutText(l).toLowerCase().includes(ql));
  const total = rows.length;
  if (!showAll) rows = rows.slice(0, 40);

  return (
    <div>
      <div className="head">
        <h2>Lab log</h2>
        {canChange(e_id()) && <button className="pri" onClick={() => openDialog({ type: 'log' })}>Log observation</button>}
      </div>
      <div className="filters">
        <select aria-label="Filter log by group" value={fg} onChange={(ev) => { setFg(ev.target.value); setShowAll(false); }}>
          <option value="">All entries</option>
          {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
          <option value="_notes">Notes and photos only</option>
        </select>
        <input type="search" placeholder="Search notes" aria-label="Search notes" value={q}
          onChange={(ev) => { setQ(ev.target.value); setShowAll(false); }} />
      </div>
      <ol className="tl">
        {!total ? (
          <li className="emptyl" style={{ display: 'block' }}>
            {fg || q ? 'No entries match.' : 'Nothing logged yet. Each entry can hold counts for every group, the conditions, a note and photos.'}
          </li>
        ) : rows.map((l) => <Entry key={l.id} l={l} e={e} />)}
      </ol>
      {!showAll && total > 40 && (
        <p style={{ marginTop: 12 }}>
          <button onClick={() => setShowAll(true)}>Show all {total} entries</button>
        </p>
      )}
    </div>
  );
}

function Entry({ l, e }: { l: Log; e: Exp }) {
  const env = l.env ? envText(l.env) : '';
  const dayN = e.start ? dd(e.start, l.date) + 1 : null;
  const chips = Object.entries(l.counts || {}).flatMap(([gid, c]) => {
    const g = S.grp.get(gid);
    if (!g) return [];
    const parts: string[] = [];
    if (c.g != null) parts.push(`${c.g} ${isCut(g) ? 'rooted' : 'sprouted'}${g.sown ? ` (${Math.round((c.g / g.sown) * 100)}%)` : ''}`);
    if (c.a != null) parts.push(`${c.a} alive`);
    return [<span key={gid} className="chip" style={cvar(col(g))}><i />{g.name}: {parts.join(', ')}</span>];
  });
  return (
    <li>
      <div className="when">
        <b>{fd(l.date)}</b>
        {dayN != null && dayN > 0 && <span>Day {dayN}</span>}
      </div>
      <div className="lb">
        <p className="about">{aboutText(l)}</p>
        {chips.length > 0 && <div className="chips">{chips}</div>}
        {env && <p className="envl">{env}</p>}
        {l.note && <p className="note">{l.note}</p>}
        {l.photos.length > 0 && (
          <div className="ph">
            {l.photos.map((pid) => (
              <button key={pid} type="button" aria-label="Open photo" onClick={() => openDialog({ type: 'photo', id: pid })}>
                <img loading="lazy" src={`/api/photos/${encodeURIComponent(pid)}`} alt="" />
              </button>
            ))}
          </div>
        )}
        {canChange(e_id()) && (
          <div className="la">
            <button className="link" onClick={() => openDialog({ type: 'log', id: l.id })}>Edit</button>
            <button className="link danger" onClick={() => delLog(l.id)}>Delete</button>
          </div>
        )}
      </div>
    </li>
  );
}

function ExpPlants({ id }: { id: string }) {
  const ps = plantsOf(id);
  if (!ps.length) return <p className="emptyl">No individual plants yet.{canChange(e_id()) && ' Add one when a seedling earns its own tag.'}</p>;
  return (
    <div className="scroll">
      <table className="stack">
        <thead>
          <tr><th>Tag</th><th>Group</th><th>Status</th><th>Since</th><th>Location</th><th>Notes</th><th /></tr>
        </thead>
        <tbody>
          {ps.map((p) => {
            const g = p.grp ? S.grp.get(p.grp) : undefined;
            return (
              <tr key={p.id}>
                <td data-l="Tag"><b>{p.tag}</b></td>
                <td data-l="Group">{g && <span className="chip" style={cvar(col(g))}><i />{g.name}</span>}</td>
                <td data-l="Status">{PLANT_STATUS[p.status] || p.status}</td>
                <td data-l="Since">{fd(p.since)}</td>
                <td data-l="Location">{p.loc}</td>
                <td data-l="Notes">{p.notes}</td>
                <td data-l="">
                  {canChange(e_id()) && <button className="small ghost" onClick={() => openDialog({ type: 'plant', id: p.id, kind: 'plant' })}>Edit</button>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
