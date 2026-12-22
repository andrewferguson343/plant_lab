import { useEffect, useState, type FormEvent } from 'react';
import { errText } from '../lib/api';
import { closeDialog, deleteAccount, loadAccount, saveAccount, toast, type Account, type Dialog } from '../lib/store';
import { Modal } from '../components/ui';

const mb = (b: number) => (b < 10 * 2 ** 20 ? (b / 2 ** 20).toFixed(1) : Math.round(b / 2 ** 20).toString());

/** Your name, a public link to your lab, a copy of your data, and deleting it all. */
export function AccountDialog({ d }: { d: Extract<Dialog, { type: 'account' }> }) {
  const close = () => closeDialog(d);
  const [a, setA] = useState<Account | null>(null);
  const [f, setF] = useState({ name: '', handle: '', publicLab: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [sure, setSure] = useState('');
  const set = (p: Partial<typeof f>) => setF((o) => ({ ...o, ...p }));

  useEffect(() => {
    loadAccount().then(
      (acc) => {
        setA(acc);
        setF({ name: acc.name, handle: acc.handle || '', publicLab: acc.publicLab });
      },
      (e) => setErr(errText(e)),
    );
  }, []);

  const link = a?.publicLab && a.handle ? `${location.origin}/u/${a.handle}` : null;

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setErr('');
    try {
      const next = await saveAccount({ name: f.name.trim(), handle: f.handle.trim() || null, publicLab: f.publicLab });
      setA(next);
      toast(next.publicLab ? 'Saved. Your lab is public at its link.' : 'Saved.');
    } catch (e) {
      setErr((e as { message?: string }).message || errText(e));
    }
    setBusy(false);
  };

  const remove = async () => {
    setBusy(true);
    try {
      await deleteAccount();
    } catch (e) {
      toast(errText(e));
      setBusy(false);
    }
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>Your account</h2>
        {!a ? (
          <p className="mut">{err || 'Loading…'}</p>
        ) : (
          <>
            <p className="mut">Signed in as {a.email || a.name}.</p>
            <label>Name<input required maxLength={80} value={f.name} onChange={(ev) => set({ name: ev.target.value })} /></label>

            <fieldset>
              <legend>Share your lab</legend>
              {a.publicBlocked && <p className="err">An admin turned off sharing for your lab. If you think that's a mistake, write to the address on the <a href="/privacy">privacy page</a>.</p>}
              <label className="chk">
                <input type="checkbox" checked={f.publicLab} disabled={a.publicBlocked} onChange={(ev) => set({ publicLab: ev.target.checked })} />
                <span>Anyone with the link can look (read-only)</span>
              </label>
              <label>Link name
                <span className="linkin"><span className="mut">{location.host}/u/</span>
                  <input value={f.handle} maxLength={39} pattern="[a-zA-Z0-9][a-zA-Z0-9\-]{1,38}" placeholder="your-name"
                    onChange={(ev) => set({ handle: ev.target.value.toLowerCase() })} /></span>
              </label>
              <p className="hint">They see your grows, notes, photos, seeds, plants and inventory. Never your email or tasks.</p>
              {link && <p className="hint">Live at <a href={link} target="_blank" rel="noreferrer">{link}</a></p>}
            </fieldset>
            {err && <p className="err" role="alert">{err}</p>}
            <footer>
              <button type="button" onClick={close}>Close</button>
              <button className="pri" type="submit" disabled={busy}>Save</button>
            </footer>

            <fieldset>
              <legend>Your data</legend>
              <p className="hint">Photos use {mb(a.photoBytes)} MB of your {mb(a.photoQuota)} MB.</p>
              <p><a href="/api/account/export" download>Download my data</a> <span className="hint">(everything in your lab, as JSON)</span></p>
            </fieldset>

            <fieldset className="danger-zone">
              <legend>Delete account</legend>
              <p className="hint">Deletes your account and everything in your lab, photos included, right away. There's no undo.
                Type <b>delete</b> to confirm.</p>
              <div className="two">
                <input aria-label="Type delete to confirm" value={sure} onChange={(ev) => setSure(ev.target.value)} />
                <button type="button" className="danger" disabled={busy || sure.trim().toLowerCase() !== 'delete'} onClick={remove}>
                  Delete my account
                </button>
              </div>
            </fieldset>
          </>
        )}
      </form>
    </Modal>
  );
}
