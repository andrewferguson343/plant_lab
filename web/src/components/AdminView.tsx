import { useEffect, useState, type FormEvent } from 'react';
import { api, errText } from '../lib/api';
import { st, toast } from '../lib/store';
import { plural } from '../lib/util';
import { Menu } from './Inline';
import { Figs, Gate, Modal } from './ui';

type Totals = { users: number; joinedThisWeek: number; activeThisWeek: number; publicLabs: number; grows: number; plants: number; observations: number; photos: number; photoBytes: number };
type UserRow = {
  id: string; name: string; email: string | null; handle: string | null; publicLab: boolean; publicBlocked: boolean; admin: boolean;
  suspendedAt: string | null; suspendedReason: string | null; signsInWith: string[];
  joined: string; lastSignIn: string | null; lastActive: string | null; grows: number; plants: number; observations: number; photos: number; photoBytes: number;
};
type Activity = { userId: string; user: string; kind: string; count: number; at: string };
type Report = { id: string; ownerId: string; owner: string | null; handle: string | null; publicNow: boolean; reason: string; reporter: string | null; at: string };
type LogEntry = { at: string; admin: string; action: string; targetId: string | null; target: string | null; detail: string | null };
type Overview = { totals: Totals; settings: { signupsOpen: boolean }; reports: Report[]; users: UserRow[]; activity: Activity[]; log: LogEntry[] };

/** What the admin log says each action was. */
const DONE: Record<string, (who: string) => string> = {
  suspend: (w) => `suspended ${w}`,
  unsuspend: (w) => `lifted the suspension of ${w}`,
  'hide-lab': (w) => `turned off the public link of ${w}`,
  'allow-lab': (w) => `let ${w} share again`,
  'grant-admin': (w) => `made ${w} an admin`,
  'revoke-admin': (w) => `removed admin from ${w}`,
  'delete-account': (w) => `deleted the account of ${w}`,
  'dismiss-report': (w) => `dismissed reports about ${w}`,
  'signups-open': () => 'opened signups',
  'signups-closed': () => 'closed signups',
};

const JSON_HDR = { 'Content-Type': 'application/json' };
const label = (u: { name: string; email: string | null }) => u.name || u.email || '(no name)';

const DID: Record<string, (n: number) => string> = {
  joined: () => 'signed up',
  signin: () => 'signed in',
  grow: (n) => `started ${n === 1 ? 'a grow' : plural(n, 'grow')}`,
  observation: (n) => `logged ${n === 1 ? 'an entry' : plural(n, 'entry', 'entries')}`,
  photo: (n) => `uploaded ${n === 1 ? 'a photo' : plural(n, 'photo')}`,
  plant: (n) => `added ${n === 1 ? 'a plant' : plural(n, 'plant')}`,
  lot: (n) => `added ${n === 1 ? 'a seed lot' : plural(n, 'seed lot')}`,
  task: (n) => `added ${n === 1 ? 'a task' : plural(n, 'task')}`,
};

const PROVIDERS: Record<string, string> = { google: 'Google', github: 'GitHub', dev: 'Dev' };

/** "just now", "12 min ago", "5 h ago", "3 d ago", then a date. */
function ago(iso: string | null) {
  if (!iso) return '—';
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 30 * 86400) return `${Math.floor(s / 86400)} d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const mb = (b: number) => (b ? `${(b / 2 ** 20).toFixed(b < 10 * 2 ** 20 ? 1 : 0)} MB` : '—');

/** Who has signed up and what's been happening. Counts and times only: never what's in someone's lab. */
export function AdminView() {
  const [o, setO] = useState<Overview | null>(null);
  const [err, setErr] = useState('');
  const [ask, setAsk] = useState<{ kind: 'suspend' | 'delete'; user: UserRow } | null>(null);
  const load = () => api<Overview>('GET', '/api/admin').then((x) => { setO(x); setErr(''); }, (e) => setErr(errText(e)));
  useEffect(() => { load(); }, []);

  /** Does it, says so, and shows the page as it is now. */
  const act = async (method: string, url: string, body: unknown, done: string) => {
    try {
      await api(method, url, body === undefined ? undefined : JSON.stringify(body), JSON_HDR);
      toast(done);
    } catch (e) {
      toast((e as { message?: string }).message || errText(e));
    }
    await load();
  };
  const me = st.user?.id;

  if (!o) return <Gate msg={err || 'Opening admin…'} />;
  const t = o.totals;
  return (
    <div>
      <section className="band dark">
        <div className="wrap">
          <div className="head" style={{ margin: 0 }}>
            <div>
              <h1>Admin</h1>
              <p className="mut" style={{ marginTop: 10 }}>
                {plural(t.users, 'account')} · {plural(t.publicLabs, 'public lab')} · {plural(t.grows, 'grow')}, {plural(t.plants, 'plant')}, {plural(t.observations, 'log entry', 'log entries')} · {plural(t.photos, 'photo')}{t.photoBytes > 0 && ` (${mb(t.photoBytes)})`}
              </p>
            </div>
            <div className="row">
              <button onClick={() => act('PUT', '/api/admin/settings/signups-open', { on: !o.settings.signupsOpen },
                o.settings.signupsOpen ? 'Signups closed. People with an account can still sign in.' : 'Signups open.')}
                title="Whether people without an account can make one. You can always sign in.">
                {o.settings.signupsOpen ? 'Close signups' : 'Open signups'}
              </button>
              <button onClick={load}>Refresh</button>
            </div>
          </div>
          {!o.settings.signupsOpen && <p className="note">Signups are closed: only people who already have an account can sign in.</p>}
          <Figs items={[
            [t.users, 'accounts'],
            [t.joinedThisWeek, 'signed up this week'],
            [t.activeThisWeek, 'active this week'],
            [mb(t.photoBytes), 'of photos stored'],
          ]} />
        </div>
      </section>
      <section className="band">
        <div className="wrap admin">
          {o.reports.length > 0 && (
            <div className="wide">
              <h2>Reports <span className="badge">{o.reports.length}</span></h2>
              <ul className="reports">
                {o.reports.map((r) => (
                  <li key={r.id}>
                    <div>
                      <b>{r.owner || '(no name)'}</b>'s lab{' '}
                      {r.handle && (r.publicNow ? <a href={`/u/${r.handle}`} target="_blank" rel="noreferrer">/u/{r.handle}</a> : <span className="mut">(not public now)</span>)}
                      <p>{r.reason}</p>
                      <small className="mut">From {r.reporter || 'someone signed out'}, {ago(r.at)}</small>
                    </div>
                    <div className="row">
                      <button className="small" onClick={() => act('POST', `/api/admin/reports/${r.id}/resolve`, { action: 'dismiss' }, 'Dismissed.')}>Dismiss</button>
                      <button className="small" onClick={() => act('POST', `/api/admin/reports/${r.id}/resolve`, { action: 'hide' }, 'Public link turned off, and kept off.')}>Turn off their link</button>
                      {r.ownerId !== me && <button className="small danger" onClick={() => act('POST', `/api/admin/reports/${r.id}/resolve`, { action: 'suspend' }, 'Suspended.')}>Suspend owner</button>}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <h2>Accounts</h2>
            <div className="scroll">
              <table className="stack xt">
                <thead>
                  <tr><th>Account</th><th>Signed up</th><th>Last signed in</th><th>Last change</th><th className="num">Grows</th><th className="num">Plants</th><th className="num">Log</th><th className="num">Photos</th><th><span className="sr">Actions</span></th></tr>
                </thead>
                <tbody>
                  {o.users.map((u) => (
                    <tr key={u.id}>
                      <td data-l="Account">
                        <b>{u.name || '(no name)'}</b>{u.admin && <span className="pill tagpill">Admin</span>}
                        {u.suspendedAt && <span className="pill tagpill warnpill" title={u.suspendedReason || ''}>Suspended</span>}
                        {u.publicBlocked && <span className="pill tagpill warnpill">Link off</span>}
                        <small>{[u.email || 'no verified email', u.signsInWith.map((p) => PROVIDERS[p] || p).join(', ')].join(' · ')}</small>
                        {u.publicLab && u.handle && !u.suspendedAt && <small><a href={`/u/${u.handle}`} target="_blank" rel="noreferrer">/u/{u.handle}</a></small>}
                        {u.suspendedAt && <small>Suspended {ago(u.suspendedAt)}{u.suspendedReason && `: ${u.suspendedReason}`}</small>}
                      </td>
                      <td data-l="Signed up" title={new Date(u.joined).toLocaleString()}>{ago(u.joined)}</td>
                      <td data-l="Last signed in" title={u.lastSignIn ? new Date(u.lastSignIn).toLocaleString() : ''}>{ago(u.lastSignIn)}</td>
                      <td data-l="Last change" title={u.lastActive ? new Date(u.lastActive).toLocaleString() : ''}>{ago(u.lastActive)}</td>
                      <td data-l="Grows" className="num">{u.grows}</td>
                      <td data-l="Plants" className="num">{u.plants}</td>
                      <td data-l="Log" className="num">{u.observations}</td>
                      <td data-l="Photos" className="num">{u.photos}{u.photos > 0 && <small>{mb(u.photoBytes)}</small>}</td>
                      <td>
                        <Menu label={`Actions for ${label(u)}`} items={[
                          u.id !== me && (u.suspendedAt
                            ? { label: 'Lift suspension', onClick: () => act('POST', `/api/admin/users/${u.id}/unsuspend`, {}, `${label(u)} can sign in again.`) }
                            : { label: 'Suspend…', onClick: () => setAsk({ kind: 'suspend', user: u }) }),
                          u.publicBlocked
                            ? { label: 'Let them share again', onClick: () => act('PUT', `/api/admin/users/${u.id}/public-blocked`, { on: false }, `${label(u)} can make their lab public again.`) }
                            : { label: 'Turn off their public link', onClick: () => act('PUT', `/api/admin/users/${u.id}/public-blocked`, { on: true }, 'Public link turned off, and kept off.') },
                          u.admin
                            ? u.id !== me && { label: 'Remove admin', onClick: () => act('PUT', `/api/admin/users/${u.id}/admin`, { on: false }, `${label(u)} is no longer an admin.`) }
                            : { label: 'Make admin', onClick: () => act('PUT', `/api/admin/users/${u.id}/admin`, { on: true }, `${label(u)} is now an admin.`) },
                          u.id !== me && { label: 'Delete account…', danger: true, onClick: () => setAsk({ kind: 'delete', user: u }) },
                        ]} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div>
            <h2>Recent activity</h2>
            <p className="mut">The last 30 days. Things done within the same hour are counted together.</p>
            {o.activity.length ? (
              <ul className="feed">
                {o.activity.map((a, i) => (
                  <li key={i}>
                    <span><b>{a.user || '(no name)'}</b> {(DID[a.kind] || (() => a.kind))(a.count)}</span>
                    <time dateTime={a.at} title={new Date(a.at).toLocaleString()}>{ago(a.at)}</time>
                  </li>
                ))}
              </ul>
            ) : <p className="mut">Nothing in the last 30 days.</p>}
          </div>
          <div className="wide">
            <h2>Admin log</h2>
            <p className="mut">What admins have done, newest first. Kept when an account is deleted.</p>
            {o.log.length ? (
              <ul className="feed">
                {o.log.map((l, i) => (
                  <li key={i}>
                    <span><b>{l.admin}</b> {(DONE[l.action] || (() => l.action))(l.target || 'an account')}{l.detail && <span className="mut">: {l.detail}</span>}</span>
                    <time dateTime={l.at} title={new Date(l.at).toLocaleString()}>{ago(l.at)}</time>
                  </li>
                ))}
              </ul>
            ) : <p className="mut">Nothing yet.</p>}
          </div>
        </div>
      </section>
      {ask?.kind === 'suspend' && <SuspendDialog user={ask.user} onClose={() => setAsk(null)}
        onSuspend={(reason) => act('POST', `/api/admin/users/${ask.user.id}/suspend`, { reason }, `${label(ask.user)} is suspended and signed out.`)} />}
      {ask?.kind === 'delete' && <DeleteDialog user={ask.user} onClose={() => setAsk(null)}
        onDelete={() => act('DELETE', `/api/admin/users/${ask.user.id}`, undefined, `${label(ask.user)}'s account and lab are deleted.`)} />}
    </div>
  );
}

function SuspendDialog({ user, onClose, onSuspend }: { user: UserRow; onClose: () => void; onSuspend: (reason: string) => Promise<void> }) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    await onSuspend(reason.trim());
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <form onSubmit={submit}>
        <h2>Suspend {label(user)}?</h2>
        <p className="mut">They're signed out everywhere at once and can't sign in. Their public link stops working. Their lab is kept,
          and lifting the suspension gives it all back.</p>
        <label>Why<textarea required rows={2} maxLength={500} value={reason} onChange={(ev) => setReason(ev.target.value)}
          placeholder="For the admin log. They don't see it." /></label>
        <footer>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="pri danger-bg" type="submit" disabled={busy || !reason.trim()}>Suspend</button>
        </footer>
      </form>
    </Modal>
  );
}

function DeleteDialog({ user, onClose, onDelete }: { user: UserRow; onClose: () => void; onDelete: () => Promise<void> }) {
  const word = user.email || user.name;
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    await onDelete();
    onClose();
  };
  return (
    <Modal onClose={onClose}>
      <form onSubmit={submit}>
        <h2>Delete {label(user)}'s account?</h2>
        <p className="mut">Deletes the account and everything in the lab: {plural(user.grows, 'grow')}, {plural(user.plants, 'plant')},
          {' '}{plural(user.observations, 'log entry', 'log entries')} and {plural(user.photos, 'photo')}. There's no undo, and they get no copy.
          Suspending keeps everything, if you're not sure.</p>
        <label>Type <b>{word}</b> to confirm<input value={typed} onChange={(ev) => setTyped(ev.target.value)} autoComplete="off" /></label>
        <footer>
          <button type="button" onClick={onClose}>Cancel</button>
          <button className="pri danger-bg" type="submit" disabled={busy || typed.trim() !== word}>Delete account and lab</button>
        </footer>
      </form>
    </Modal>
  );
}
