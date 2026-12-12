import { useEffect, useState, type FormEvent } from 'react';
import { errText } from '../lib/api';
import { closeDialog, loadStock, moveToStock, S, st, toast, unmoveFromStock, type Dialog } from '../lib/store';
import { gStats, logsOf } from '../lib/selectors';
import { iv, num, today } from '../lib/util';
import { Modal } from '../components/ui';
import { Suggest } from '../components/Suggest';

/** Moves a plant group's surviving plants into the inventory line for their species and variety. */
export function ToStockDialog({ d }: { d: Extract<Dialog, { type: 'tostock' }> }) {
  const close = () => closeDialog(d);
  const g = S.grp.get(d.groupId);
  const prev = g?.stock ?? null;
  const line = prev ? S.stock.get(prev.stockId) : undefined;
  const alive = g ? gStats(g, logsOf(g.exp)).alive : null;
  const [f, setF] = useState({
    species: line?.species || g?.species || '',
    variety: line ? line.variety : g?.variety || '',
    count: iv(prev ? prev.count : alive),
    date: prev?.movedOn || today(),
  });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!st.loaded.stock) loadStock();
  }, []);
  if (!g) return null;

  const key = (s: string, v: string) => `${s.trim().toLowerCase()}|${v.trim().toLowerCase()}`;
  const target = [...S.stock.values()].find((l) => key(l.species, l.variety) === key(f.species, f.variety));

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const count = num(f.count);
    if (count == null || count < 0) return toast('Enter how many plants to move.');
    setBusy(true);
    try {
      const l = await moveToStock(g, { species: f.species.trim(), variety: f.variety.trim(), count, movedOn: f.date || today(), note: '' });
      close();
      toast(`${count} ${[l.species, l.variety].filter(Boolean).join(' · ')} in inventory from “${g.name}”. ${l.count} on hand now.`);
    } catch (err) {
      toast(errText(err));
      setBusy(false);
    }
  };
  const remove = async () => {
    setBusy(true);
    try {
      await unmoveFromStock(g);
      close();
    } catch (err) {
      toast(errText(err));
      setBusy(false);
    }
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>Move “{g.name}” to inventory</h2>
        <p className="mut">
          The grow keeps its counts and curves. The inventory line records how many came from this group, and moving again
          changes that number instead of adding more.
        </p>
        <div className="two">
          <label>Species<input required list="sug-species" autoComplete="off" value={f.species} onChange={(ev) => set({ species: ev.target.value })} /></label>
          <label>Variety<input list="sug-variety" autoComplete="off" value={f.variety} onChange={(ev) => set({ variety: ev.target.value })} /></label>
        </div>
        <p className="hint" style={{ marginTop: -6 }}>
          {f.species.trim() ? (target ? `Adds to the existing line, ${target.count} on hand now${prev?.stockId === target.id ? ', including this group' : ''}.` : 'Starts a new inventory line.') : ''}
        </p>
        <div className="two">
          <label>How many plants<input required type="number" min={0} inputMode="numeric" placeholder={iv(alive)} value={f.count} onChange={(ev) => set({ count: ev.target.value })} /></label>
          <label>Date<input type="date" value={f.date} onChange={(ev) => set({ date: ev.target.value })} /></label>
        </div>
        {alive != null && <p className="hint" style={{ marginTop: -6 }}>The last count logged {alive} alive in this group.</p>}
        <Suggest species={f.species} />
        <footer>
          {prev && <button type="button" className="ghost danger" disabled={busy} onClick={remove}>Take back out</button>}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={busy}>{prev ? 'Update' : 'Move to inventory'}</button>
        </footer>
      </form>
    </Modal>
  );
}
