import { useState, type FormEvent } from 'react';
import { deleteExp } from '../lib/actions';
import { errText } from '../lib/api';
import { closeDialog, put, S, toast, type Dialog } from '../lib/store';
import { descendantsOf, parentName, replatesOf } from '../lib/selectors';
import type { Exp, ExpStatus } from '../lib/types';
import { plural, stamp, today, uid } from '../lib/util';
import { Modal } from '../components/ui';

/** New experiment, edit, or (with parentId) a new replate of a flasked experiment. */
export function ExpDialog({ d }: { d: Extract<Dialog, { type: 'exp' }> }) {
  const edit = d.id ? S.exp.get(d.id) ?? null : null;
  const par = d.parentId ? S.exp.get(d.parentId) ?? null : null;
  const e: Partial<Exp> = edit || {};
  const [f, setF] = useState({
    name: par ? `${par.name} replate ${replatesOf(par.id).length + 1}` : e.name || '',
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

  // a parent must be flasked, and can't be this experiment or one of its own replates
  const bad = edit ? descendantsOf(edit.id).add(edit.id) : new Set<string>();
  const opts = [...S.exp.values()].filter((x) => x.flasked && !bad.has(x.id))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  const nr = edit ? replatesOf(edit.id).length : 0;
  const lockFlask = nr > 0 && !!e.flasked;

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const id = edit?.id || uid();
    const doc: Exp = {
      ...(edit || { sum: {}, parentName: '' }),
      id, name: f.name.trim(), hyp: f.hyp.trim(), status: f.status, start: f.start || null, end: f.end || null, notes: f.notes.trim(),
      flasked: f.flasked, flaskedOn: f.flasked ? f.flaskedOn || null : null, parent: f.parent || null,
      createdAt: edit?.createdAt || stamp(), updatedAt: stamp(),
    } as Exp;
    if (doc.parent !== edit?.parent) doc.parentName = (doc.parent && S.exp.get(doc.parent)?.name) || '';
    put('exp', doc).catch((err) => toast(errText(err)));
    close();
    if (!edit) location.hash = 'e-' + id;
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? 'Edit experiment' : par ? `Replate “${par.name}”` : 'New experiment'}</h2>
        <label>Name<input required maxLength={120} placeholder="e.g. Spring tomatoes" value={f.name} onChange={(ev) => set({ name: ev.target.value })} /></label>
        <label>Hypothesis or question
          <textarea rows={2} placeholder="e.g. 30 days cold-moist beats 14 days for A. tuberosa" value={f.hyp} onChange={(ev) => set({ hyp: ev.target.value })} />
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
        <footer>
          {edit && <button type="button" className="ghost danger" onClick={() => { close(); deleteExp(edit); }}>Delete experiment</button>}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit">Save</button>
        </footer>
      </form>
    </Modal>
  );
}
