import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { deleteGrp, parIn } from '../lib/actions';
import { errText } from '../lib/api';
import { canChange, convertShown, fromC, loadInv, loadLots, loadPicks, openDialog, picks, put, S, setUnit, st, toast, toC, unit } from '../lib/store';
import { col, fmtQty, isCut, logsOf, lotName, METHOD, parLabel, pickLabel, strat, took, type GStats } from '../lib/selectors';
import type { Grp, Log } from '../lib/types';
import { fdy, iv, num, r1, stamp, today, uid } from '../lib/util';
import { Adds, EdForm, Menu, Val } from './Inline';
import { treeHref } from './TreeView';
import { LotOptions, MotherPicks, ParLink, PlantPicks, Stepper } from './ui';

/** Saves part of a group, on top of the group as it is now. */
function saveGrp(id: string, patch: Partial<Grp>, reload?: { lots?: boolean; inv?: boolean }) {
  const g = S.grp.get(id);
  if (!g) return;
  put('grp', { ...g, ...patch, updatedAt: stamp() })
    .then(() => {
      if (reload?.lots && st.loaded.lot) loadLots(); // the seed it took
      if (reload?.inv && st.loaded.inv) loadInv(); // the mother's list of cuttings
    })
    .catch((err) => toast(errText(err)));
}

interface Ed {
  g: Grp;
  done: () => void;
}

type Key = 'count' | 'head' | 'sown' | 'strat' | 'medium' | 'pre' | 'par' | 'loc' | 'notes' | 'plant';

export function GroupCard({ g, s }: { g: Grp; s: GStats }) {
  const [open, setOpen] = useState<Key | null>(null);
  const can = canChange(g.exp);
  const cut = isCut(g);
  const done = () => setOpen(null);
  const edit = (k: Key) => () => setOpen(k);
  const hasStrat = !cut && !!g.strat.method && g.strat.method !== 'none';
  const sx = strat(g.strat);

  const editor = (k: Key): ReactNode => {
    switch (k) {
      case 'count': return <CountEd g={g} done={done} />;
      case 'head': return <HeadEd g={g} done={done} />;
      case 'sown': return cut ? <TakenEd g={g} done={done} /> : <SownEd g={g} done={done} />;
      case 'strat': return <StratEd g={g} done={done} />;
      case 'medium': return <TextEd g={g} done={done} k="medium" label="Planting medium" list="sug-media" />;
      case 'pre': return <TextEd g={g} done={done} k="pre" label={cut ? 'Rooting treatment' : 'Pretreatment'} list="sug-pre" />;
      case 'loc': return <TextEd g={g} done={done} k="loc" label="Location and conditions" list="sug-loc" />;
      case 'notes': return <NotesEd g={g} done={done} />;
      case 'par': return <ParentsEd g={g} done={done} />;
      case 'plant': return <PlantEd g={g} done={done} />;
    }
  };

  /** [editor key or null, label, value, value holds links (so it gets an Edit button rather than being one)] */
  const rows: [Key | null, string, ReactNode, boolean?][] = [];
  rows.push(['sown', cut ? 'Taken' : 'Sown', (
    <>
      {g.sow ? fdy(g.sow) : 'No date'}{g.sown != null && ` · ${g.sown} ${cut ? 'cuttings' : 'seeds'}`}
      {s.day != null && <span className="st">{s.day < 0 ? `In ${-s.day} d` : `Day ${s.day}`}</span>}
    </>
  )]);
  if (cut) rows.push([null, 'Mother', <ParLink p={g.mother} />]);
  else if (g.lot) {
    rows.push([null, 'Seed lot', st.canEdit ? (
      <button className="link" style={{ padding: 0, minHeight: 0, fontWeight: 600, color: 'inherit' }}
        onClick={() => openDialog({ type: 'lot', id: g.lot })}>
        {g.lotLabel || 'Seed lot'}
      </button>
    ) : g.lotLabel || 'Seed lot']);
  }
  if (s.alive != null) rows.push([null, 'Alive', `${s.alive}${s.surv != null ? ` (${Math.round(s.surv)}% of ${cut ? 'rooted' : 'sprouted'})` : ''}`]);
  if (s.first != null) rows.push([null, cut ? 'First rooted' : 'First sprout', `Day ${s.first}`]);
  if (s.t50 != null) rows.push([null, 'T50', `Day ${r1(s.t50)}`]);
  if (g.p1 || g.p2) rows.push(['par', 'Parents', <><ParLink p={g.p1} /> × <ParLink p={g.p2} /></>, true]);
  if (hasStrat) rows.push(['strat', 'Stratification', <>{sx.text}{sx.state && <span className="st">{sx.state}</span>}</>]);
  if (g.pre) rows.push(['pre', cut ? 'Rooting treatment' : 'Pretreatment', g.pre]);
  if (g.medium) rows.push(['medium', 'Medium', g.medium]);
  if (g.loc) rows.push(['loc', 'Location', g.loc]);
  if (g.stock) rows.push([null, 'Inventory', <a href="#inventory">{g.stock.count} moved in {fdy(g.stock.movedOn)}</a>]);

  const adds: [Key, string][] = can ? ([
    [!hasStrat && !cut, 'strat', 'Stratification'],
    [!g.pre, 'pre', cut ? 'Rooting treatment' : 'Pretreatment'],
    [!g.medium, 'medium', 'Medium'],
    [!cut && !g.p1 && !g.p2, 'par', 'Parents'],
    [cut && !g.species && !g.variety, 'plant', 'Plant name'],
    [!g.loc, 'loc', 'Location'],
    [!g.notes, 'notes', 'Notes'],
  ] as [boolean, Key, string][]).filter((x) => x[0]).map(([, k, l]) => [k, l]) : [];
  const openAdd = open != null && adds.some(([k]) => k === open);
  const spText = [g.species, g.variety].filter(Boolean).join(' · ');

  return (
    <article className="grp" style={{ '--c': col(g) } as CSSProperties}>
      {open === 'head' ? editor('head') : (
        <header>
          <span className="dot" />
          <h3><Val can={can} onEdit={edit('head')} title="Rename, colour, control">{g.name}</Val></h3>
          {g.control && <span className="tag">Control</span>}
          {cut && <span className="tag">Cuttings</span>}
          {(g.p1 || g.p2) && <span className="tag">Hybrid</span>}
        </header>
      )}
      {open === 'plant' && !openAdd ? editor('plant') : (spText || g.sci) && (
        <p className="sp">
          <Val can={can && cut} onEdit={edit('plant')}>
            {spText}{g.sci && <>{spText ? ' · ' : ''}<i>{g.sci}</i></>}
          </Val>
        </p>
      )}
      <div className="big">
        <b>{s.pct != null ? Math.round(s.pct) + '%' : '—'}</b>
        <span>{took(g)}<br />{s.germ ?? 0} of {g.sown || '?'} {cut ? 'cuttings' : 'seeds'}</span>
      </div>
      <div className="bar" aria-hidden="true">
        <i style={{ width: `${Math.min(100, s.pct || 0)}%` }} />
        <i className="al" style={{ width: `${g.sown && s.alive != null ? Math.min(100, (s.alive / g.sown) * 100) : 0}%` }} />
      </div>
      {open === 'count' && editor('count')}
      <dl>
        {rows.map(([k, label, v, linky]) => k && open === k ? (
          <dd key={label} className="edrow">{editor(k)}</dd>
        ) : (
          <div key={label} className="dlr">
            <dt>{label}</dt>
            <dd>
              {k && linky ? (
                <>{v}{can && <button type="button" className="link edl" onClick={edit(k)}>Edit</button>}</>
              ) : k ? <Val can={can} onEdit={edit(k)}>{v}</Val> : v}
            </dd>
          </div>
        ))}
      </dl>
      {g.notes && (open === 'notes' ? editor('notes') : (
        <p className="note mut" style={{ fontSize: 15 }}><Val can={can} onEdit={edit('notes')}>{g.notes}</Val></p>
      ))}
      {openAdd ? editor(open!) : <Adds items={adds} onAdd={(k) => setOpen(k as Key)} />}
      <div className="row grpacts">
        {can && open !== 'count' && <button className="small pri" onClick={edit('count')}>Log count</button>}
        <Menu items={[
          can && { label: 'Log with notes or photos', onClick: () => openDialog({ type: 'log', about: 'g:' + g.id }) },
          can && { label: 'Rename, colour, control', onClick: edit('head') },
          st.canEdit && { label: g.stock ? 'Change inventory move' : 'Move to inventory', onClick: () => openDialog({ type: 'tostock', groupId: g.id }) },
          { label: 'Family tree', href: treeHref('grp', g.id) },
          can && { label: 'Delete group', danger: true, onClick: () => deleteGrp(g) },
        ]} />
      </div>
    </article>
  );
}

/** The group's running totals as of the latest entry: what a new count starts from. */
function lastTotals(g: Grp) {
  let sprouted: number | null = null, alive: number | null = null;
  for (const l of logsOf(g.exp)) {
    const c = l.counts?.[g.id];
    if (c?.g != null) sprouted = c.g;
    if (c?.a != null) alive = c.a;
  }
  return { sprouted, alive };
}

/**
 * A count without the full log form: totals to date for this group, starting from the last ones. More sprouted
 * moves alive up with it until alive is changed by hand. A second count on the same day updates that day's entry
 * for this group instead of adding another.
 */
function CountEd({ g, done }: Ed) {
  const cut = isCut(g);
  const last = lastTotals(g);
  const [date, setDate] = useState(today());
  const [sprouted, setSprouted] = useState(iv(last.sprouted ?? 0));
  const [alive, setAlive] = useState(iv(last.alive ?? last.sprouted ?? 0));
  const [aliveSet, setAliveSet] = useState(false);
  const changeSprouted = (v: string) => {
    setSprouted(v);
    const n = num(v), was = num(sprouted), a = num(alive);
    if (!aliveSet && n != null && was != null && a != null) setAlive(String(Math.max(0, a + n - was)));
  };
  const save = () => {
    const sg = num(sprouted), sa = num(alive);
    if (sg == null && sa == null) return 'Enter a count.';
    if ((sg ?? 0) < 0 || (sa ?? 0) < 0) return 'Counts cannot be negative.';
    if (g.sown != null && sg != null && sg > g.sown) return `That's more than the ${g.sown} ${cut ? 'taken' : 'sown'}.`;
    const c = { ...(sg != null && { g: sg }), ...(sa != null && { a: sa }) };
    const now = stamp();
    const same = logsOf(g.exp).find((l) => l.date === date && l.grp === g.id && !l.plant);
    const doc: Log = same
      ? { ...same, counts: { ...same.counts, [g.id]: c }, updatedAt: now }
      : { id: uid(), exp: g.exp, date, grp: g.id, plant: null, counts: { [g.id]: c }, env: {}, note: '', photos: [], createdAt: now, updatedAt: now };
    put('log', doc).catch((err) => toast(errText(err)));
    done();
  };
  return (
    <EdForm title={cut ? 'Rooted so far' : 'Sprouted so far'} onCancel={done} onSave={save}
      extra={<input type="date" aria-label="Date" className="cdate" value={date} onChange={(ev) => setDate(ev.target.value)} />}>
      <div className="two">
        <Stepper label={cut ? 'Rooted' : 'Sprouted'} value={sprouted} placeholder="" onChange={changeSprouted} />
        <Stepper label="Alive" value={alive} placeholder="" onChange={(v) => { setAlive(v); setAliveSet(true); }} />
      </div>
      <p className="hint">
        Totals to date{g.sown ? `, of ${g.sown} ${cut ? 'cuttings' : 'seeds'}` : ''}.
        {last.sprouted != null ? ` Last count: ${last.sprouted} ${cut ? 'rooted' : 'sprouted'}${last.alive != null ? `, ${last.alive} alive` : ''}.` : ''}
      </p>
    </EdForm>
  );
}

const SWATCHES = [0, 1, 2, 3, 4, 5];

function HeadEd({ g, done }: Ed) {
  const [name, setName] = useState(g.name);
  const [color, setColor] = useState(g.color);
  const [control, setControl] = useState(g.control);
  return (
    <EdForm onCancel={done} onSave={() => {
      if (!name.trim()) return 'Give the group a name.';
      saveGrp(g.id, { name: name.trim(), color, control });
      done();
    }}>
      <label>Group name<input required maxLength={80} value={name} onChange={(ev) => setName(ev.target.value)} /></label>
      <div className="fl">
        <span>Colour</span>
        <span className="sw">
          {SWATCHES.map((c) => (
            <label key={c} style={{ '--c': `var(--s${c})` } as CSSProperties}>
              <input type="radio" name={`c-${g.id}`} checked={color === c} onChange={() => setColor(c)} aria-label={`Colour ${c + 1}`} />
              <span />
            </label>
          ))}
        </span>
      </div>
      <label className="chk"><input type="checkbox" checked={control} onChange={(ev) => setControl(ev.target.checked)} /> This is the control group</label>
    </EdForm>
  );
}

/** What a seed group was sown from, how many and when. */
function SownEd({ g, done }: Ed) {
  const [lot, setLot] = useState(g.lot || '');
  const [sown, setSown] = useState(iv(g.sown));
  const [sow, setSow] = useState(g.sow || '');
  useEffect(() => {
    loadLots();
  }, []);
  const l = S.lot.get(lot);
  const avail = l && l.unit === 'seeds' ? l.onHand + (g.lot === l.id ? g.sown || 0 : 0) : null;
  const left = avail == null ? null : avail - (num(sown) || 0);
  return (
    <EdForm title="Sowing" onCancel={done} onSave={() => {
      if (!l) return 'Pick the seed lot this group is sown from.';
      if (left != null && left < 0) return "That's more seeds than the lot has.";
      const p: Partial<Grp> = { lot: l.id, lotLabel: lotName(l), species: l.species, sci: l.sci, variety: l.variety, sown: num(sown), sow: sow || null };
      if (l.id !== g.lot) {
        // a new lot brings its cross and its stratification, where the group has none of its own
        if (!g.p1 && l.p1) p.p1 = l.p1;
        if (!g.p2 && l.p2) p.p2 = l.p2;
        if ((!g.strat.method || g.strat.method === 'none') && l.strat.method !== 'none') {
          p.strat = { method: l.strat.method, start: g.strat.start ?? null, days: l.strat.days, temp: l.strat.temp };
        }
      }
      saveGrp(g.id, p, { lots: true });
      done();
    }}>
      <label>Seed lot
        <select required value={lot} onChange={(ev) => setLot(ev.target.value)}>
          <LotOptions required current={lot || null} label={g.lotLabel} />
        </select>
      </label>
      <div className="two">
        <label>Seeds sown<input type="number" min={0} inputMode="numeric" value={sown} onChange={(ev) => setSown(ev.target.value)} /></label>
        <label>Sown on<input type="date" value={sow} onChange={(ev) => setSow(ev.target.value)} /></label>
      </div>
      {l && l.unit !== 'seeds' && <p className="hint">This lot is counted in {l.unit}, so update its stock under Seeds after sowing.</p>}
      {left != null && (
        <p className={`hint${left < 0 ? ' stale' : ''}`}>
          {left >= 0 ? `${fmtQty(left, 'seeds')} left in this lot after sowing.` : `That's ${-left} more than this lot has (${fmtQty(avail!, 'seeds')}).`}
        </p>
      )}
    </EdForm>
  );
}

/** Which mother plant a cuttings group came from, how many and when. */
function TakenEd({ g, done }: Ed) {
  const [mother, setMother] = useState(parLabel(g.mother));
  const [sown, setSown] = useState(iv(g.sown));
  const [sow, setSow] = useState(g.sow || '');
  useEffect(() => {
    loadPicks(pickLabel);
  }, []);
  return (
    <EdForm title="Cuttings" onCancel={done} onSave={() => {
      const m = parIn(mother, g.mother);
      if (!m) return 'Pick or type the mother plant.';
      const p: Partial<Grp> = { mother: m, sown: num(sown), sow: sow || null };
      // picking a tracked mother fills in the plant, if the group doesn't name one yet
      const tracked = picks.get(mother.trim());
      if (tracked && !g.species && !g.variety) {
        p.species = tracked.species || tracked.grpSpecies;
        p.variety = tracked.variety || (tracked.species ? '' : tracked.grpVariety);
      }
      saveGrp(g.id, p, { inv: true });
      done();
    }}>
      <label>Mother plant<input required list="motherPicks" autoComplete="off" value={mother} onChange={(ev) => setMother(ev.target.value)} /></label>
      <MotherPicks />
      <div className="two">
        <label>Cuttings taken<input type="number" min={0} inputMode="numeric" value={sown} onChange={(ev) => setSown(ev.target.value)} /></label>
        <label>Taken on<input type="date" value={sow} onChange={(ev) => setSow(ev.target.value)} /></label>
      </div>
    </EdForm>
  );
}

function StratEd({ g, done }: Ed) {
  const s = g.strat;
  const had = !!s.method && s.method !== 'none';
  const [method, setMethod] = useState(had ? s.method : 'cold-moist');
  const [start, setStart] = useState(s.start || '');
  const [days, setDays] = useState(iv(s.days));
  const [temp, setTemp] = useState(iv(fromC(s.temp)));
  const changeUnit = (u: 'F' | 'C') => {
    const v = num(temp);
    if (v != null) setTemp(String(convertShown(v, unit, u)));
    setUnit(u);
  };
  return (
    <EdForm title="Stratification" onCancel={done}
      onSave={() => {
        saveGrp(g.id, { strat: { method, start: start || null, days: num(days), temp: toC(num(temp)) } });
        done();
      }}
      extra={had && (
        <button type="button" className="small ghost danger" onClick={() => {
          saveGrp(g.id, { strat: { method: 'none', start: null, days: null, temp: null } });
          done();
        }}>Remove</button>
      )}>
      <div className="two">
        <label>Method
          <select value={method} onChange={(ev) => setMethod(ev.target.value)}>
            {Object.entries(METHOD).filter(([k]) => k !== 'none').map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label>Started<input type="date" value={start} onChange={(ev) => setStart(ev.target.value)} /></label>
      </div>
      <div className="two">
        <label>Length (days)<input type="number" min={0} inputMode="numeric" value={days} onChange={(ev) => setDays(ev.target.value)} /></label>
        <label>Temperature
          <span className="unitin">
            <input type="number" step="0.1" inputMode="decimal" value={temp} onChange={(ev) => setTemp(ev.target.value)} />
            <select aria-label="Temperature unit" value={unit} onChange={(ev) => changeUnit(ev.target.value as 'F' | 'C')}>
              <option value="F">°F</option><option value="C">°C</option>
            </select>
          </span>
        </label>
      </div>
    </EdForm>
  );
}

function TextEd({ g, done, k, label, list }: Ed & { k: 'medium' | 'pre' | 'loc'; label: string; list?: string }) {
  const [v, setV] = useState(g[k]);
  return (
    <EdForm onCancel={done} onSave={() => {
      saveGrp(g.id, { [k]: v.trim() });
      done();
    }}>
      <label>{label}<input list={list} autoComplete="off" value={v} onChange={(ev) => setV(ev.target.value)} /></label>
    </EdForm>
  );
}

function NotesEd({ g, done }: Ed) {
  const [v, setV] = useState(g.notes);
  return (
    <EdForm onCancel={done} onSave={() => {
      saveGrp(g.id, { notes: v.trim() });
      done();
    }}>
      <label>Notes<textarea rows={3} value={v} onChange={(ev) => setV(ev.target.value)} /></label>
    </EdForm>
  );
}

function ParentsEd({ g, done }: Ed) {
  const [p1, setP1] = useState(parLabel(g.p1));
  const [p2, setP2] = useState(parLabel(g.p2));
  useEffect(() => {
    loadPicks(pickLabel);
  }, []);
  return (
    <EdForm title="Parents" onCancel={done} onSave={() => {
      saveGrp(g.id, { p1: parIn(p1, g.p1), p2: parIn(p2, g.p2) });
      done();
    }}>
      <div className="two">
        <label>Parent 1 (seed)<input list="plantPicks" autoComplete="off" value={p1} onChange={(ev) => setP1(ev.target.value)} /></label>
        <label>Parent 2 (pollen)<input list="plantPicks" autoComplete="off" value={p2} onChange={(ev) => setP2(ev.target.value)} /></label>
      </div>
      <PlantPicks />
      <p className="hint">Pick a tracked plant to link the lineage, or type a name such as Cherokee Purple.</p>
    </EdForm>
  );
}

/** The plant a cuttings group is (a seed group takes its names from its seed lot). */
function PlantEd({ g, done }: Ed) {
  const [species, setSpecies] = useState(g.species);
  const [variety, setVariety] = useState(g.variety);
  return (
    <EdForm onCancel={done} onSave={() => {
      saveGrp(g.id, { species: species.trim(), variety: variety.trim() });
      done();
    }}>
      <div className="two">
        <label>Common name<input list="sug-species" autoComplete="off" value={species} onChange={(ev) => setSpecies(ev.target.value)} /></label>
        <label>Variety<input list="sug-variety" autoComplete="off" value={variety} onChange={(ev) => setVariety(ev.target.value)} /></label>
      </div>
    </EdForm>
  );
}
