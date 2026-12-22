import { closeDialog, setTheme, theme, THEMES, useStore, type Dialog } from '../lib/store';
import { Modal } from '../components/ui';

/** Picks a theme for this device; it applies as soon as it's clicked. */
export function ThemeDialog({ d }: { d: Extract<Dialog, { type: 'theme' }> }) {
  useStore();
  const close = () => closeDialog(d);
  return (
    <Modal onClose={close}>
      <div className="dbody">
        <h2>Theme</h2>
        <p className="mut">For this device. System follows its light or dark setting.</p>
        <div className="themes" role="group" aria-label="Themes">
          {THEMES.map((t) => (
            <button key={t.id} type="button" aria-pressed={theme === t.id} onClick={() => setTheme(t.id)}>
              <span className="swatch" aria-hidden="true">
                <i style={{ background: t.band }} />
                <span style={{ background: t.bg }}>
                  <b style={{ background: t.leaf }} />
                  {t.dots.map((c) => <b key={c} style={{ background: c }} />)}
                </span>
              </span>
              {t.name}
            </button>
          ))}
        </div>
        <footer>
          <button type="button" className="pri" onClick={close}>Done</button>
        </footer>
      </div>
    </Modal>
  );
}
