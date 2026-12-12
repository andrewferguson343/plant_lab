import { canChange, openDialog, S, st } from '../lib/store';
import { GONE, isMother, PLANT_STATUS, plantExp, plantSp } from '../lib/selectors';
import type { Plant } from '../lib/types';
import { fdy, matches } from '../lib/util';
import { Figs, SortTh, Tabs, useViewState } from './ui';
import { treeHref } from './TreeView';

const PORDER = Object.keys(PLANT_STATUS);
const LAST = '￿';
const SORTS: Record<string, (a: Plant, b: Plant) => number> = {
  tag: (a, b) => a.tag.localeCompare(b.tag, undefined, { numeric: true }),
  status: (a, b) => PORDER.indexOf(a.status) - PORDER.indexOf(b.status),
  exp: (a, b) => (plantExp(a) || LAST).localeCompare(plantExp(b) || LAST),
  loc: (a, b) => (a.loc || LAST).localeCompare(b.loc || LAST),
  since: (a, b) => String(a.since || '').localeCompare(String(b.since || '')),
};

export function PlantsView() {
  const [pv, set, sortBy] = useViewState('pl.plants', { status: 'living', q: '', sort: 'tag', dir: 1 });
  const all = [...S.inv.values()], live = all.filter((p) => !GONE.has(p.status));
  const n: Record<string, number> = {
    living: live.length, inexp: live.filter((p) => p.exp).length, own: live.filter((p) => !p.exp).length,
    gone: all.length - live.length, all: all.length, mothers: live.filter(isMother).length, special: live.filter((p) => !isMother(p)).length,
  };
  const q = pv.q.trim().toLowerCase();
  const rows = all
    .filter((p) => pv.status === 'all' || (pv.status === 'gone' ? GONE.has(p.status) : !GONE.has(p.status) && (
      pv.status === 'living' || (pv.status === 'mothers' ? isMother(p) : pv.status === 'special' ? !isMother(p) : (pv.status === 'inexp') === !!p.exp))))
    .filter((p) => matches(q, [p.tag, p.species, p.grpSpecies, p.variety, p.grpVariety, p.loc, p.source, p.notes, plantExp(p), p.grpName, p.lotLabel]));
  const by = SORTS[pv.sort] || SORTS.tag;
  rows.sort((a, b) => by(a, b) * pv.dir || SORTS.tag(a, b));
  const onSort = (k: string) => sortBy(k, ['tag', 'status', 'exp', 'loc']);
  const th = (k: string, label: string) => <SortTh k={k} label={label} state={pv} onSort={onSort} />;

  return (
    <div>
      <section className="band dark">
        <div className="wrap">
          <div className="head" style={{ margin: 0 }}>
            <div>
              <h1>Plants</h1>
              <p className="mut" style={{ marginTop: 10 }}>
                {all.length ? `${n.living} living${n.gone ? ` · ${n.gone} died or given away` : ''}` : 'Mother plants and special plants, tracked one by one. Plants you keep a count of go under Inventory.'}
              </p>
            </div>
            {st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'plant', kind: 'inv' })}>Add plant</button>}
          </div>
          <Figs items={[
            [n.living, 'living plants'],
            [new Set(live.map((p) => (p.species || p.grpSpecies).toLowerCase()).filter(Boolean)).size, 'species'],
            [live.filter((p) => p.status === 'flowering' || p.status === 'fruiting').length, 'flowering or fruiting'],
            [n.own, 'outside grows'],
          ]} />
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          <div className="lbar">
            <Tabs label="Filter plants"
              defs={[['living', 'Living'], ['mothers', 'Mothers'], ['special', 'Special'], ['inexp', 'In grows'], ['own', 'On their own'], ['gone', 'Died or given away'], ['all', 'All']]}
              counts={n} value={pv.status} onChange={(status) => set({ status })} />
            <input type="search" placeholder="Search tag, species, location, grow" aria-label="Search plants" value={pv.q}
              onChange={(e) => set({ q: e.target.value })} />
          </div>
          <div className="scroll">
            <table className="stack xt">
              <thead>
                <tr>
                  {th('tag', 'Plant')}
                  {th('status', 'Status')}
                  {th('exp', 'Grow')}
                  {th('loc', 'Location')}
                  {th('since', 'Since')}
                  <th>Came from</th>
                </tr>
              </thead>
              <tbody>
                {rows.length ? rows.map((p) => <Row key={p.id} p={p} />) : (
                  <tr><td colSpan={6} className="mut" style={{ textAlign: 'center', padding: 28 }}>
                    {all.length ? 'No plants match.' : 'No plants yet. Add one, or tag seedlings inside a grow.'}
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

function Row({ p }: { p: Plant }) {
  const from = [p.source, p.lotLabel && `Seed: ${p.lotLabel}`].filter(Boolean).join(' · ');
  const open = () => openDialog({ type: 'plant', id: p.id, kind: 'inv' });
  return (
    <tr data-id={canChange(p.exp) ? p.id : undefined} onClick={(ev) => canChange(p.exp) && !(ev.target as HTMLElement).closest('a,button') && open()}>
      <td data-l="Plant">{canChange(p.exp) ? <button className="link" onClick={open}>{p.tag}</button> : <b>{p.tag}</b>}<small>{[plantSp(p), isMother(p) && (p.cuttings?.length ? `Mother · ${p.cuttings.length} cutting group${p.cuttings.length === 1 ? '' : 's'}` : 'Mother')].filter(Boolean).join(' · ')}</small></td>
      <td data-l="Status"><span className={`status${GONE.has(p.status) ? ' gone' : ''}${p.status === 'poor' ? ' poor' : ''}${p.status === 'ready' ? ' active' : ''}`}>{PLANT_STATUS[p.status] || p.status}</span></td>
      <td data-l="Grow">
        {p.exp ? <><a href={`#e-${p.exp}`}>{plantExp(p)}</a>{p.grpName && <small>{p.grpName}</small>}</> : <span className="mut">—</span>}
      </td>
      <td data-l="Location">{p.loc || '—'}</td>
      <td data-l="Since" className="num">{p.since ? fdy(p.since) : '—'}</td>
      <td data-l="Came from">{from || '—'}{p.acq && <small>Acquired {fdy(p.acq)}</small>}<small><a href={treeHref('plant', p.id)}>Family tree</a></small></td>
    </tr>
  );
}
