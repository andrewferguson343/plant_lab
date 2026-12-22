import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { api, errText, type ApiError } from '../lib/api';
import { closeDialog, convertShown, curId, fromC, put, S, setUnit, toC, unit, type Dialog } from '../lib/store';
import { col, envText, grpsOf, isCut, logsOf, plantsOf } from '../lib/selectors';
import type { Count, Env, Log } from '../lib/types';
import { fd, iv, num, stamp, today, uid } from '../lib/util';
import { Modal, Stepper } from '../components/ui';

interface NewFile {
  file: File;
  url: string;
}
/** Photos already uploaded by an earlier, failed save, so a retry doesn't upload them twice. */
const uploaded = new WeakMap<File, string>();

/**
 * Redraws every photo, at most 1600 px, which also drops its metadata: phone photos carry the GPS
 * position they were taken at, and the lab can be public. PNGs stay PNG (transparency), the rest become
 * JPEG. GIFs pass through untouched, since redrawing would keep only their first frame.
 */
async function shrink(file: File): Promise<Blob> {
  if (file.type === 'image/gif') return file;
  try {
    const bm = await createImageBitmap(file);
    const s = Math.min(1, 1600 / Math.max(bm.width, bm.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bm.width * s);
    c.height = Math.round(bm.height * s);
    c.getContext('2d')!.drawImage(bm, 0, 0, c.width, c.height);
    bm.close?.();
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode'))), type, 0.85));
  } catch {
    throw { status: 0, message: "This photo's format can't be read here. Try a JPEG or PNG." } satisfies ApiError;
  }
}

/** Latest totals per group from every other entry, shown as placeholders. */
function lastCounts(exp: string, skip?: string) {
  const m: Record<string, Count> = {};
  for (const l of logsOf(exp)) {
    if (l.id === skip) continue;
    for (const [gid, c] of Object.entries(l.counts || {})) m[gid] = { ...m[gid], ...(c.g != null && { g: c.g }), ...(c.a != null && { a: c.a }) };
  }
  return m;
}

export function LogDialog({ d }: { d: Extract<Dialog, { type: 'log' }> }) {
  const cur = curId()!;
  const edit = d.id ? S.log.get(d.id) ?? null : null;
  const l: Partial<Log> = edit || {};
  const all = grpsOf(cur), ps = plantsOf(cur);
  const [date, setDate] = useState(l.date || today());
  const [about, setAbout] = useState(() => {
    const a = d.about || (l.plant ? 'p:' + l.plant : l.grp ? 'g:' + l.grp : 'e');
    const known = a === 'e' || all.some((g) => 'g:' + g.id === a) || ps.some((p) => 'p:' + p.id === a);
    return known ? a : 'e';
  });
  const [counts, setCounts] = useState<Record<string, { g: string; a: string }>>(() =>
    Object.fromEntries(all.map((g) => [g.id, { g: iv(edit?.counts?.[g.id]?.g), a: iv(edit?.counts?.[g.id]?.a) }])));
  const v: Env = l.env || {};
  const [env, setEnv] = useState({ t: iv(v.t != null ? fromC(v.t) : null), rh: iv(v.rh), light: iv(v.light), moist: v.moist || '' });
  // conditions stay folded unless this entry has some; the last ones can be copied in with one tap
  const [envOpen, setEnvOpen] = useState(() => !!v && Object.keys(v).length > 0);
  const lastEnv = [...logsOf(cur)].reverse().find((x) => x.id !== edit?.id && x.env && Object.keys(x.env).length);
  const copyEnv = (x: Env) => {
    setEnv({ t: iv(x.t != null ? fromC(x.t) : null), rh: iv(x.rh), light: iv(x.light), moist: x.moist || '' });
    setEnvOpen(true);
  };
  const [note, setNote] = useState(l.note || '');
  const [keepPhotos, setKeepPhotos] = useState<string[]>([...(l.photos || [])]);
  const [newFiles, setNewFiles] = useState<NewFile[]>([]);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState<string | null>(null);
  const close = () => closeDialog(d);

  const filesRef = useRef(newFiles);
  filesRef.current = newFiles;
  useEffect(() => () => { for (const f of filesRef.current) URL.revokeObjectURL(f.url); }, []);

  let gs = all;
  if (about.startsWith('g:')) gs = all.filter((g) => g.id === about.slice(2));
  if (about.startsWith('p:')) {
    const p = S.plant.get(about.slice(2));
    gs = all.filter((g) => g.id === p?.grp);
  }
  const last = lastCounts(cur, edit?.id);

  const changeUnit = (u: 'F' | 'C') => {
    const t = num(env.t);
    if (t != null) setEnv({ ...env, t: String(convertShown(t, unit, u)) });
    setUnit(u);
  };

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    const fail = (m: string) => {
      setErr(m);
      setSaving(null);
    };
    const out: Record<string, Count> = {};
    for (const g of gs) {
      const gv = num(counts[g.id]?.g), av = num(counts[g.id]?.a);
      if ((gv != null && gv < 0) || (av != null && av < 0)) return fail('Counts cannot be negative.');
      if (gv != null || av != null) out[g.id] = { ...(gv != null && { g: gv }), ...(av != null && { a: av }) };
    }
    const e: Env = {};
    const t = num(env.t), rh = num(env.rh), li = num(env.light);
    if (t != null) e.t = toC(t)!;
    if (rh != null) e.rh = rh;
    if (li != null) e.light = li;
    if (env.moist) e.moist = env.moist;
    const n = note.trim();
    if (!Object.keys(out).length && !Object.keys(e).length && !n && !keepPhotos.length && !newFiles.length)
      return fail('Nothing to save yet. Add a count, a reading, a note or a photo.');
    if (!date) return fail('Pick a date.');
    setErr('');
    const ids = [...keepPhotos];
    for (let i = 0; i < newFiles.length; i++) {
      const f = newFiles[i].file;
      const done = uploaded.get(f);
      if (done) {
        ids.push(done);
        continue;
      }
      setSaving(`Uploading photo ${i + 1} of ${newFiles.length}`);
      try {
        const b = await shrink(f);
        const r = await api<{ id: string }>('POST', '/api/photos', b, { 'Content-Type': b.type || f.type || 'application/octet-stream' });
        uploaded.set(f, r.id);
        ids.push(r.id);
      } catch (x) {
        const ex = x as Partial<ApiError>;
        return fail(ex?.status === 413 ? 'That photo is too large (32 MB limit).' : ex?.message || "Couldn't upload a photo. Try again.");
      }
    }
    const doc: Log = {
      ...(edit ?? {}), id: edit?.id || uid(), exp: edit?.exp || cur, date,
      grp: about.startsWith('g:') ? about.slice(2) : null, plant: about.startsWith('p:') ? about.slice(2) : null,
      counts: out, env: e, note: n, photos: ids, createdAt: edit?.createdAt || stamp(), updatedAt: stamp(),
    };
    setSaving('Saving');
    try {
      await put('log', doc);
    } catch (x) {
      return fail(errText(x));
    }
    close();
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? 'Edit entry' : 'Log observation'}</h2>
        <div className="two">
          <label>Date<input type="date" required value={date} onChange={(ev) => setDate(ev.target.value)} /></label>
          <label>About
            <select value={about} onChange={(ev) => setAbout(ev.target.value)}>
              <option value="e">Whole grow</option>
              {all.map((g) => <option key={g.id} value={'g:' + g.id}>{g.name}</option>)}
              {ps.map((p) => <option key={p.id} value={'p:' + p.id}>Plant {p.tag}</option>)}
            </select>
          </label>
        </div>
        {all.length > 0 && (
          <fieldset>
            <legend>Counts</legend>
            <div style={{ display: 'grid', gap: 10 }}>
              {gs.length ? (
                <>
                  {gs.map((g) => {
                    const c = counts[g.id] || { g: '', a: '' }, L = last[g.id] || {};
                    const setC = (p: Partial<typeof c>) => setCounts((o) => ({ ...o, [g.id]: { ...c, ...p } }));
                    return (
                      <div key={g.id} className="crow" style={{ '--c': col(g) } as CSSProperties}>
                        <span className="cname"><i className="dot" />{g.name}{g.sown ? <small>{g.sown} {isCut(g) ? 'taken' : 'sown'}</small> : null}</span>
                        <Stepper label={isCut(g) ? 'Rooted' : 'Sprouted'} value={c.g} placeholder={iv(L.g)} onChange={(x) => setC({ g: x })} />
                        <Stepper label="Alive" value={c.a} placeholder={iv(L.a)} onChange={(x) => setC({ a: x })} />
                      </div>
                    );
                  })}
                  <p className="hint">Totals to date. Grey numbers are the last count; leave a box empty to skip it.</p>
                </>
              ) : <p className="hint">This plant has no group.</p>}
            </div>
          </fieldset>
        )}
        <label>Notes<textarea rows={3} value={note} onChange={(ev) => setNote(ev.target.value)} /></label>
        <div style={{ display: 'grid', gap: 8 }}>
          <span className="hint" style={{ fontWeight: 600, fontSize: 14 }}>Photos</span>
          <div className="ph">
            {keepPhotos.map((id) => (
              <button key={'a' + id} type="button" aria-label="Remove photo" onClick={() => setKeepPhotos(keepPhotos.filter((x) => x !== id))}>
                <img src={`/api/photos/${encodeURIComponent(id)}`} alt="" /><span className="x">×</span>
              </button>
            ))}
            {newFiles.map((f) => (
              <button key={f.url} type="button" aria-label="Remove photo" onClick={() => {
                URL.revokeObjectURL(f.url);
                setNewFiles(newFiles.filter((x) => x !== f));
              }}>
                <img src={f.url} alt="" /><span className="x">×</span>
              </button>
            ))}
          </div>
          <label className="file">Add photos
            <input type="file" accept="image/*" multiple onChange={(ev) => {
              const add = [...(ev.target.files || [])].map((file) => ({ file, url: URL.createObjectURL(file) }));
              ev.target.value = '';
              setNewFiles((o) => [...o, ...add]);
            }} />
          </label>
        </div>
        {envOpen ? (
          <fieldset>
            <legend>Conditions{' '}
              <select aria-label="Temperature unit" value={unit} onChange={(ev) => changeUnit(ev.target.value as 'F' | 'C')}>
                <option value="F">°F</option><option value="C">°C</option>
              </select>
            </legend>
            <div className="four">
              <label>Temp (°{unit})<input type="number" step="0.1" inputMode="decimal" value={env.t} onChange={(ev) => setEnv({ ...env, t: ev.target.value })} /></label>
              <label>Humidity %<input type="number" min={0} max={100} inputMode="numeric" value={env.rh} onChange={(ev) => setEnv({ ...env, rh: ev.target.value })} /></label>
              <label>Light h/day<input type="number" min={0} max={24} step="0.5" inputMode="decimal" value={env.light} onChange={(ev) => setEnv({ ...env, light: ev.target.value })} /></label>
              <label>Moisture
                <select value={env.moist} onChange={(ev) => setEnv({ ...env, moist: ev.target.value })}>
                  <option value="" /><option value="dry">Dry</option><option value="moist">Moist</option><option value="wet">Wet</option><option value="soaked">Soaked</option>
                </select>
              </label>
            </div>
          </fieldset>
        ) : (
          <div className="envrow">
            <span className="hint" style={{ fontWeight: 600, fontSize: 14 }}>Conditions</span>
            {lastEnv && (
              <button type="button" className="small" onClick={() => copyEnv(lastEnv.env)}>
                Same as {fd(lastEnv.date)}: {envText(lastEnv.env)}
              </button>
            )}
            <button type="button" className="small ghost" onClick={() => setEnvOpen(true)}>{lastEnv ? 'Different' : 'Record conditions'}</button>
          </div>
        )}
        {err && <p className="err">{err}</p>}
        <footer>
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={saving != null}>{saving || 'Save entry'}</button>
        </footer>
      </form>
    </Modal>
  );
}
