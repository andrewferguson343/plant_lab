import { useState, type FormEvent } from 'react';
import { errText } from '../lib/api';
import { closeDialog, confirmDel, deleteMove, drop, put, recordMove, S, st, toast, type Dialog } from '../lib/store';
import type { Stock, StockMove } from '../lib/types';
import { fdy, num, stamp, today, uid } from '../lib/util';
import { treeHref } from '../components/TreeView';
import { Modal } from '../components/ui';
import { Suggest } from '../components/Suggest';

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

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? (ro ? [edit.species, edit.variety].filter(Boolean).join(' · ') : 'Inventory line') : 'Add plants to inventory'}</h2>
        {!ro && (
          <>
            <div className="two">
              <label>Species<input required list="sug-species" autoComplete="off" maxLength={200} value={f.species} onChange={(ev) => set({ species: ev.target.value })} /></label>
              <label>Variety<input list="sug-variety" autoComplete="off" maxLength={200} value={f.variety} onChange={(ev) => set({ variety: ev.target.value })} /></label>
            </div>
            <div className="two">
              <label>Location<input list="sug-loc" autoComplete="off" maxLength={300} value={f.loc} onChange={(ev) => set({ loc: ev.target.value })} /></label>
              {edit ? <span /> : <label>How many you have<input type="number" min={0} inputMode="numeric" value={f.start} onChange={(ev) => set({ start: ev.target.value })} /></label>}
            </div>
            <label>Notes<textarea rows={2} value={f.notes} onChange={(ev) => set({ notes: ev.target.value })} /></label>
            <Suggest species={f.species} />
          </>
        )}
        {edit && <History line={S.stock.get(edit.id) || edit} />}
        <footer>
          {edit && <button type="button" className="ghost" onClick={() => { close(); location.hash = treeHref('stock', edit.id); }}>Family tree</button>}
          {edit && !ro && <button type="button" className="ghost danger" onClick={remove}>Delete line</button>}
          <button type="button" onClick={close}>{ro ? 'Close' : 'Cancel'}</button>
          {!ro && <button className="pri" type="submit" disabled={busy}>Save</button>}
        </footer>
      </form>
    </Modal>
  );
}

function History({ line }: { line: Stock }) {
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
