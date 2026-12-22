import { useState, type FormEvent } from 'react';
import { api, PUB } from '../lib/api';
import { closeDialog, st, toast, type Dialog } from '../lib/store';
import { Modal } from '../components/ui';

/** "Report this lab", on a public lab: goes to the site's admins. */
export function ReportDialog({ d }: { d: Extract<Dialog, { type: 'report' }> }) {
  const close = () => closeDialog(d);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await api('POST', `/api/u/${PUB}/report`, JSON.stringify({ reason: reason.trim() }), { 'Content-Type': 'application/json' });
      close();
      toast("Thanks. The site's admins will take a look.");
    } catch (e) {
      setErr((e as { message?: string }).message || "Couldn't send that. Try again.");
      setBusy(false);
    }
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>Report this lab</h2>
        <p className="mut">Something here that shouldn't be, on {st.pub?.name || 'this'}'s lab? Say what, and the site's admins will look at it.
          They won't tell the lab's owner who sent it.</p>
        <label>What's wrong<textarea required rows={4} maxLength={1000} value={reason} onChange={(ev) => setReason(ev.target.value)} /></label>
        {err && <p className="err" role="alert">{err}</p>}
        <footer>
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={busy || !reason.trim()}>Send report</button>
        </footer>
      </form>
    </Modal>
  );
}
