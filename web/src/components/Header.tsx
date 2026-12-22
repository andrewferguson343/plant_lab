import type { CSSProperties, ReactNode } from 'react';
import { dueNow, openDialog, signOut, st, type View } from '../lib/store';
import { Menu } from './Inline';

function syncState() {
  if (st.inflight) return { text: 'Saving', color: '#f0c64a' };
  if (st.live) return { text: 'Live', color: '#c4ef4f' };
  if (st.everLive) return { text: 'Reconnecting', color: '#ff8a80' };
  return { text: 'Connecting', color: '#b5cbbb' };
}

/** Icons for the bottom tab bar on phones (24×24, stroked in the text colour). */
const ICON: Record<string, ReactNode> = {
  exps: <><path d="M12 21v-8" /><path d="M12 13c0-3.6-2.5-6-6-6 0 3.5 2.4 6 6 6Z" /><path d="M12 11c0-3.9 2.7-6.5 6.5-6.5 0 3.9-2.6 6.5-6.5 6.5Z" /></>,
  cal: <><rect x="3.5" y="5" width="17" height="15.5" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></>,
  stock: <><path d="M3.5 8 12 3.5 20.5 8v8L12 20.5 3.5 16Z" /><path d="M3.5 8 12 12.5 20.5 8M12 12.5v8" /></>,
  plants: <><path d="M7 14h10l-1.2 6.5H8.2Z" /><path d="M12 14V9.5" /><path d="M12 10.5c0-2.8-2-4.8-4.8-4.8 0 2.8 2 4.8 4.8 4.8Z" /><path d="M12 9.5c0-2.8 2-4.8 4.8-4.8 0 2.8-2 4.8-4.8 4.8Z" /></>,
  seeds: <><path d="M12 3c4 3 6.5 7 6.5 10.5a6.5 6.5 0 0 1-13 0C5.5 10 8 6 12 3Z" /><path d="M12 9.5v8" /></>,
};

/** The logo and name, linking to all grows. */
export function Brand() {
  return (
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
  );
}

export function Header({ view, cur }: { view: View; cur: string | null }) {
  const sync = syncState();
  const nav = ([['#', 'exps', 'Grows'], ['#calendar', 'cal', 'Calendar'], ['#inventory', 'stock', 'Inventory'], ['#plants', 'plants', 'Plants'], ['#seeds', 'seeds', 'Seeds']] as [string, View, string][])
    .filter(([, v]) => !(st.pub && v === 'cal'));
  const due = st.canEdit ? dueNow() : 0;
  return (
    <header className="top">
      <Brand />
      <nav className="nav" aria-label="Sections">
        {nav.map(([href, v, label]) => (
          <a key={v} href={href} aria-current={view === v ? 'page' : undefined}>
            <svg className="ni" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ICON[v]}</svg>
            <span className="nl">{label}</span>
            {v === 'cal' && due > 0 && <span className="badge" aria-label={`${due} due`}>{due}</span>}
          </a>
        ))}
      </nav>
      <span className="grow" />
      {st.pub ? (
        <span className="publab" title="Shared lab, read-only">{st.pub.name || st.pub.handle}'s lab</span>
      ) : (
        <span className="sync" title={sync.text} style={{ '--sc': sync.color } as CSSProperties}>
          <span className="synct">{sync.text}</span>
        </span>
      )}
      {cur && <button className="ghost" aria-label="Export" onClick={() => openDialog({ type: 'export' })}>
        <svg className="bi" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>
        <span className="long">Export</span>
      </button>}
      {cur && st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'exp' })}><span className="long">New grow</span><span className="short">+ New</span></button>}
      {st.user && (
        <Menu className="ghost acct" label="Account" text={(st.user.name || st.user.email || '?').trim().charAt(0).toUpperCase()}
          items={[
            { label: 'Account and sharing', onClick: () => openDialog({ type: 'account' }) },
            { label: 'Theme', onClick: () => openDialog({ type: 'theme' }) },
            { label: 'Download my data', href: '/api/account/export' },
            { label: `Sign out ${st.user.name || st.user.email}`, onClick: signOut },
          ]} />
      )}
      {st.pub && <a className="btn ghost yours" href="/">Your lab</a>}
    </header>
  );
}
