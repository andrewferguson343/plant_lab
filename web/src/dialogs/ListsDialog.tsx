import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, errText } from '../lib/api';
import { closeDialog, loadSuggestions, toast, type Dialog } from '../lib/store';
import { Modal, Tabs } from '../components/ui';

type Kind = 'media' | 'pretreatments' | 'suppliers' | 'origins' | 'locations' | 'storage';

interface PickList {
  kept: string[];
  hidden: string[];
  /** In what you've entered, and neither kept nor hidden. */
  entered: string[];
  /** Common values not already anywhere above. */
  starters: string[];
}

const KINDS: [Kind, string, string, string][] = [
  ['media', 'Media', 'Add a medium', 'Planting medium, on a group.'],
  ['pretreatments', 'Treatments', 'Add a treatment', 'Pretreatment or rooting treatment, on a group.'],
  ['suppliers', 'Seed suppliers', 'Add a supplier', 'Supplier or where from, on a seed lot.'],
  ['origins', 'Plant sources', 'Add a source', 'Came from, on a plant.'],
  ['locations', 'Locations', 'Add a location', 'Location, on groups, plants and inventory.'],
  ['storage', 'Seed storage', 'Add a storage spot', 'Storage, on a seed lot.'],
];

const fold = (v: string) => v.trim().toLowerCase();
const without = (list: string[], v: string) => list.filter((x) => fold(x) !== fold(v));

/** Values kept on hand for the free-text fields, offered first as you type. Every change saves at once. */
export function ListsDialog({ d }: { d: Extract<Dialog, { type: 'lists' }> }) {
  const close = () => closeDialog(d);
  const [lists, setLists] = useState<Record<Kind, PickList> | null>(null);
  const [kind, setKind] = useState<Kind>(d.kind || 'media');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const seq = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<Record<Kind, PickList>>('GET', '/api/lists').then(setLists, (e) => setErr(errText(e).replace("Couldn't save", "Couldn't load")));
  }, []);

  if (!lists) {
    return (
      <Modal onClose={close}>
        <div className="dbody">
          <h2>Lists</h2>
          <p className={err ? 'err' : 'mut'}>{err || 'Loading…'}</p>
          <footer><button type="button" onClick={close}>Close</button></footer>
        </div>
      </Modal>
    );
  }

  const l = lists[kind];
  const [, , addLabel, where] = KINDS.find(([k]) => k === kind)!;

  /** Shows the change now and saves it; the server's answer wins unless a newer change is on its way. */
  const change = (k: Kind, kept: string[], hidden: string[]) => {
    const was = lists[k];
    const gone = new Set([...kept, ...hidden].map(fold));
    // values taken off a list may reappear under entered or starters: the server's answer says
    setLists({ ...lists, [k]: { kept, hidden, entered: was.entered.filter((v) => !gone.has(fold(v))), starters: was.starters.filter((v) => !gone.has(fold(v))) } });
    setErr('');
    const n = ++seq.current;
    queue.current = queue.current.then(() =>
      api<PickList>('PUT', `/api/lists/${k}`, JSON.stringify({ kept, hidden }), { 'Content-Type': 'application/json' }).then(
        (saved) => {
          if (n === seq.current) {
            setLists((cur) => (cur ? { ...cur, [k]: saved } : cur));
            loadSuggestions();
          }
        },
        (e) => {
          setErr(errText(e));
          if (n === seq.current) setLists((cur) => (cur ? { ...cur, [k]: was } : cur));
        },
      ),
    );
  };

  const keep = (v: string) => change(kind, [...without(l.kept, v), v.trim()], without(l.hidden, v));
  const hide = (v: string) => change(kind, without(l.kept, v), [...without(l.hidden, v), v]);
  const unhide = (v: string) => change(kind, l.kept, without(l.hidden, v));
  const remove = (v: string) => change(kind, without(l.kept, v), l.hidden);
  const move = (i: number, by: number) => {
    const next = [...l.kept];
    const [v] = next.splice(i, 1);
    next.splice(i + by, 0, v);
    change(kind, next, l.hidden);
  };

  const add = (ev: FormEvent) => {
    ev.preventDefault();
    const vals = text.split(/\r?\n|;/).map((v) => v.trim()).filter(Boolean);
    if (!vals.length) return;
    const tooLong = vals.find((v) => v.length > 300);
    if (tooLong) {
      setErr('Values are up to 300 characters.');
      return;
    }
    const kept = [...l.kept];
    for (const v of vals) if (!kept.some((x) => fold(x) === fold(v))) kept.push(v);
    const added = kept.length - l.kept.length;
    change(kind, kept, l.hidden.filter((h) => !vals.some((v) => fold(v) === fold(h))));
    setText('');
    if (!added) toast('Already on the list.');
    input.current?.focus();
  };

  return (
    <Modal onClose={close}>
      <div className="dbody lists">
        <h2>Lists</h2>
        <p className="mut">Values you use a lot, offered first when you type in these fields.</p>
        <Tabs label="Lists" defs={KINDS.map(([k, name]) => [k, name])} counts={Object.fromEntries(KINDS.map(([k]) => [k, lists[k].kept.length]))}
          value={kind} onChange={(k) => { setKind(k as Kind); setText(''); }} />
        <p className="hint">{where}</p>

        <form className="addrow" onSubmit={add}>
          <input ref={input} aria-label={addLabel} placeholder={addLabel} maxLength={2000} value={text} onChange={(ev) => setText(ev.target.value)}
            onPaste={(ev) => {
              const t = ev.clipboardData.getData('text');
              if (/\n/.test(t.trim())) {
                ev.preventDefault();
                setText((cur) => [cur, t].filter(Boolean).join('\n').split(/\r?\n/).map((v) => v.trim()).filter(Boolean).join('; '));
              }
            }} />
          <button type="submit" className="pri" disabled={!text.trim()}>Add</button>
        </form>
        {err && <p className="err" role="alert">{err}</p>}

        {l.kept.length ? (
          <ol className="plist" aria-label="Your list">
            {l.kept.map((v, i) => (
              <li key={fold(v)}>
                <span>{v}</span>
                <button type="button" className="ghost small" aria-label={`Move ${v} up`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                <button type="button" className="ghost small" aria-label={`Move ${v} down`} disabled={i === l.kept.length - 1} onClick={() => move(i, 1)}>↓</button>
                <button type="button" className="ghost small" aria-label={`Remove ${v}`} title="Remove from the list" onClick={() => remove(v)}>×</button>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mut empty-list">Nothing here yet. Until you add some, the field offers what you've typed before{l.starters.length ? ' and a few common ones' : ''}.</p>
        )}
        <p className="hint">Separate several with ; or paste one per line. Removing a value here never changes what you've already recorded.</p>

        {l.entered.length > 0 && (
          <section>
            <h3>From what you've entered</h3>
            <p className="hint">Tap to keep one on the list. Hide typos and one-offs so they stop being suggested.</p>
            <ul className="pchips">
              {l.entered.map((v) => (
                <li key={fold(v)}>
                  <button type="button" className="keep" onClick={() => keep(v)} aria-label={`Keep ${v}`}>+ {v}</button>
                  <button type="button" className="hide" onClick={() => hide(v)} aria-label={`Hide ${v} from suggestions`} title="Stop suggesting this">Hide</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {l.starters.length > 0 && (
          <section>
            <h3>Common ones</h3>
            <ul className="pchips">
              {l.starters.map((v) => (
                <li key={fold(v)}><button type="button" className="keep" onClick={() => keep(v)} aria-label={`Keep ${v}`}>+ {v}</button></li>
              ))}
            </ul>
          </section>
        )}

        {l.hidden.length > 0 && (
          <section>
            <h3>Hidden from suggestions</h3>
            <ul className="pchips">
              {l.hidden.map((v) => (
                <li key={fold(v)} className="off">
                  <span>{v}</span>
                  <button type="button" className="hide" onClick={() => unhide(v)} aria-label={`Suggest ${v} again`}>Show</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer>
          <button type="button" className="pri" onClick={close}>Done</button>
        </footer>
      </div>
    </Modal>
  );
}
