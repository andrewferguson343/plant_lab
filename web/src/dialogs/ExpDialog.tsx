import { useEffect, useState, type FormEvent } from 'react';
import { deleteExp, parIn } from '../lib/actions';
import { errText } from '../lib/api';
import { closeDialog, loadPicks, picks, put, S, toast, type Dialog } from '../lib/store';
import { descendantsOf, parentName, pickLabel, replatesOf } from '../lib/selectors';
import type { Exp, ExpStatus, Grp } from '../lib/types';
import { num, plural, stamp, today, uid } from '../lib/util';
import { Modal, MotherPicks } from '../components/ui';

/**
 * New grow, edit, a new replate of a flasked grow (parentId), or a new grow of cuttings from a mother plant
 * (cuttingsFrom, or ticked in the form), which also creates its group of cuttings.
 */
export function ExpDialog({ d }: { d: Extract<Dialog, { type: 'exp' }> }) {
  const edit = d.id ? S.exp.get(d.id) ?? null : null;
  const par = d.parentId ? S.exp.get(d.parentId) ?? null : null;
  const e: Partial<Exp> = edit || {};
  const mom = d.cuttingsFrom ? S.inv.get(d.cuttingsFrom) ?? S.plant.get(d.cuttingsFrom) ?? null : null;
  const [f, setF] = useState({
    cut: !!mom,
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
  const canCut = !edit && !par;
  useEffect(() => {
    if (canCut) loadPicks(pickLabel);
  }, []);

  // a parent must be flasked, and can't be this experiment or one of its own replates
  const bad = edit ? descendantsOf(edit.id).add(edit.id) : new Set<string>();
  const opts = [...S.exp.values()].filter((x) => x.flasked && !bad.has(x.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const nr = edit ? replatesOf(edit.id).length : 0;
  const lockFlask = nr > 0 && !!e.flasked;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (canCut && f.cut) return submitCuttings();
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

  /** The grow and its group of cuttings, saved in order so the group never arrives before its grow. */
  const submitCuttings = async () => {
    const momPar = mom ? { plant: mom.id, name: mom.tag, tag: mom.tag, exp: mom.exp } : null;
    const mother = parIn(f.mother, momPar);
    if (!mother) return toast('Pick or type the mother plant.');
    const m = mother.plant ? (mom?.id === mother.plant ? mom : picks.get(f.mother.trim())) : undefined;
    const id = uid(), now = stamp();
    const grow: Exp = {
      id, name: f.name.trim(), hyp: f.hyp.trim(), status: f.status, start: f.start || null, end: f.end || null, notes: f.notes.trim(),
      flasked: false, flaskedOn: null, parent: null, parentName: '', archivedAt: null, sum: {}, createdAt: now, updatedAt: now,
    };
    const group: Grp = {
      id: uid(), exp: id, name: 'Cuttings', control: false, color: 0,
      species: m ? m.species || m.grpSpecies : '', sci: '', variety: m ? m.variety || (m.species ? '' : m.grpVariety) : '', medium: '',
      strat: { method: 'none', start: null, days: null, temp: null }, pre: '', sow: f.cutOn || null, sown: num(f.cutCount), loc: '', notes: '',
      p1: null, p2: null, lot: null, lotLabel: '', prop: 'cutting', mother, stock: null, createdAt: now, updatedAt: now,
    };
    setBusy(true);
    try {
      await put('exp', grow);
      await put('grp', group);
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
        {canCut && (
          <fieldset>
            <legend>
              <label className="chk" style={{ fontSize: 14 }}>
                <input type="checkbox" checked={f.cut} onChange={(ev) => set({ cut: ev.target.checked })} /> Start with cuttings from a mother plant
              </label>
            </legend>
            {f.cut && (
              <>
                <label>Mother plant<input required list="motherPicks" autoComplete="off" value={f.mother} onChange={(ev) => set({ mother: ev.target.value })} /></label>
                <MotherPicks />
                <div className="two">
                  <label>Cuttings taken<input type="number" min={0} inputMode="numeric" value={f.cutCount} onChange={(ev) => set({ cutCount: ev.target.value })} /></label>
                  <label>Taken on<input type="date" value={f.cutOn} onChange={(ev) => set({ cutOn: ev.target.value })} /></label>
                </div>
                <p className="hint">Creates the grow with a group of cuttings linked to the mother. Add more groups later, for example to compare rooting treatments.</p>
              </>
            )}
          </fieldset>
        )}
        <footer>
          {edit && <button type="button" className="ghost danger" onClick={() => { close(); deleteExp(edit); }}>Delete grow</button>}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={busy}>Save</button>
        </footer>
      </form>
    </Modal>
  );
}
