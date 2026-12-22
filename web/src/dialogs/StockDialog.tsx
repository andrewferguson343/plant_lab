import { useState, type FormEvent, type ReactNode } from 'react';
import { errText } from '../lib/api';
import { closeDialog, confirmDel, deleteMove, drop, put, recordMove, S, st, toast, type Dialog } from '../lib/store';
import type { Stock, StockMove } from '../lib/types';
import { fdy, num, stamp, today, uid } from '../lib/util';
import { treeHref } from '../components/TreeView';
import { Modal } from '../components/ui';
import { Suggest } from '../components/Suggest';
import { Adds, Menu, useReveal } from '../components/Inline';

const KIND: Record<StockMove['kind'], string> = {
  grow: 'From a grow', bought: 'Bought', sold: 'Sold', died: 'Died', 'gave-away': 'Gave away', recount: 'Recount', other: 'Other',
};

/** A new inventory line (with its starting count), or an existing one with its history. */
export function StockDialog({ d }: { d: Extract<Dialog, { type: 'stock' }> }) {
  const edit = d.id ? S.stock.get(d.id) ?? null : null;
  const close = () => closeDialog(d);
  const [f, setF] = useState({ species: edit?.species || '', variety: edit?.variety || '', loc: edit?.loc || '', notes: edit?.notes || '', start: '' });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const [busy, setBusy] = useState(false);
  const ro = !st.canEdit;
  const rv = useReveal({ loc: edit?.loc, notes: edit?.notes });
  const F = (k: string, node: ReactNode) => (rv.has(k) ? <div data-f={k} className="fgrid">{node}</div> : null);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (ro) return close();
    setBusy(true);
    const doc: Stock = {
      ...(edit || { count: 0, moves: [], createdAt: stamp() }), id: edit?.id || uid(),
      species: f.species.trim(), variety: f.variety.trim(), loc: f.loc.trim(), notes: f.notes.trim(), updatedAt: stamp(),
    };
    try {
      await put('stock', doc);
      const start = num(f.start);
      if (!edit && start != null && start > 0) await recordMove(uid(), { stockId: doc.id, movedOn: today(), kind: 'recount', amount: start, note: '' });
      close();
    } catch (err) {
      toast(errText(err));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!edit) return;
    close();
    if (!(await confirmDel(`Delete the inventory line for ${[edit.species, edit.variety].filter(Boolean).join(' · ')} and its history?`))) return;
    drop('stock', edit.id).catch((err) => toast(errText(err)));
  };

  const details = () => (
    <>
      {edit && <h3 className="usesh">Details</h3>}
      <div className="two">
        <label>Species<input required list="sug-species" autoComplete="off" maxLength={200} value={f.species} onChange={(ev) => set({ species: ev.target.value })} /></label>
        <label>Variety<input list="sug-variety" autoComplete="off" maxLength={200} value={f.variety} onChange={(ev) => set({ variety: ev.target.value })} /></label>
      </div>
      {!edit && <label>How many you have<input type="number" min={0} inputMode="numeric" value={f.start} onChange={(ev) => set({ start: ev.target.value })} /></label>}
      {F('loc', <label>Location<input list="sug-loc" autoComplete="off" maxLength={300} value={f.loc} onChange={(ev) => set({ loc: ev.target.value })} /></label>)}
      {F('notes', <label>Notes<textarea rows={2} value={f.notes} onChange={(ev) => set({ notes: ev.target.value })} /></label>)}
      <Adds onAdd={(k) => rv.show(k)} items={rv.missing([['loc', 'Location'], ['notes', 'Notes']])} />
      <Suggest species={f.species} />
    </>
  );

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? [edit.species, edit.variety].filter(Boolean).join(' · ') : 'Add plants to inventory'}</h2>
        {edit && <History line={S.stock.get(edit.id) || edit}>{!ro && details()}</History>}
        {!edit && details()}
        <footer>
          {edit && <Menu up items={[
            { label: 'Family tree', onClick: () => { close(); location.hash = treeHref('stock', edit.id); } },
            !ro && { label: 'Delete line', danger: true, onClick: remove },
          ]} />}
          <button type="button" onClick={close}>{ro ? 'Close' : 'Cancel'}</button>
          {!ro && <button className="pri" type="submit" disabled={busy}>Save</button>}
        </footer>
      </form>
    </Modal>
  );
}

/** The count, a form to record a change, then (children, the line's details) and the history. */
function History({ line, children }: { line: Stock; children?: ReactNode }) {
  const [m, setM] = useState({ kind: 'sold', amount: '', date: today(), note: '' });
  const [busy, setBusy] = useState(false);
  const record = async () => {
    const amount = num(m.amount);
    if (amount == null) return toast('Enter a number.');
    setBusy(true);
    try {
      await recordMove(uid(), { stockId: line.id, movedOn: m.date || today(), kind: m.kind, amount, note: m.note.trim() });
      setM({ ...m, amount: '', note: '' });
    } catch (err) {
      toast(errText(err));
    } finally {
      setBusy(false);
    }
  };
  const remove = (mv: StockMove) => deleteMove(line.id, mv.id).catch((err) => toast(errText(err)));
  const amountLabel = m.kind === 'recount' ? 'New total' : m.kind === 'other' ? 'Change (+/−)' : 'How many';

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <p style={{ fontSize: 18 }}><b style={{ fontSize: 28 }}>{line.count}</b> on hand</p>
      {st.canEdit && (
        <fieldset>
          <legend>Record a change</legend>
          <div className="four">
            <label>What happened
              <select value={m.kind} onChange={(ev) => setM({ ...m, kind: ev.target.value })}>
                <option value="sold">Sold</option><option value="gave-away">Gave away</option><option value="died">Died</option>
                <option value="bought">Bought</option><option value="recount">Recount</option><option value="other">Other</option>
              </select>
            </label>
            <label>{amountLabel}<input type="number" inputMode="numeric" min={m.kind === 'other' ? undefined : 0} value={m.amount} onChange={(ev) => setM({ ...m, amount: ev.target.value })} /></label>
            <label>Date<input type="date" value={m.date} onChange={(ev) => setM({ ...m, date: ev.target.value })} /></label>
            <label>Note<input value={m.note} onChange={(ev) => setM({ ...m, note: ev.target.value })} /></label>
          </div>
          <div className="row"><button type="button" className="small pri" disabled={busy} onClick={record}>Record</button></div>
        </fieldset>
      )}
      {children}
      {line.moves.length > 0 && (
        <div>
          <h3 className="usesh">History</h3>
          <ul className="uses">
            {[...line.moves].reverse().map((mv) => (
              <li key={mv.id}>
                {fdy(mv.movedOn)} · {KIND[mv.kind]}
                {mv.kind === 'grow' && <> from {mv.experimentId && S.exp.has(mv.experimentId)
                  ? <a href={`#e-${mv.experimentId}`}>{mv.experimentName}</a> : mv.experimentName} / {mv.groupName}</>}
                {' · '}
                <b>{mv.kind === 'recount' ? `${mv.countTo} counted (${mv.qty >= 0 ? '+' : ''}${mv.qty})` : `${mv.qty >= 0 ? '+' : ''}${mv.qty}`}</b>
                {mv.note && <span className="mut"> · {mv.note}</span>}
                {st.canEdit && mv.kind !== 'grow' && (
                  <button type="button" className="link danger" style={{ minHeight: 0 }} onClick={() => remove(mv)}>Remove</button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
