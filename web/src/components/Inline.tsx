import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

/**
 * A small form that edits one detail in place, instead of in a modal. It focuses its first field, Esc cancels,
 * and onSave can return a message to keep it open with that error.
 */
export function EdForm({ title, onCancel, onSave, children, extra }: {
  title?: string;
  onCancel: () => void;
  onSave: () => string | void;
  children: ReactNode;
  /** More buttons, after Save and Cancel (e.g. a "Clear"). */
  extra?: ReactNode;
}) {
  const ref = useRef<HTMLFormElement>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('input:not([type=hidden]):not([type=radio]):not([type=checkbox]),select,textarea')?.focus();
  }, []);
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const m = onSave();
    if (m) setErr(m);
  };
  return (
    <form ref={ref} className="ied" onSubmit={submit}
      onKeyDown={(ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          ev.stopPropagation();
          onCancel();
        }
        // Enter adds a line in a text box; Ctrl+Enter (or ⌘+Enter) saves, and so does plain Enter in a one-line one
        const t = ev.target as HTMLElement;
        if (ev.key === 'Enter' && t.tagName === 'TEXTAREA' && (ev.ctrlKey || ev.metaKey || (t.dataset.oneline != null && !ev.shiftKey))) {
          ev.preventDefault();
          ref.current?.requestSubmit();
        }
      }}>
      {title && <p className="iedh">{title}</p>}
      {children}
      {err && <p className="err">{err}</p>}
      <div className="row">
        <button className="small pri" type="submit">Save</button>
        <button className="small" type="button" onClick={onCancel}>Cancel</button>
        {extra}
      </div>
    </form>
  );
}

/** A value that turns into its editor when clicked, if it can be edited. */
export function Val({ can, onEdit, children, title }: { can: boolean; onEdit: () => void; children: ReactNode; title?: string }) {
  if (!can) return <>{children}</>;
  return (
    <button type="button" className="val" title={title || 'Click to edit'} onClick={onEdit}>
      {children}
    </button>
  );
}

/** "+ Field" links for the details not filled in yet. */
export function Adds({ items, onAdd }: { items: [string, string][]; onAdd: (key: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="adds">
      {items.map(([k, label]) => (
        <button key={k} type="button" onClick={() => onAdd(k)}>+ {label}</button>
      ))}
    </div>
  );
}

export interface MenuItem {
  label: string;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
}

/** A "⋯" button that opens a short list of the less-used actions. Closes on a pick, a click outside or Esc. */
export function Menu({ items, label = 'More actions', text = '⋯', className = 'small ghost' }: {
  items: (MenuItem | false | null | undefined)[];
  label?: string;
  text?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const off = (ev: Event) => {
      if (!ref.current?.contains(ev.target as Node)) setOpen(false);
    };
    const esc = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      // Esc closes only the menu, not the dialog (or inline editor) it sits in
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(false);
      ref.current?.querySelector<HTMLButtonElement>('button')?.focus();
    };
    document.addEventListener('pointerdown', off);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('pointerdown', off);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  const list = items.filter(Boolean) as MenuItem[];
  if (!list.length) return null;
  return (
    <div className="menu" ref={ref}>
      <button type="button" className={className} aria-label={text === '⋯' ? label : undefined} aria-expanded={open}
        onClick={() => setOpen(!open)}>
        {text}
      </button>
      {open && (
        <ul>
          {list.map((it) => (
            <li key={it.label}>
              {it.href ? (
                <a href={it.href} onClick={() => setOpen(false)}>{it.label}</a>
              ) : (
                <button type="button" className={it.danger ? 'danger' : undefined} onClick={() => {
                  setOpen(false);
                  it.onClick?.();
                }}>
                  {it.label}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

