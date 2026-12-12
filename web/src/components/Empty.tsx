import { openDialog, st } from '../lib/store';

export function Empty() {
  return (
    <section className="band dark gate">
      <div className="wrap">
        <svg className="pot" viewBox="0 0 260 240" aria-hidden="true">
          <ellipse cx="130" cy="226" rx="92" ry="10" fill="#00000033" />
          <path d="M130 120C128 90 118 66 98 48" stroke="#8fc23a" strokeWidth="7" fill="none" strokeLinecap="round" />
          <path d="M130 128c2-40 16-64 40-80" stroke="#a6d640" strokeWidth="7" fill="none" strokeLinecap="round" />
          <path d="M98 48C80 52 58 46 46 26c22-8 44-6 52 22Z" fill="#c4ef4f" />
          <path d="M98 48C82 46 64 38 46 26" stroke="#8fc23a" strokeWidth="2" fill="none" />
          <path d="M170 48c4-22 26-34 52-30-4 24-28 36-52 30Z" fill="#a6d640" />
          <path d="M170 48c16-10 32-20 52-30" stroke="#7aa52e" strokeWidth="2" fill="none" />
          <path d="M58 128h144l-18 96H76Z" fill="#c4612f" />
          <path d="M150 128h52l-18 96h-46Z" fill="#a24c22" />
          <rect x="48" y="112" width="164" height="26" rx="5" fill="#d9733d" />
          <rect x="160" y="112" width="52" height="26" rx="5" fill="#b85a2a" />
          <rect x="48" y="112" width="164" height="5" rx="2.5" fill="#f09a63" />
          <ellipse cx="130" cy="116" rx="72" ry="6" fill="#3b2a1e" />
        </svg>
        <h1>{st.canEdit ? 'Start your first grow' : 'Nothing growing yet'}</h1>
        <p className="mut">
          Set up your plant groups, count what comes up, and Seed &amp; Flask charts germination for each group. Track a single grow or
          test several setups side by side. Everything syncs live across your devices.
        </p>
        <ol className="steps">
          <li>Grow</li>
          <li>Plant groups</li>
          <li>Log counts and conditions</li>
          <li>Chart germination</li>
        </ol>
        {st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'exp' })}>New grow</button>}
      </div>
    </section>
  );
}
