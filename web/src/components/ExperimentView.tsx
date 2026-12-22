import { useState, type CSSProperties } from 'react';
import { deleteExp, delLog } from '../lib/actions';
import { errText } from '../lib/api';
import { canChange, curId, openDialog, put, S, setArchived, st, toast } from '../lib/store';
import {
  aboutText, col, descendantsOf, envText, grpsOf, gStats, isCut, logsOf, took, tookAll, parentName, PLANT_STATUS, plantsOf, replatesOf, STATUS,
  type GStats,
} from '../lib/selectors';
import type { Exp, ExpStatus, Grp, Log } from '../lib/types';
import { dd, fd, fdy, plural, stamp, today } from '../lib/util';
import { Curve } from './Curve';
import { GroupCard } from './GroupCard';
import { Adds, EdForm, Menu, Val } from './Inline';
import { Suggest } from './Suggest';
import { treeHref } from './TreeView';
import { Figs } from './ui';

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
            <GrowHead e={e} reps={reps} parent={parent} finding={finding(groups, ranked)} />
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
            {canChange(e_id()) && !groups.length && <button className="add" onClick={() => openDialog({ type: 'grp' })}>+ Add a plant group</button>}
          </div>
          {canChange(e_id()) && <Suggest />}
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

/** Saves part of a grow, on top of the grow as it is now. */
function saveExp(id: string, patch: Partial<Exp>) {
  const e = S.exp.get(id);
  if (!e) return;
  const doc: Exp = { ...e, ...patch, updatedAt: stamp() };
  if ('parent' in patch && patch.parent !== e.parent) doc.parentName = (doc.parent && S.exp.get(doc.parent)?.name) || '';
  put('exp', doc).catch((err) => toast(errText(err)));
}

type HKey = 'name' | 'dates' | 'hyp' | 'notes' | 'flask' | 'parent';

/** The grow's name, status, dates and story. Each detail edits in place; the rare actions sit in a menu. */
function GrowHead({ e, reps, parent, finding }: { e: Exp; reps: Exp[]; parent?: Exp; finding: string }) {
  const [open, setOpen] = useState<HKey | null>(null);
  const can = canChange(e.id);
  const done = () => setOpen(null);
  const edit = (k: HKey) => () => setOpen(k);
  const setStatus = (status: ExpStatus) => {
    const p: Partial<Exp> = { status };
    // finishing a grow dates its end, and starting one dates its start, if they aren't set yet
    if (status === 'done' && !e.end) p.end = today();
    if (status === 'active' && !e.start) p.start = today();
    saveExp(e.id, p);
  };
  const flask = () => {
    saveExp(e.id, { flasked: true, flaskedOn: today() });
    toast(`Marked “${e.name}” flasked`, () => saveExp(e.id, { flasked: false, flaskedOn: null }));
  };
  const dates = e.start ? `${e.start > today() ? 'Starts' : 'Started'} ${fdy(e.start)}` : can ? 'No start date' : '';
  const adds: [HKey, string][] = can ? ([[!e.hyp, 'hyp', 'Description'], [!e.notes, 'notes', 'Notes']] as [boolean, HKey, string][])
    .filter((x) => x[0]).map(([, k, l]) => [k, l]) : [];

  return (
    <>
      <p className="meta">
        {can ? (
          <select className={`pill pillsel ${e.status === 'active' ? 'active' : ''}`} aria-label="Status" value={e.status}
            onChange={(ev) => setStatus(ev.target.value as ExpStatus)}>
            <option value="planning">Planning</option><option value="active">Running</option><option value="done">Finished</option>
          </select>
        ) : <span className={`pill ${e.status === 'active' ? 'active' : ''}`}>{STATUS[e.status] || 'Planning'}</span>}
        {e.flasked && (
          <Val can={can} onEdit={edit('flask')} title="Change the flask date">
            <span className="pill flask">Flasked{e.flaskedOn ? ` ${fdy(e.flaskedOn)}` : ''}</span>
          </Val>
        )}
        {(dates || e.end) && (
          <Val can={can} onEdit={edit('dates')} title="Change the dates">
            {dates}{e.end && `${dates ? ' · ' : ''}Ends ${fdy(e.end)}`}
          </Val>
        )}
        <a className="treelink" href={treeHref('exp', e.id)}>Family tree</a>
      </p>
      {open === 'dates' && <DatesEd e={e} done={done} />}
      {open === 'flask' && <FlaskEd e={e} reps={reps} done={done} />}
      {open === 'name' ? <NameEd e={e} done={done} /> : (
        <h1><Val can={can} onEdit={edit('name')} title="Rename">{e.name || 'Untitled grow'}</Val></h1>
      )}
      {open === 'hyp' ? <TextEd e={e} k="hyp" label="Description" done={done} /> : e.hyp && (
        <p className="hyp"><Val can={can} onEdit={edit('hyp')}>{e.hyp}</Val></p>
      )}
      {open === 'notes' ? <TextEd e={e} k="notes" label="Notes" done={done} /> : e.notes && (
        <p className="hyp note"><Val can={can} onEdit={edit('notes')}>{e.notes}</Val></p>
      )}
      {open === 'parent' ? <ParentEd e={e} done={done} /> : (e.parent || reps.length > 0) && (
        <p className="lineage">
          {e.parent && <>Replate of {parent ? <a href={`#e-${parent.id}`}>{parent.name}</a> : parentName(e)}</>}
          {e.parent && can && <button type="button" className="link edl" onClick={edit('parent')}>Change</button>}
          {e.parent && reps.length > 0 && ' · '}
          {reps.length > 0 && <>Replates: {reps.map((r, i) => <span key={r.id}>{i > 0 && ', '}<a href={`#e-${r.id}`}>{r.name}</a></span>)}</>}
        </p>
      )}
      {open !== 'hyp' && open !== 'notes' && <Adds items={adds} onAdd={(k) => setOpen(k as HKey)} />}
      <p className="finding">{finding}</p>
      {e.archivedAt && (
        <div className="archived">
          <span>Archived {fdy(e.archivedAt.slice(0, 10))}. Everything is kept, read-only.</span>
          {st.canEdit && <button className="small" onClick={() => setArchived(e, false)}>Unarchive</button>}
        </div>
      )}
      {can && (
        <div className="acts">
          <button className="pri" onClick={() => openDialog({ type: 'log' })}>Log observation</button>
          {e.flasked && <button onClick={() => openDialog({ type: 'exp', parentId: e.id })}>Replate</button>}
          <Menu text="More" className="ghost" items={[
            { label: 'Rename', onClick: edit('name') },
            { label: 'Change dates', onClick: edit('dates') },
            !e.flasked && { label: 'Mark flasked', onClick: flask },
            !e.parent && { label: 'Link as a replate of…', onClick: edit('parent') },
            { label: 'Add task', onClick: () => openDialog({ type: 'task', experimentId: e.id }) },
            { label: 'Archive', onClick: () => setArchived(e, true) },
            { label: 'Delete grow', danger: true, onClick: () => deleteExp(e) },
          ]} />
        </div>
      )}
      {e.archivedAt && st.canEdit && e.flasked && (
        <div className="acts">
          <button onClick={() => openDialog({ type: 'exp', parentId: e.id })}>Replate</button>
        </div>
      )}
    </>
  );
}

interface HEd {
  e: Exp;
  done: () => void;
}

function NameEd({ e, done }: HEd) {
  const [v, setV] = useState(e.name);
  return (
    <EdForm onCancel={done} onSave={() => {
      if (!v.trim()) return 'Give the grow a name.';
      saveExp(e.id, { name: v.trim() });
      done();
    }}>
      <label>Name<input required maxLength={120} value={v} onChange={(ev) => setV(ev.target.value)} /></label>
    </EdForm>
  );
}

function TextEd({ e, k, label, done }: HEd & { k: 'hyp' | 'notes'; label: string }) {
  const [v, setV] = useState(e[k]);
  return (
    <EdForm onCancel={done} onSave={() => {
      saveExp(e.id, { [k]: v.trim() });
      done();
    }}>
      <label>{label}<textarea rows={k === 'hyp' ? 2 : 3} data-oneline={k === 'hyp' ? '' : undefined} value={v} onChange={(ev) => setV(ev.target.value)} /></label>
    </EdForm>
  );
}

function DatesEd({ e, done }: HEd) {
  const [start, setStart] = useState(e.start || '');
  const [end, setEnd] = useState(e.end || '');
  return (
    <EdForm onCancel={done} onSave={() => {
      if (start && end && end < start) return 'The end date is before the start.';
      saveExp(e.id, { start: start || null, end: end || null });
      done();
    }}>
      <div className="two">
        <label>Start date<input type="date" value={start} onChange={(ev) => setStart(ev.target.value)} /></label>
        <label>End date<input type="date" value={end} onChange={(ev) => setEnd(ev.target.value)} /></label>
      </div>
    </EdForm>
  );
}

function FlaskEd({ e, reps, done }: HEd & { reps: Exp[] }) {
  const [on, setOn] = useState(e.flaskedOn || '');
  return (
    <EdForm onCancel={done}
      onSave={() => {
        saveExp(e.id, { flaskedOn: on || null });
        done();
      }}
      extra={!reps.length && (
        <button type="button" className="small ghost danger" onClick={() => {
          saveExp(e.id, { flasked: false, flaskedOn: null });
          done();
        }}>Not flasked</button>
      )}>
      <label>Flasked on<input type="date" value={on} onChange={(ev) => setOn(ev.target.value)} /></label>
      {reps.length > 0 && <p className="hint">Has {plural(reps.length, 'replate')}, so it stays flasked.</p>}
    </EdForm>
  );
}

/** Which flasked grow this one is a replate of. Never itself or one of its own replates. */
function ParentEd({ e, done }: HEd) {
  const [v, setV] = useState(e.parent || '');
  const bad = descendantsOf(e.id).add(e.id);
  const opts = [...S.exp.values()].filter((x) => x.flasked && !bad.has(x.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <EdForm onCancel={done} onSave={() => {
      saveExp(e.id, { parent: v || null });
      done();
    }}>
      <label>Replate of
        <select value={v} onChange={(ev) => setV(ev.target.value)}>
          <option value="">Not a replate</option>
          {opts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          {e.parent && !opts.some((x) => x.id === e.parent) && <option value={e.parent}>{parentName(e)}</option>}
        </select>
      </label>
      {!opts.length && <p className="hint">No flasked grows to pick from yet.</p>}
    </EdForm>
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
