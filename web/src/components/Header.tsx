import type { CSSProperties } from 'react';
import { dueNow, openDialog, signIn, st, type View } from '../lib/store';

function syncState() {
  if (st.inflight) return { text: 'Saving', color: '#f0c64a' };
  if (st.live) return { text: 'Live', color: '#c4ef4f' };
  if (st.everLive) return { text: 'Reconnecting', color: '#ff8a80' };
  return { text: 'Connecting', color: '#b5cbbb' };
}

export function Header({ view, cur }: { view: View; cur: string | null }) {
  const sync = syncState();
  const nav: [string, View, string][] = [['#', 'exps', 'Grows'], ['#calendar', 'cal', 'Calendar'], ['#inventory', 'stock', 'Inventory'], ['#plants', 'plants', 'Plants'], ['#seeds', 'seeds', 'Seeds']];
  const due = st.canEdit ? dueNow() : 0;
  return (
    <header className="top">
      <a className="brand" href="#" aria-label="Seed & Flask: all grows">
        {/* a flask of agar with a seedling growing in it */}
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M12.5 3.5h7M13.5 3.5v8.5L6.6 24.4a2.8 2.8 0 0 0 2.5 4.1h13.8a2.8 2.8 0 0 0 2.5-4.1L18.5 12V3.5"
            fill="none" stroke="#f2f7ef" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.7 22.6h14.6l1.5 2.8a1.5 1.5 0 0 1-1.3 2.2H8.5a1.5 1.5 0 0 1-1.3-2.2Z" fill="#8fc23a" />
          <path d="M16 22.6v-6.2" stroke="#c4ef4f" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M16 17.9c0-2.7-1.9-4.5-4.6-4.5 0 2.7 1.9 4.5 4.6 4.5Z" fill="#c4ef4f" />
          <path d="M16 19.5c0-2.9 2-4.8 4.9-4.8 0 2.9-2 4.8-4.9 4.8Z" fill="#c4ef4f" />
        </svg>
        Seed &amp; Flask
      </a>
      <nav className="nav" aria-label="Sections">
        {nav.map(([href, v, label]) => (
          <a key={v} href={href} aria-current={view === v ? 'page' : undefined}>
            {label}
            {v === 'cal' && due > 0 && <span className="badge" aria-label={`${due} due`}>{due}</span>}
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
