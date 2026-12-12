import { useState } from 'react';
import { closeDialog, curId, fromC, runUndo, S, ui, unit, type Dialog } from '../lib/store';
import { aboutText, grpsOf, logsOf, parName, plantsOf, strat } from '../lib/selectors';
import { toApi } from '../lib/api';
import { dd, r1, today } from '../lib/util';
import { Modal } from '../components/ui';

export function ConfirmDialog() {
  const c = ui.confirm;
  const [keep, setKeep] = useState(true);
  if (!c) return null;
  return (
    <Modal onClose={() => c.resolve(false)}>
      <div className="dbody">
        <h2>Delete?</h2>
        <p>{c.msg}</p>
        {c.keepLabel && (
          <label className="chk"><input type="checkbox" checked={keep} onChange={(ev) => setKeep(ev.target.checked)} /> <span>{c.keepLabel}</span></label>
        )}
        <footer>
          <button type="button" onClick={() => c.resolve(false)}>Cancel</button>
          <button type="button" className="pri" style={{ background: 'var(--warn)', color: '#fff' }} onClick={() => c.resolve({ keep })}>Delete</button>
        </footer>
      </div>
    </Modal>
  );
}

export function PhotoDialog({ d }: { d: Extract<Dialog, { type: 'photo' }> }) {
  const close = () => closeDialog(d);
  return (
    <Modal id="dlgPhoto" onClose={close}>
      <div className="dbody">
        <button type="button" onClick={close}>Close</button>
        <img src={`/api/photos/${encodeURIComponent(d.id)}`} alt="Grow photo" />
      </div>
    </Modal>
  );
}

function csvCell(v: unknown) {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** One row per group count per log entry, plus a row for each entry without counts. */
function buildCsv(cur: string) {
  const e = S.exp.get(cur)!;
  const rows: unknown[][] = [['date', 'experiment_day', 'group', 'control', 'medium', 'parent_1', 'parent_2', 'stratification', 'seeds_sown',
    'days_since_sow', 'sprouted', 'germination_pct', 'alive', 'temp_' + unit, 'humidity_pct', 'light_h', 'moisture', 'about', 'note', 'grown_from', 'mother']];
  for (const l of logsOf(cur)) {
    const v = l.env || {}, envc = [v.t != null ? fromC(v.t) : '', v.rh ?? '', v.light ?? '', v.moist || ''];
    const dayN = e.start ? dd(e.start, l.date) + 1 : '';
    const entries = Object.entries(l.counts || {}).filter(([gid]) => S.grp.has(gid));
    if (!entries.length) rows.push([l.date, dayN, '', '', '', '', '', '', '', '', '', '', '', ...envc, aboutText(l), l.note || '', '', '']);
    for (const [gid, c] of entries) {
      const g = S.grp.get(gid)!;
      rows.push([l.date, dayN, g.name, g.control ? 'yes' : 'no', g.medium || '', parName(g.p1), parName(g.p2), strat(g.strat).text, g.sown ?? '',
        g.sow ? dd(g.sow, l.date) : '', c.g ?? '', c.g != null && g.sown ? r1((c.g / g.sown) * 100) : '', c.a ?? '', ...envc, aboutText(l), l.note || '', g.prop, parName(g.mother)]);
    }
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
}

export function ExportDialog({ d }: { d: Extract<Dialog, { type: 'export' }> }) {
  const close = () => closeDialog(d);
  const [msg, setMsg] = useState('');
  const cur = curId();
  if (!cur) return null;
  const slug = String(S.exp.get(cur)?.name || 'experiment').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'experiment';
  const download = (name: string, data: string, type: string) => {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    setMsg(`Downloaded ${name}.`);
  };
  const json = () => {
    const o = {
      exported: new Date().toISOString(), units: { temp: 'C' },
      experiment: { id: cur, ...toApi.exp(S.exp.get(cur)!) },
      groups: grpsOf(cur).map((g) => ({ id: g.id, ...toApi.grp(g) })),
      plants: plantsOf(cur).map((p) => ({ id: p.id, ...toApi.plant(p) })),
      observations: logsOf(cur).map((l) => ({ id: l.id, ...toApi.log(l) })),
    };
    download(`${slug}-${today()}.json`, JSON.stringify(o, null, 2), 'application/json');
  };
  return (
    <Modal onClose={close}>
      <div className="dbody">
        <h2>Export</h2>
        <p className="mut">Take a grow out for a spreadsheet or a fit in R. For a full backup, use pg_dump (see the README).</p>
        <div className="row">
          <button className="pri" onClick={() => download(`${slug}-${today()}.csv`, buildCsv(cur), 'text/csv')}>Counts for this grow (CSV)</button>
          <button onClick={json}>This grow (JSON)</button>
        </div>
        <p className="hint">{msg}</p>
        <footer><button type="button" onClick={close}>Done</button></footer>
      </div>
    </Modal>
  );
}

export function ToastBar() {
  const t = ui.toast;
  if (!t) return null;
  return (
    <div className="toast" role="status">
      <span>{t.msg}</span>
      {t.undo && <button onClick={runUndo}>Undo</button>}
    </div>
  );
}
