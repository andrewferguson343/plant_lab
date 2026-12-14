import { useEffect, useRef, useState, type ReactNode } from 'react';
import { picks, S } from '../lib/store';
import { expName, fmtQty, GONE, isMother, lotName } from '../lib/selectors';
import type { Par } from '../lib/types';

/** A native modal <dialog>: open while mounted. Esc, the backdrop and Cancel all call onClose. */
export function Modal({ onClose, children, id }: { onClose: () => void; children: ReactNode; id?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const d = ref.current!;
    const h = () => onCloseRef.current();
    d.addEventListener('close', h);
    if (!d.open) d.showModal();
    return () => {
      d.removeEventListener('close', h);
      if (d.open) d.close();
    };
  }, []);
  return (
    <dialog ref={ref} id={id} onClick={(e) => e.target === ref.current && ref.current.close()}>
      {children}
    </dialog>
  );
}

export function Figs({ items }: { items: [ReactNode, ReactNode][] }) {
  return (
    <div className="figs">
      {items.map(([v, l], i) => (
        <div className="fig" key={i}>
          <b>{v}</b>
          <span>{l}</span>
        </div>
      ))}
    </div>
  );
}

export function Tabs({ defs, counts, value, onChange, label }: {
  defs: [string, string][];
  counts: Record<string, number>;
  value: string;
  onChange: (k: string) => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {defs.map(([k, l]) => (
        <button key={k} role="tab" aria-selected={value === k} onClick={() => onChange(k)}>
          {l}
          <span>{counts[k] || 0}</span>
        </button>
      ))}
    </div>
  );
}

export interface TableState {
  status: string;
  q: string;
  sort: string;
  dir: number;
}

/** Filter, search and sort state for a table, remembered across visits. */
export function useViewState(key: string, def: TableState) {
  const [s, setS] = useState<TableState>(() => {
    try {
      return { ...def, ...JSON.parse(localStorage.getItem(key) || '{}') };
    } catch {
      return def;
    }
  });
  const set = (p: Partial<TableState>) =>
    setS((o) => {
      const n = { ...o, ...p };
      try {
        localStorage.setItem(key, JSON.stringify(n));
      } catch {
        /* private mode */
      }
      return n;
    });
  /** Clicking the sorted column flips it; a new column starts ascending if it is in ascKeys. */
  const sortBy = (k: string, ascKeys: string[]) => set(s.sort === k ? { dir: -s.dir } : { sort: k, dir: ascKeys.includes(k) ? 1 : -1 });
  return [s, set, sortBy] as const;
}

export function SortTh({ k, label, state, onSort }: { k: string; label: string; state: TableState; onSort: (k: string) => void }) {
  const sorted = state.sort === k ? (state.dir > 0 ? 'ascending' : 'descending') : undefined;
  return (
    <th aria-sort={sorted}>
      <button className="sort" onClick={() => onSort(k)}>
        {label}
      </button>
    </th>
  );
}

export function Gate({ msg }: { msg: string }) {
  return (
    <section className="band dark gate">
      <div className="wrap">
        <p className="mut">{msg}</p>
      </div>
    </section>
  );
}

/** Options for a seed-lot picker: active lots, plus the current one even if archived or gone. required: no "none" choice. */
export function LotOptions({ current, label, required }: { current: string | null; label?: string; required?: boolean }) {
  const ls = [...S.lot.values()].filter((l) => !l.archived || l.id === current).sort((a, b) => lotName(a).localeCompare(lotName(b)));
  return (
    <>
      {required ? <option value="" disabled>Pick a seed lot</option> : <option value="">Not from inventory</option>}
      {ls.map((l) => (
        <option key={l.id} value={l.id}>
          {`${lotName(l)}${l.code ? ` (lot ${l.code})` : ''} · ${fmtQty(l.onHand, l.unit)} left`}
        </option>
      ))}
      {current && !S.lot.has(current) && <option value={current}>{label || 'Linked seed lot'}</option>}
    </>
  );
}

export function PlantPicks() {
  return (
    <datalist id="plantPicks">
      {[...picks.keys()].map((l) => (
        <option key={l} value={l} />
      ))}
    </datalist>
  );
}

/** Living tracked plants for a mother field, mothers first: datalist id "motherPicks". */
export function MotherPicks() {
  const opts = [...picks.entries()].filter(([, p]) => !GONE.has(p.status))
    .sort(([a, pa], [b, pb]) => Number(isMother(pb)) - Number(isMother(pa)) || a.localeCompare(b, undefined, { numeric: true }));
  return (
    <datalist id="motherPicks">
      {opts.map(([label, p]) => <option key={label} value={label}>{isMother(p) ? 'Mother plant' : ''}</option>)}
    </datalist>
  );
}

export function ParLink({ p }: { p: Par }) {
  if (!p) return <span className="mut">unknown</span>;
  if (p.plant && p.exp)
    return (
      <a href={`#e-${p.exp}`} title={expName(p.exp)}>
        {p.tag || p.name}
      </a>
    );
  return <>{p.name}</>;
}

/** Number box with − and + buttons; an empty box steps from the placeholder (the last count). */
export function Stepper({ label, value, placeholder, onChange }: { label: string; value: string; placeholder: string; onChange: (v: string) => void }) {
  const step = (d: number) => {
    const base = value === '' ? Number(placeholder || 0) : Number(value);
    onChange(String(Math.max(0, base + d)));
  };
  return (
    <label>
      {label}
      <span className="step">
        <button type="button" aria-label="One less" onClick={() => step(-1)}>−</button>
        <input type="number" min={0} inputMode="numeric" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
        <button type="button" aria-label="One more" onClick={() => step(1)}>+</button>
      </span>
    </label>
  );
}
