import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { deletePlant } from '../lib/actions';
import { api, errText, fromApi } from '../lib/api';
import { closeDialog, curId, loadLots, openDialog, put, S, st, toast, type Dialog } from '../lib/store';
import { grpsOf, isCut, lotName, parName, SORDER } from '../lib/selectors';
import type { Grp, Plant } from '../lib/types';
import { fdy, plural, stamp, today, uid } from '../lib/util';
import { LotOptions, Modal } from '../components/ui';
import { treeHref } from '../components/TreeView';
import { Suggest } from '../components/Suggest';
import { Adds, Menu, useReveal } from '../components/Inline';

/** Groups of any experiment: from the store for the open one, fetched for others. */
const grpCache = new Map<string, Grp[]>();
async function grpsFor(eid: string): Promise<Grp[]> {
  const cur = curId();
  if (eid === cur && st.expLoaded === cur) return grpsOf(cur);
  if (!grpCache.has(eid)) {
    try {
      grpCache.set(eid, (await api<unknown[]>('GET', `/api/experiments/${eid}/groups`)).map(fromApi.grp));
    } catch {
      return [];
    }
  }
  return grpCache.get(eid)!;
}

/** kind 'plant': a plant on the open experiment's page; 'inv': one in the plant inventory. */
export function PlantDialog({ d }: { d: Extract<Dialog, { type: 'plant' }> }) {
  const edit = d.id ? (S[d.kind].get(d.id) as Plant | undefined) ?? null : null;
  const p: Partial<Plant> = edit || {};
  const [f, setF] = useState({
    tag: p.tag || '', status: p.status || 'seedling',
    exp: (edit ? p.exp : d.kind === 'plant' ? curId() : null) || '',
    grp: p.grp || '',
    species: p.species || '', variety: p.variety || '', since: p.since || today(), loc: p.loc || '',
    source: p.source || '', acq: p.acq || '', lot: p.lot || '', notes: p.notes || '', role: (p.role || 'special') as Plant['role'],
  });
  const cuttings = p.cuttings || [];
  const rv = useReveal({ grow: f.exp, since: edit && p.since, loc: p.loc, source: p.source || p.acq, lot: p.lot, notes: p.notes });
  const F = (k: string, node: ReactNode) => (rv.has(k) ? <div data-f={k} className="fgrid">{node}</div> : null);
  const set = (x: Partial<typeof f>) => setF((o) => ({ ...o, ...x }));
  const close = () => closeDialog(d);
  const [groups, setGroups] = useState<Grp[]>([]);
  // a new plant preselects an experiment's only group, once
  const [autoGroup, setAutoGroup] = useState(!edit);

  useEffect(() => {
    grpCache.clear();
    loadLots();
  }, []);
  useEffect(() => {
    let live = true;
    if (!f.exp) {
      setGroups([]);
      return;
    }
    grpsFor(f.exp).then((gs) => {
      if (!live) return;
      setGroups(gs);
      setF((o) => {
        if (autoGroup && gs.length === 1) return { ...o, grp: gs[0].id };
        return gs.some((g) => g.id === o.grp) ? o : { ...o, grp: '' };
      });
      setAutoGroup(false);
    });
    return () => {
      live = false;
    };
  }, [f.exp]);

  // a plant can't move into an archived grow
  const exps = [...S.exp.values()].filter((e) => !e.archivedAt || e.id === f.exp).sort((a, b) => (SORDER[a.status] ?? 3) - (SORDER[b.status] ?? 3) || a.name.localeCompare(b.name));

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    const eid = f.exp || null, lot = f.lot || null;
    // A plant in a group of cuttings came from that group's mother.
    const grp = eid ? groups.find((g) => g.id === f.grp) : undefined;
    const from = f.source.trim() || (grp && isCut(grp) && grp.mother ? `Cutting from ${parName(grp.mother)}` : '');
    const doc: Plant = {
      ...(edit || { grpName: '', grpSpecies: '', grpVariety: '', cuttings: [] }),
      id: edit?.id || uid(), exp: eid, tag: f.tag.trim(), grp: eid ? f.grp || null : null, status: f.status, since: f.since || null,
      notes: f.notes.trim(), species: f.species.trim(), variety: f.variety.trim(), loc: f.loc.trim(), source: from, role: f.role,
      acq: f.acq || null, lot, expName: eid ? S.exp.get(eid)?.name || '' : '',
      lotLabel: lot && S.lot.has(lot) ? lotName(S.lot.get(lot)!) : edit?.lotLabel || '',
      createdAt: edit?.createdAt || stamp(), updatedAt: stamp(),
    };
    put(d.kind, doc).catch((err) => toast(errText(err)));
    close();
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{edit ? 'Edit plant' : 'Add plant'}</h2>
        <div className="seg" role="radiogroup" aria-label="Kind of plant">
          <label><input type="radio" name="role" checked={f.role === 'special'} onChange={() => set({ role: 'special' })} /><span>Special plant</span></label>
          <label><input type="radio" name="role" checked={f.role === 'mother'} onChange={() => set({ role: 'mother' })} /><span>Mother plant</span></label>
        </div>
        <p className="hint" style={{ marginTop: -6 }}>
          {f.role === 'mother' ? 'Kept for taking cuttings.' : 'Any plant worth tracking on its own.'}
          {cuttings.length && f.role !== 'mother' ? ' Cuttings were taken from it, so it counts as a mother either way.' : ''}
          {!edit && ' Plants you just keep a count of go under Inventory.'}
        </p>
        <div className="two">
          <label>Tag or name<input required maxLength={60} value={f.tag} onChange={(ev) => set({ tag: ev.target.value })} /></label>
          <label>Status
            <select value={f.status} onChange={(ev) => set({ status: ev.target.value })}>
              <option value="seedling">Seedling</option><option value="growing">Growing</option><option value="healthy">Healthy</option><option value="poor">Poor</option><option value="ready">Ready</option><option value="transplanted">Transplanted</option>
              <option value="flowering">Flowering</option><option value="fruiting">Fruiting</option><option value="dormant">Dormant</option>
              <option value="died">Died</option><option value="gave-away">Gave away</option>
            </select>
          </label>
        </div>
        <div className="two">
          <label>Species<input list="sug-species" autoComplete="off" maxLength={200} placeholder={f.exp ? "Blank uses the group's" : ''} value={f.species} onChange={(ev) => set({ species: ev.target.value })} /></label>
          <label>Variety<input list="sug-variety" autoComplete="off" maxLength={200} value={f.variety} onChange={(ev) => set({ variety: ev.target.value })} /></label>
        </div>
        {F('grow', (
          <div className="two">
            <label>Grow
              <select value={f.exp} onChange={(ev) => set({ exp: ev.target.value, grp: '' })}>
                <option value="">Not in a grow</option>
                {exps.map((e) => <option key={e.id} value={e.id}>{e.name}{e.status === 'done' ? ' (finished)' : ''}</option>)}
              </select>
            </label>
            <label>Group
              <select value={f.grp} disabled={!f.exp} onChange={(ev) => set({ grp: ev.target.value })}>
                <option value="">No group</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
          </div>
        ))}
        {F('since', <label>Status since<input type="date" value={f.since} onChange={(ev) => set({ since: ev.target.value })} /></label>)}
        {F('loc', <label>Location<input list="sug-loc" autoComplete="off" maxLength={300} value={f.loc} onChange={(ev) => set({ loc: ev.target.value })} /></label>)}
        {F('source', (
          <div className="two">
            <label>Came from<input list="sug-origins" autoComplete="off" maxLength={200} value={f.source} onChange={(ev) => set({ source: ev.target.value })} /></label>
            <label>Acquired<input type="date" value={f.acq} onChange={(ev) => set({ acq: ev.target.value })} /></label>
          </div>
        ))}
        {F('lot', (
          <label>Seed lot
            <select value={f.lot} onChange={(ev) => set({ lot: ev.target.value })}>
              <LotOptions current={f.lot || null} label={p.lotLabel} />
            </select>
          </label>
        ))}
        {F('notes', <label>Notes<textarea rows={2} value={f.notes} onChange={(ev) => set({ notes: ev.target.value })} /></label>)}
        <Adds onAdd={(k) => rv.show(k)} items={rv.missing([
          ['loc', 'Location'], ['grow', 'In a grow'], ['source', 'Where it came from'], ['lot', 'Seed lot'], ['since', 'Status date'], ['notes', 'Notes'],
        ])} />
        <Suggest species={f.species} />

        {cuttings.length > 0 && (
          <div>
            <h3 className="usesh">Cuttings taken from this plant</h3>
            <ul className="uses">
              {cuttings.map((c) => (
                <li key={c.groupId}>
                  {c.takenOn ? fdy(c.takenOn) : 'No date'} ·{' '}
                  {S.exp.has(c.experimentId) ? <a href={`#e-${c.experimentId}`}>{c.experimentName}</a> : c.experimentName} / {c.groupName}
                  {c.count != null && <> · <b>{plural(c.count, 'cutting')}</b></>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <footer>
          {edit && <Menu up items={[
            { label: 'Family tree', onClick: () => { close(); location.hash = treeHref('plant', edit.id); } },
            { label: 'Delete plant', danger: true, onClick: () => { close(); deletePlant(edit, d.kind); } },
          ]} />}
          {edit && <button type="button" onClick={() => { close(); openDialog({ type: 'exp', cuttingsFrom: edit.id }); }}>Take cuttings</button>}
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit">Save</button>
        </footer>
      </form>
    </Modal>
  );
}
