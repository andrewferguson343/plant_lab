import type { CSSProperties } from 'react';
import { openDialog, signIn, st, type View } from '../lib/store';

function syncState() {
  if (st.inflight) return { text: 'Saving', color: '#f0c64a' };
  if (st.live) return { text: 'Live', color: '#c4ef4f' };
  if (st.everLive) return { text: 'Reconnecting', color: '#ff8a80' };
  return { text: 'Connecting', color: '#b5cbbb' };
}

export function Header({ view, cur }: { view: View; cur: string | null }) {
  const sync = syncState();
  const nav: [string, View, string][] = [['#', 'exps', 'Grows'], ['#seeds', 'seeds', 'Seeds'], ['#plants', 'plants', 'Plants']];
  return (
    <header className="top">
      <a className="brand" href="#" aria-label="Plant lab: all grows">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M16 29V15" stroke="#c4ef4f" strokeWidth="2.6" strokeLinecap="round" fill="none" />
          <path d="M16 16C16 9 11 5 4 5c0 7 5 11 12 11Z" fill="#c4ef4f" />
          <path d="M16 19c0-6 4-10 12-10 0 6-5 10-12 10Z" fill="#8fc23a" />
        </svg>
        Plant lab
      </a>
      <nav className="nav" aria-label="Sections">
        {nav.map(([href, v, label]) => (
          <a key={v} href={href} aria-current={view === v ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <span className="grow" />
      <span className="sync" style={{ '--sc': sync.color } as CSSProperties}>
        {sync.text}
      </span>
      {cur && <button className="ghost" onClick={() => openDialog({ type: 'export' })}>Export</button>}
      {cur && st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'exp' })}>New grow</button>}
      {st.canSignIn && <button className="ghost" onClick={signIn}>Sign in</button>}
    </header>
  );
}
