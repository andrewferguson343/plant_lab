import { useEffect, useState } from 'react';
import { api, errText } from '../lib/api';
import { plural } from '../lib/util';
import { Figs, Gate } from './ui';

type Totals = { users: number; joinedThisWeek: number; activeThisWeek: number; publicLabs: number; grows: number; plants: number; observations: number; photos: number; photoBytes: number };
type UserRow = {
  id: string; name: string; email: string | null; handle: string | null; publicLab: boolean; admin: boolean; signsInWith: string[];
  joined: string; lastSignIn: string | null; lastActive: string | null; grows: number; plants: number; observations: number; photos: number; photoBytes: number;
};
type Activity = { userId: string; user: string; kind: string; count: number; at: string };
type Overview = { totals: Totals; users: UserRow[]; activity: Activity[] };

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
  const load = () => api<Overview>('GET', '/api/admin').then((x) => { setO(x); setErr(''); }, (e) => setErr(errText(e)));
  useEffect(() => { load(); }, []);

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
            <button onClick={load}>Refresh</button>
          </div>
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
          <div>
            <h2>Accounts</h2>
            <div className="scroll">
              <table className="stack xt">
                <thead>
                  <tr><th>Account</th><th>Signed up</th><th>Last signed in</th><th>Last change</th><th className="num">Grows</th><th className="num">Plants</th><th className="num">Log</th><th className="num">Photos</th></tr>
                </thead>
                <tbody>
                  {o.users.map((u) => (
                    <tr key={u.id}>
                      <td data-l="Account">
                        <b>{u.name || '(no name)'}</b>{u.admin && <span className="pill tagpill">Admin</span>}
                        <small>{[u.email || 'no verified email', u.signsInWith.map((p) => PROVIDERS[p] || p).join(', ')].join(' · ')}</small>
                        {u.publicLab && u.handle && <small><a href={`/u/${u.handle}`} target="_blank" rel="noreferrer">/u/{u.handle}</a></small>}
                      </td>
                      <td data-l="Signed up" title={new Date(u.joined).toLocaleString()}>{ago(u.joined)}</td>
                      <td data-l="Last signed in" title={u.lastSignIn ? new Date(u.lastSignIn).toLocaleString() : ''}>{ago(u.lastSignIn)}</td>
                      <td data-l="Last change" title={u.lastActive ? new Date(u.lastActive).toLocaleString() : ''}>{ago(u.lastActive)}</td>
                      <td data-l="Grows" className="num">{u.grows}</td>
                      <td data-l="Plants" className="num">{u.plants}</td>
                      <td data-l="Log" className="num">{u.observations}</td>
                      <td data-l="Photos" className="num">{u.photos}{u.photos > 0 && <small>{mb(u.photoBytes)}</small>}</td>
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
        </div>
      </section>
    </div>
  );
}
