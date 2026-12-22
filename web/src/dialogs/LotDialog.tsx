import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { deleteLot, parIn } from '../lib/actions';
import { errText } from '../lib/api';
import { closeDialog, fromC, loadLots, loadPicks, put, S, sciFor, toast, toC, unit, type Dialog } from '../lib/store';
import { METHOD, parLabel, pickLabel } from '../lib/selectors';
import type { Lot } from '../lib/types';
import { fdy, iv, num, r1, stamp, today, uid } from '../lib/util';
import { treeHref } from '../components/TreeView';
import { Modal, PlantPicks } from '../components/ui';
import { Adds, Menu, useReveal } from '../components/Inline';
import { Suggest } from '../components/Suggest';

export function LotDialog({ d }: { d: Extract<Dialog, { type: 'lot' }> }) {
  const close = () => closeDialog(d);
  const [ready, setReady] = useState(!d.id || S.lot.has(d.id));
  // A lot opened from a group card may not be loaded yet.
  useEffect(() => {
    if (ready) return;
    loadLots().then(() => {
      if (S.lot.has(d.id!)) setReady(true);
      else {
        close();
        toast('That seed lot no longer exists.');
      }
    });
  }, []);
  if (!ready) return null;
  return <LotForm edit={d.id ? S.lot.get(d.id)! : null} close={close} />;
}

function LotForm({ edit, close }: { edit: Lot | null; close: () => void }) {
  const l: Partial<Lot> = edit || {};
  const [f, setF] = useState({
    species: l.species || '', sci: l.sci || '', sciAuto: false, variety: l.variety || '', qty: edit ? String(r1(edit.onHand)) : '', unit: l.unit || 'seeds',
    low: iv(l.low), storage: l.storage || '', srcType: l.srcType || '', source: l.source || '', code: l.code || '',
    year: iv(l.year), acquired: l.acquired || (edit ? '' : today()), germ: iv(l.germ), germOn: l.germOn || '',
    method: l.strat?.method || 'none', sDays: iv(l.strat?.days), sTemp: iv(l.strat ? fromC(l.strat.temp) : null),
    p1: parLabel(l.p1 ?? null), p2: parLabel(l.p2 ?? null), notes: l.notes || '', pelleted: !!l.pelleted, archived: !!l.archived,
  });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  // A common name used before fills in its scientific name, unless you typed one yourself.
  const setCommon = (species: string) => {
    const known = sciFor(species);
    set(f.sciAuto || !f.sci.trim() ? { species, sci: known, sciAuto: !!known } : { species });
    if (known) rv.show('sci', false);
  };
  // only what's filled in shows; the rest is a "+ Field" away
  const rv = useReveal({
    sci: l.sci, pelleted: l.pelleted, low: l.low, storage: l.storage, source: l.srcType || l.source, code: l.code || l.year,
    acquired: edit && l.acquired, germ: l.germ ?? l.germOn, strat: l.strat && l.strat.method !== 'none', par: l.p1 || l.p2, notes: l.notes,
  });
  const F = (k: string, node: ReactNode) => (rv.has(k) ? <div data-f={k} className="fgrid">{node}</div> : null);
  useEffect(() => {
    loadPicks(pickLabel);
  }, []);

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const doc: Lot = {
      ...(edit ?? {}), id: edit?.id || uid(), species: f.species.trim(), sci: f.sci.trim(), variety: f.variety.trim(), srcType: f.srcType,
      source: f.source.trim(), code: f.code.trim(), acquired: f.acquired || null, year: num(f.year), onHand: num(f.qty) ?? 0,
      unit: f.unit, low: num(f.low), germ: num(f.germ), germOn: f.germOn || null,
      strat: { method: f.method, days: num(f.sDays), temp: toC(num(f.sTemp)) }, storage: f.storage.trim(),
      p1: parIn(f.p1, edit?.p1 ?? null), p2: parIn(f.p2, edit?.p2 ?? null), pelleted: f.pelleted, archived: f.archived, notes: f.notes.trim(),
      used: edit?.used || 0, times: edit?.times || 0, uses: edit?.uses || [], createdAt: edit?.createdAt || stamp(), updatedAt: stamp(),
    };
    put('lot', doc).catch((err) => toast(errText(err)));
    close();
  };

  const uses = l.uses || [];
  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? 'Edit seed lot' : 'New seed lot'}</h2>
        <div className="two">
          <label>Common name<input list="sug-species" autoComplete="off" required maxLength={200} value={f.species} onChange={(ev) => setCommon(ev.target.value)} /></label>
          <label>Variety<input list="sug-variety" autoComplete="off" maxLength={200} value={f.variety} onChange={(ev) => set({ variety: ev.target.value })} /></label>
        </div>
        {F('sci', <label>Scientific name<input className="sci" list="sug-sci" autoComplete="off" maxLength={200} value={f.sci} onChange={(ev) => set({ sci: ev.target.value, sciAuto: false })} /></label>)}
        <div className="two">
          <label>On hand<input type="number" min={0} step="any" required inputMode="decimal" value={f.qty} onChange={(ev) => set({ qty: ev.target.value })} /></label>
          <label>Counted in
            <select value={f.unit} onChange={(ev) => set({ unit: ev.target.value })}>
              <option value="seeds">Seeds</option><option value="grams">Grams</option><option value="packets">Packets</option>
              <option value="pods">Pods</option><option value="heads">Seed heads</option>
            </select>
          </label>
        </div>
        {(edit || f.unit !== 'seeds') && (
          <p className="hint" style={{ marginTop: -6 }}>
            {f.unit === 'seeds'
              ? 'Sowing from this lot takes the seeds off by itself. Change this number after a recount.'
              : 'Only lots counted in seeds go down by themselves when sown; update this one by hand.'}
          </p>
        )}
        {F('pelleted', <label className="chk"><input type="checkbox" checked={f.pelleted} onChange={(ev) => set({ pelleted: ev.target.checked })} /> Pelleted seed</label>)}
        {F('source', (
          <div className="two">
            <label>Source
              <select value={f.srcType} onChange={(ev) => set({ srcType: ev.target.value })}>
                <option value="">Not set</option><option value="purchased">Purchased</option><option value="saved">Saved myself</option>
                <option value="trade">Trade or gift</option><option value="wild">Wild-collected</option><option value="other">Other</option>
              </select>
            </label>
            <label>Supplier or where from<input list="sug-suppliers" autoComplete="off" maxLength={200} value={f.source} onChange={(ev) => set({ source: ev.target.value })} /></label>
          </div>
        ))}
        {F('code', (
          <div className="two">
            <label>Lot code<input maxLength={60} value={f.code} onChange={(ev) => set({ code: ev.target.value })} /></label>
            <label>Harvest year<input type="number" min={1900} max={2200} inputMode="numeric" value={f.year} onChange={(ev) => set({ year: ev.target.value })} /></label>
          </div>
        ))}
        {F('acquired', <label>Acquired<input type="date" value={f.acquired} onChange={(ev) => set({ acquired: ev.target.value })} /></label>)}
        {F('storage', <label>Storage<input list="sug-storage" autoComplete="off" maxLength={200} value={f.storage} onChange={(ev) => set({ storage: ev.target.value })} /></label>)}
        {F('low', <label>Warn when down to<input type="number" min={0} step="any" inputMode="decimal" value={f.low} onChange={(ev) => set({ low: ev.target.value })} /></label>)}
        {F('germ', (
          <fieldset>
            <legend>Germination test</legend>
            <div className="two">
              <label>Result (%)<input type="number" min={0} max={100} step="0.1" inputMode="decimal" value={f.germ} onChange={(ev) => set({ germ: ev.target.value })} /></label>
              <label>Tested on<input type="date" value={f.germOn} onChange={(ev) => set({ germOn: ev.target.value })} /></label>
            </div>
          </fieldset>
        ))}
        {F('strat', (
          <fieldset>
            <legend>Recommended stratification</legend>
            <div className="two">
              <label>Method<select value={f.method} onChange={(ev) => set({ method: ev.target.value })}>{Object.entries(METHOD).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Length (days)<input type="number" min={0} inputMode="numeric" value={f.sDays} onChange={(ev) => set({ sDays: ev.target.value })} /></label>
            </div>
            <div className="two">
              <label>Temperature (°{unit})<input type="number" step="0.1" inputMode="decimal" value={f.sTemp} onChange={(ev) => set({ sTemp: ev.target.value })} /></label>
              <span />
            </div>
          </fieldset>
        ))}
        {F('par', (
          <fieldset>
            <legend>Parents, if this lot is from a cross</legend>
            <div className="two">
              <label>Parent 1 (seed)<input list="plantPicks" autoComplete="off" value={f.p1} onChange={(ev) => set({ p1: ev.target.value })} /></label>
              <label>Parent 2 (pollen)<input list="plantPicks" autoComplete="off" value={f.p2} onChange={(ev) => set({ p2: ev.target.value })} /></label>
            </div>
          </fieldset>
        ))}
        {F('notes', <label>Notes<textarea rows={2} value={f.notes} onChange={(ev) => set({ notes: ev.target.value })} /></label>)}
        <Adds onAdd={(k) => {
          // stratification starts from cold-moist rather than "None"
          if (k === 'strat' && f.method === 'none') set({ method: 'cold-moist' });
          rv.show(k);
        }} items={rv.missing([
          ['source', 'Source'], ['code', 'Lot code and year'], ['acquired', 'Acquired date'], ['storage', 'Storage'], ['low', 'Low-stock warning'],
          ['germ', 'Germination test'], ['strat', 'Stratification'], ['par', 'Parents'], ['sci', 'Scientific name'], ['pelleted', 'Pelleted'], ['notes', 'Notes'],
        ])} />
        <PlantPicks />
        <Suggest species={f.species} />
        {edit && <label className="chk"><input type="checkbox" checked={f.archived} onChange={(ev) => set({ archived: ev.target.checked })} /> Archived: used up or discarded, history kept</label>}
        {uses.length > 0 && (
          <div>
            <h3 className="usesh">Sown from this lot</h3>
            <ul className="uses">
              {uses.map((u, i) => (
                <li key={i}>
                  {u.sownOn ? fdy(u.sownOn) : 'No sow date'} ·{' '}
                  {S.exp.has(u.experimentId) ? (
                    <><a href={`#e-${u.experimentId}`}>{u.experimentName}</a> / {u.groupName}{!u.groupExists && <span className="mut"> (group deleted)</span>}</>
                  ) : (
                    <>{u.experimentName} / {u.groupName} <span className="mut">(deleted)</span></>
                  )}{' '}
                  · <b>{u.seeds}</b> seeds
                </li>
              ))}
            </ul>
          </div>
        )}
        <footer>
          {edit && <Menu up items={[
            { label: 'Family tree', onClick: () => { close(); location.hash = treeHref('lot', edit.id); } },
            { label: 'Delete lot', danger: true, onClick: () => { close(); deleteLot(edit); } },
          ]} />}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit">Save</button>
        </footer>
      </form>
    </Modal>
  );
}
