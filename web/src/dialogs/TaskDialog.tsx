import { useState, type FormEvent } from 'react';
import { errText } from '../lib/api';
import { cal, closeDialog, deleteTask, S, saveTask, toast, type Dialog } from '../lib/store';
import { today, uid } from '../lib/util';
import { Modal } from '../components/ui';

/** A planned task on the calendar, optionally about one grow. */
export function TaskDialog({ d }: { d: Extract<Dialog, { type: 'task' }> }) {
  const close = () => closeDialog(d);
  const t = d.id ? cal.find((i) => i.kind === 'task' && i.id === d.id) : undefined;
  const [f, setF] = useState({
    title: t?.title || '', date: t?.date || d.date || today(), exp: t?.experimentId || d.experimentId || '', notes: t?.notes || '',
  });
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));
  const [busy, setBusy] = useState(false);
  const grows = [...S.exp.values()].filter((e) => !e.archivedAt || e.id === f.exp).sort((a, b) => a.name.localeCompare(b.name));

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    try {
      await saveTask(t?.id || uid(), { title: f.title.trim(), dueOn: f.date, experimentId: f.exp || null, notes: f.notes.trim(), done: !!t?.done });
      close();
    } catch (e) {
      toast(errText(e));
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!t?.id) return;
    try {
      await deleteTask(t.id);
      close();
    } catch (e) {
      toast(errText(e));
    }
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{t ? 'Edit task' : 'New task'}</h2>
        <label>What<input required maxLength={300} value={f.title} onChange={(ev) => set({ title: ev.target.value })} /></label>
        <div className="two">
          <label>When<input required type="date" value={f.date} onChange={(ev) => set({ date: ev.target.value })} /></label>
          <label>Grow
            <select value={f.exp} onChange={(ev) => set({ exp: ev.target.value })}>
              <option value="">None</option>
              {grows.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
            </select>
          </label>
        </div>
        <label>Notes<textarea rows={2} value={f.notes} onChange={(ev) => set({ notes: ev.target.value })} /></label>
        <footer>
          {t && <button type="button" className="ghost danger" onClick={remove}>Delete task</button>}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={busy}>Save</button>
        </footer>
      </form>
    </Modal>
  );
}
