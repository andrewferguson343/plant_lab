import { useEffect, useState, type FormEvent } from 'react';
import { deleteExp, parIn } from '../lib/actions';
import { errText } from '../lib/api';
import { closeDialog, loadLots, loadPicks, picks, put, S, st, toast, type Dialog } from '../lib/store';
import { descendantsOf, fmtQty, lotName, parentName, pickLabel, replatesOf } from '../lib/selectors';
import type { Exp, ExpStatus, Grp } from '../lib/types';
import { num, plural, stamp, today, uid } from '../lib/util';
import { LotOptions, Modal, MotherPicks } from '../components/ui';

/**
 * New grow, edit, or a new replate of a flasked grow (parentId). A new grow that isn't a replate has to start
 * from something: seed from the seed inventory, or cuttings from a mother plant (cuttingsFrom preselects one).
 * Its first plant group is created with it.
 */
export function ExpDialog({ d }: { d: Extract<Dialog, { type: 'exp' }> }) {
  const edit = d.id ? S.exp.get(d.id) ?? null : null;
  const par = d.parentId ? S.exp.get(d.parentId) ?? null : null;
  const e: Partial<Exp> = edit || {};
  const mom = d.cuttingsFrom ? S.inv.get(d.cuttingsFrom) ?? S.plant.get(d.cuttingsFrom) ?? null : null;
  const [f, setF] = useState({
    from: (mom ? 'cutting' : 'seed') as 'seed' | 'cutting',
    lot: '',
    seeds: '',
    sowOn: today(),
    mother: mom ? pickLabel(mom) : '',
    cutCount: '',
    cutOn: today(),
    name: par ? `${par.name} replate ${replatesOf(par.id).length + 1}` : mom ? `${mom.tag} cuttings` : e.name || '',
    hyp: par ? par.hyp : e.hyp || '',
    status: (e.status || 'active') as ExpStatus,
    start: edit ? e.start || '' : today(),
    end: e.end || '',
    notes: e.notes || '',
    flasked: !!e.flasked,
    flaskedOn: e.flaskedOn || '',
    parent: par?.id || e.parent || '',
  });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const close = () => closeDialog(d);
  const [busy, setBusy] = useState(false);
  const isNew = !edit && !par;
  useEffect(() => {
    if (isNew) {
      loadPicks(pickLabel);
      loadLots();
    }
  }, []);
  // a new grow starts from seed or cuttings, unless it's a replate of a flask
  const needsStart = isNew && !f.parent;
  const lot = f.lot ? S.lot.get(f.lot) : undefined;
  const haveSeed = [...S.lot.values()].some((l) => !l.archived);
  const overSown = !!lot && lot.unit === 'seeds' && (num(f.seeds) || 0) > lot.onHand;

  // a parent must be flasked, and can't be this experiment or one of its own replates
  const bad = edit ? descendantsOf(edit.id).add(edit.id) : new Set<string>();
  const opts = [...S.exp.values()].filter((x) => x.flasked && !bad.has(x.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const nr = edit ? replatesOf(edit.id).length : 0;
  const lockFlask = nr > 0 && !!e.flasked;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (needsStart) return submitWithGroup();
    const id = edit?.id || uid();
    const doc: Exp = {
      ...(edit || { sum: {}, parentName: '', archivedAt: null }),
      id, name: f.name.trim(), hyp: f.hyp.trim(), status: f.status, start: f.start || null, end: f.end || null, notes: f.notes.trim(),
      flasked: f.flasked, flaskedOn: f.flasked ? f.flaskedOn || null : null, parent: f.parent || null,
      createdAt: edit?.createdAt || stamp(), updatedAt: stamp(),
    };
    if (doc.parent !== edit?.parent) doc.parentName = (doc.parent && S.exp.get(doc.parent)?.name) || '';
    put('exp', doc).catch((err) => toast(errText(err)));
    close();
    if (!edit) location.hash = 'e-' + id;
  };

  /** The grow and its first group, saved in order so the group never arrives before its grow. */
  const submitWithGroup = async () => {
    const id = uid(), now = stamp();
    const blank = {
      id: uid(), exp: id, control: false, color: 0, medium: '', strat: { method: 'none', start: null, days: null, temp: null },
      pre: '', loc: '', notes: '', p1: null, p2: null, stock: null, createdAt: now, updatedAt: now,
    };
    let group: Grp;
    if (f.from === 'seed') {
      if (!lot) return toast('Pick the seed lot to sow from. Add the seed under Seeds first.');
      if (overSown) return toast("That's more seeds than the lot has.");
      group = {
        ...blank, name: lot.species, species: lot.species, sci: lot.sci, variety: lot.variety, sow: f.sowOn || null, sown: num(f.seeds),
        p1: lot.p1, p2: lot.p2, lot: lot.id, lotLabel: lotName(lot), prop: 'seed', mother: null,
        strat: { method: lot.strat.method, start: null, days: lot.strat.days, temp: lot.strat.temp },
      };
    } else {
      const momPar = mom ? { plant: mom.id, name: mom.tag, tag: mom.tag, exp: mom.exp } : null;
      const mother = parIn(f.mother, momPar);
      if (!mother) return toast('Pick or type the mother plant.');
      const m = mother.plant ? (mom?.id === mother.plant ? mom : picks.get(f.mother.trim())) : undefined;
      group = {
        ...blank, name: 'Cuttings', species: m ? m.species || m.grpSpecies : '', sci: '',
        variety: m ? m.variety || (m.species ? '' : m.grpVariety) : '', sow: f.cutOn || null, sown: num(f.cutCount),
        lot: null, lotLabel: '', prop: 'cutting', mother,
      };
    }
    const grow: Exp = {
      id, name: f.name.trim(), hyp: f.hyp.trim(), status: f.status, start: f.start || null, end: f.end || null, notes: f.notes.trim(),
      flasked: false, flaskedOn: null, parent: null, parentName: '', archivedAt: null, sum: {}, createdAt: now, updatedAt: now,
    };
    setBusy(true);
    try {
      await put('exp', grow);
      await put('grp', group);
      if (st.loaded.lot) loadLots(); // the seed it took
    } catch (err) {
      toast(errText(err));
      setBusy(false);
      return;
    }
    close();
    location.hash = 'e-' + id;
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? 'Edit grow' : par ? `Replate “${par.name}”` : 'New grow'}</h2>
        <label>Name<input required maxLength={120} value={f.name} onChange={(ev) => set({ name: ev.target.value })} /></label>
        <label>Description
          <textarea rows={2} value={f.hyp} onChange={(ev) => set({ hyp: ev.target.value })} />
        </label>
        <div className="two">
          <label>Status
            <select value={f.status} onChange={(ev) => set({ status: ev.target.value as ExpStatus })}>
              <option value="planning">Planning</option><option value="active">Running</option><option value="done">Finished</option>
            </select>
          </label>
          <label>Start date<input type="date" value={f.start} onChange={(ev) => set({ start: ev.target.value })} /></label>
        </div>
        <div className="two">
          <label>End date<input type="date" value={f.end} onChange={(ev) => set({ end: ev.target.value })} /></label>
          <label>Replate of
            <select value={f.parent} onChange={(ev) => set({ parent: ev.target.value })}>
              <option value="">Not a replate</option>
              {opts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              {f.parent && !opts.some((x) => x.id === f.parent) && <option value={f.parent}>{parentName(e)}</option>}
            </select>
          </label>
        </div>
        <div className="two">
          <label className="chk">
            <input type="checkbox" checked={f.flasked} disabled={lockFlask}
              onChange={(ev) => set({ flasked: ev.target.checked, flaskedOn: ev.target.checked && !f.flaskedOn ? today() : f.flaskedOn })} /> Flasked
          </label>
          {f.flasked && <label>Flasked on<input type="date" value={f.flaskedOn} onChange={(ev) => set({ flaskedOn: ev.target.value })} /></label>}
        </div>
        {nr > 0 && <p className="hint">Has {plural(nr, 'replate')}, so it stays flasked.</p>}
        <label>Notes<textarea rows={3} value={f.notes} onChange={(ev) => set({ notes: ev.target.value })} /></label>
        {needsStart && (
          <fieldset>
            <legend>Start with</legend>
            <div className="row">
              <label className="chk"><input type="radio" name="from" checked={f.from === 'seed'} onChange={() => set({ from: 'seed' })} /> Seed from inventory</label>
              <label className="chk"><input type="radio" name="from" checked={f.from === 'cutting'} onChange={() => set({ from: 'cutting' })} /> Cuttings from a mother plant</label>
            </div>
            {f.from === 'seed' ? (
              haveSeed || lot ? (
                <>
                  <label>Seed lot
                    <select required value={f.lot} onChange={(ev) => {
                      const l = S.lot.get(ev.target.value);
                      set({ lot: ev.target.value, ...(l && !f.name.trim() ? { name: l.species } : {}) });
                    }}>
                      <LotOptions required current={f.lot || null} />
                    </select>
                  </label>
                  {lot && (
                    <p className="sp" style={{ marginTop: -6 }}>
                      {[lot.species, lot.variety].filter(Boolean).join(' · ')}{lot.sci && <> · <i>{lot.sci}</i></>}
                    </p>
                  )}
                  <div className="two">
                    <label>Seeds sown<input type="number" min={0} inputMode="numeric" value={f.seeds} onChange={(ev) => set({ seeds: ev.target.value })} /></label>
                    <label>Sown on<input type="date" value={f.sowOn} onChange={(ev) => set({ sowOn: ev.target.value })} /></label>
                  </div>
                  {lot && lot.unit === 'seeds' && (
                    <p className={`hint${overSown ? ' stale' : ''}`}>
                      {overSown ? `That's more than the lot has (${fmtQty(lot.onHand, 'seeds')}).` : `${fmtQty(lot.onHand - (num(f.seeds) || 0), 'seeds')} left in the lot after sowing.`}
                    </p>
                  )}
                </>
              ) : (
                <p className="hint stale">No seed in inventory yet. Add the seed under <a href="#seeds">Seeds</a> first, then start the grow.</p>
              )
            ) : (
              <>
                <label>Mother plant<input required list="motherPicks" autoComplete="off" value={f.mother} onChange={(ev) => set({ mother: ev.target.value })} /></label>
                <MotherPicks />
                <div className="two">
                  <label>Cuttings taken<input type="number" min={0} inputMode="numeric" value={f.cutCount} onChange={(ev) => set({ cutCount: ev.target.value })} /></label>
                  <label>Taken on<input type="date" value={f.cutOn} onChange={(ev) => set({ cutOn: ev.target.value })} /></label>
                </div>
              </>
            )}
            <p className="hint">Creates the grow with this as its first plant group. Add more groups later, for example to compare treatments.</p>
          </fieldset>
        )}
        <footer>
          {edit && <button type="button" className="ghost danger" onClick={() => { close(); deleteExp(edit); }}>Delete grow</button>}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={busy || (needsStart && f.from === 'seed' && !haveSeed && !lot)}>Save</button>
        </footer>
      </form>
    </Modal>
  );
}
