import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { deleteGrp, parIn } from '../lib/actions';
import { errText } from '../lib/api';
import {
  closeDialog, convertShown, curId, fromC, loadInv, loadLots, loadPicks, picks, put, S, setUnit, st, toast, toC, unit, type Dialog,
} from '../lib/store';
import { fmtQty, GONE, grpsOf, isMother, lotName, parLabel, pickLabel } from '../lib/selectors';
import type { Grp } from '../lib/types';
import { iv, num, stamp, uid } from '../lib/util';
import { LotOptions, Modal, PlantPicks } from '../components/ui';

export const METHOD_OPTIONS = (
  <>
    <option value="none">None</option><option value="cold-moist">Cold-moist</option><option value="warm-moist">Warm-moist</option>
    <option value="warm-cold">Warm then cold</option><option value="cold-dry">Cold-dry</option>
    <option value="outdoor">Outdoor / winter sown</option><option value="other">Other</option>
  </>
);
const MEDIA = ['Seed-starting mix', 'Peat + perlite 1:1', 'Coco coir', 'Coco coir + perlite', 'Vermiculite', 'Perlite', 'Sand',
  'Paper towel', 'Sphagnum moss', 'Rockwool', 'Peat pellet', 'Agar'];

export function GroupDialog({ d }: { d: Extract<Dialog, { type: 'grp' }> }) {
  const cur = curId()!;
  const edit = d.id ? S.grp.get(d.id) ?? null : null;
  const g: Partial<Grp> = edit || {};
  const [f, setF] = useState(() => {
    const used = new Set(grpsOf(cur).map((x) => x.color));
    // a new group starts from the previous group's plant, sowing and place
    const prev = edit ? null : grpsOf(cur).at(-1);
    const s = g.strat;
    return {
      prop: (g.prop || prev?.prop || 'seed') as Grp['prop'],
      mother: parLabel(g.mother ?? prev?.mother ?? null),
      name: g.name || '',
      color: g.color ?? [0, 1, 2, 3, 4, 5].find((c) => !used.has(c)) ?? 0,
      control: !!g.control,
      lot: g.lot || '',
      species: prev ? prev.species : g.species || '',
      variety: prev ? prev.variety : g.variety || '',
      p1: parLabel(g.p1 ?? null),
      p2: parLabel(g.p2 ?? null),
      medium: g.medium || '',
      method: s?.method || 'none',
      sStart: s?.start || '',
      sDays: iv(s?.days),
      sTemp: iv(s ? fromC(s.temp) : null),
      pre: g.pre || '',
      sow: prev ? prev.sow || '' : g.sow || '',
      sown: iv(prev ? prev.sown : g.sown),
      loc: prev ? prev.loc : g.loc || '',
      notes: g.notes || '',
    };
  });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const close = () => closeDialog(d);
  useEffect(() => {
    loadPicks(pickLabel);
    loadLots();
  }, []);

  const pickLot = (id: string) => {
    const l = S.lot.get(id);
    const p: Partial<typeof f> = { lot: id };
    if (l) {
      if (!f.species.trim()) p.species = l.species;
      if (!f.variety.trim()) p.variety = l.variety || l.source || '';
      if (!f.p1.trim() && l.p1) p.p1 = parLabel(l.p1);
      if (!f.p2.trim() && l.p2) p.p2 = parLabel(l.p2);
      if (f.method === 'none' && l.strat.method !== 'none') {
        p.method = l.strat.method;
        if (l.strat.days != null && !f.sDays) p.sDays = String(l.strat.days);
        if (l.strat.temp != null && !f.sTemp) p.sTemp = iv(fromC(l.strat.temp));
      }
    }
    set(p);
  };

  const cut = f.prop === 'cutting';
  // Picking a tracked mother fills in the species, the way picking a seed lot does.
  const pickMother = (text: string) => {
    const p: Partial<typeof f> = { mother: text };
    const m = picks.get(text.trim());
    if (m) {
      if (!f.species.trim()) p.species = m.species || m.grpSpecies;
      if (!f.variety.trim()) p.variety = m.variety || (m.species ? '' : m.grpVariety);
    }
    set(p);
  };
  // Mothers first, then the other living plants.
  const motherOpts = [...picks.entries()].filter(([, p]) => !GONE.has(p.status))
    .sort(([a, pa], [b, pb]) => Number(isMother(pb)) - Number(isMother(pa)) || a.localeCompare(b, undefined, { numeric: true }));

  const lot = S.lot.get(f.lot);
  let hint = '', over = false;
  if (!lot) hint = S.lot.size ? '' : 'Add packets under Seeds to pick them here; sowing then takes them off your stock.';
  else if (lot.unit !== 'seeds') hint = `This lot is counted in ${lot.unit}, so update its stock under Seeds after sowing.`;
  else {
    const avail = lot.onHand + (edit?.lot === lot.id ? edit.sown || 0 : 0), left = avail - (num(f.sown) || 0);
    over = left < 0;
    hint = left >= 0 ? `${fmtQty(left, 'seeds')} left in this lot after sowing.` : `That's ${-left} more than this lot has (${fmtQty(avail, 'seeds')}).`;
  }

  const changeUnit = (u: 'F' | 'C') => {
    const v = num(f.sTemp);
    if (v != null) set({ sTemp: String(convertShown(v, unit, u)) });
    setUnit(u);
  };

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const lotDoc = cut ? undefined : S.lot.get(f.lot);
    const doc: Grp = {
      ...(edit as Grp),
      id: edit?.id || uid(), exp: edit?.exp || cur, name: f.name.trim(), color: f.color, control: f.control,
      species: f.species.trim(), variety: f.variety.trim(), medium: f.medium.trim(),
      strat: { method: f.method, start: f.sStart || null, days: num(f.sDays), temp: toC(num(f.sTemp)) },
      pre: f.pre.trim(), sow: f.sow || null, sown: num(f.sown), loc: f.loc.trim(), notes: f.notes.trim(),
      p1: parIn(f.p1, edit?.p1 ?? null, lotDoc?.p1 ?? null), p2: parIn(f.p2, edit?.p2 ?? null, lotDoc?.p2 ?? null),
      lot: cut ? null : f.lot || null, lotLabel: cut ? '' : lotDoc ? lotName(lotDoc) : edit?.lotLabel || '',
      prop: f.prop, mother: cut ? parIn(f.mother, edit?.mother ?? null) : null,
      createdAt: edit?.createdAt || stamp(), updatedAt: stamp(),
    };
    put('grp', doc).then(() => {
      if (st.loaded.lot) loadLots();
      if (st.loaded.inv && cut) loadInv(); // the mother's list of cuttings
    }).catch((err) => toast(errText(err)));
    close();
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? 'Edit group' : 'New plant group'}</h2>
        <div className="two">
          <label>Group name<input required maxLength={80} placeholder="e.g. 30 d cold-moist" value={f.name} onChange={(ev) => set({ name: ev.target.value })} /></label>
          <label>Colour
            <span className="sw">
              {[0, 1, 2, 3, 4, 5].map((c) => (
                <label key={c} style={{ '--c': `var(--s${c})` } as CSSProperties}>
                  <input type="radio" name="gColor" checked={f.color === c} onChange={() => set({ color: c })} aria-label={`Colour ${c + 1}`} />
                  <span />
                </label>
              ))}
            </span>
          </label>
        </div>
        <div className="two">
          <label>Grown from
            <select value={f.prop} onChange={(ev) => set({ prop: ev.target.value as Grp['prop'] })}>
              <option value="seed">Seed</option>
              <option value="cutting">Cuttings from a mother plant</option>
            </select>
          </label>
          <label className="chk" style={{ alignSelf: 'end' }}><input type="checkbox" checked={f.control} onChange={(ev) => set({ control: ev.target.checked })} /> This is the control group</label>
        </div>
        {cut ? (
          <>
            <label>Mother plant
              <input list="motherPicks" autoComplete="off" placeholder="Tracked plant or any name" value={f.mother} onChange={(ev) => pickMother(ev.target.value)} />
            </label>
            <datalist id="motherPicks">
              {motherOpts.map(([label, p]) => <option key={label} value={label}>{isMother(p) ? 'Mother plant' : ''}</option>)}
            </datalist>
            <p className="hint" style={{ marginTop: -6 }}>Pick a tracked plant to link the cuttings to it, or type a name, such as a friend's plant.</p>
          </>
        ) : (
          <>
            <label>Seed lot from inventory
              <select value={f.lot} onChange={(ev) => pickLot(ev.target.value)}>
                <LotOptions current={f.lot || null} label={edit?.lotLabel} />
              </select>
            </label>
            <p className={`hint${over ? ' stale' : ''}`} style={{ marginTop: -6 }}>{hint}</p>
          </>
        )}
        <div className="two">
          <label>Species<input placeholder="e.g. Asclepias tuberosa" value={f.species} onChange={(ev) => set({ species: ev.target.value })} /></label>
          <label>Variety or seed source<input placeholder="e.g. Prairie Moon, lot 2025" value={f.variety} onChange={(ev) => set({ variety: ev.target.value })} /></label>
        </div>
        {!cut && <fieldset>
          <legend>Parents, for a hybrid seed lot</legend>
          <div className="two">
            <label>Parent 1 (seed)<input list="plantPicks" autoComplete="off" placeholder="Tracked plant or any name" value={f.p1} onChange={(ev) => set({ p1: ev.target.value })} /></label>
            <label>Parent 2 (pollen)<input list="plantPicks" autoComplete="off" placeholder="Tracked plant or any name" value={f.p2} onChange={(ev) => set({ p2: ev.target.value })} /></label>
          </div>
          <p className="hint">Pick a tracked plant from any grow to link the lineage, or type a name such as Cherokee Purple. Leave both empty if this lot is not a cross.</p>
        </fieldset>}
        <PlantPicks />
        <label>Planting medium<input list="media" placeholder="e.g. Peat + perlite 1:1" value={f.medium} onChange={(ev) => set({ medium: ev.target.value })} /></label>
        <datalist id="media">{MEDIA.map((m) => <option key={m} value={m} />)}</datalist>
        {!cut && <fieldset>
          <legend>Stratification{' '}
            <select aria-label="Temperature unit" value={unit} onChange={(ev) => changeUnit(ev.target.value as 'F' | 'C')}>
              <option value="F">°F</option><option value="C">°C</option>
            </select>
          </legend>
          <div className="two">
            <label>Method<select value={f.method} onChange={(ev) => set({ method: ev.target.value })}>{METHOD_OPTIONS}</select></label>
            <label>Started<input type="date" value={f.sStart} onChange={(ev) => set({ sStart: ev.target.value })} /></label>
          </div>
          <div className="two">
            <label>Length (days)<input type="number" min={0} inputMode="numeric" value={f.sDays} onChange={(ev) => set({ sDays: ev.target.value })} /></label>
            <label>Temperature (°{unit})<input type="number" step="0.1" inputMode="decimal" value={f.sTemp} onChange={(ev) => set({ sTemp: ev.target.value })} /></label>
          </div>
        </fieldset>}
        <label>{cut ? 'Rooting treatment' : 'Other pretreatment'}
          <input placeholder={cut ? 'e.g. IBA 0.3% powder, willow water, bottom heat' : 'e.g. 24 h soak, scarified, GA3 500 ppm'} value={f.pre} onChange={(ev) => set({ pre: ev.target.value })} />
        </label>
        <div className="two">
          <label>{cut ? 'Cuttings taken on' : 'Sown / into germination conditions'}<input type="date" value={f.sow} onChange={(ev) => set({ sow: ev.target.value })} /></label>
          <label>{cut ? 'Cuttings taken' : 'Seeds sown'}<input type="number" min={0} inputMode="numeric" value={f.sown} onChange={(ev) => set({ sown: ev.target.value })} /></label>
        </div>
        <label>Location and conditions<input placeholder="e.g. Shelf 2, heat mat, 16 h LED" value={f.loc} onChange={(ev) => set({ loc: ev.target.value })} /></label>
        <label>Notes<textarea rows={2} value={f.notes} onChange={(ev) => set({ notes: ev.target.value })} /></label>
        <footer>
          {edit && <button type="button" className="ghost danger" onClick={() => { close(); deleteGrp(edit); }}>Delete group</button>}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit">Save</button>
        </footer>
      </form>
    </Modal>
  );
}
