import { openDialog, S, st } from '../lib/store';
import { fmtQty, lotName, lotState, parName, strat } from '../lib/selectors';
import type { Lot } from '../lib/types';
import { fdy, matches, plural, r1 } from '../lib/util';
import { Figs, SortTh, Tabs, useViewState } from './ui';

const SORTS: Record<string, (a: Lot, b: Lot) => number> = {
  species: (a, b) => lotName(a).localeCompare(lotName(b)),
  onhand: (a, b) => a.onHand - b.onHand,
  acquired: (a, b) => (a.acquired || '').localeCompare(b.acquired || ''),
  germ: (a, b) => (a.germ ?? -1) - (b.germ ?? -1),
  used: (a, b) => (a.used || 0) - (b.used || 0),
};

export function SeedsView() {
  const [sv, set, sortBy] = useViewState('pl.seeds', { status: 'active', q: '', sort: 'species', dir: 1 });
  const all = [...S.lot.values()], act = all.filter((l) => !l.archived);
  const n: Record<string, number> = { active: act.length, low: 0, empty: 0, arch: all.length - act.length, all: all.length };
  for (const l of act) {
    const s = lotState(l);
    if (s === 'low') n.low++;
    if (s === 'empty') n.empty++;
  }
  const seeds = act.filter((l) => l.unit === 'seeds').reduce((s, l) => s + Math.max(0, l.onHand), 0);
  const q = sv.q.trim().toLowerCase();
  const rows = all
    .filter((l) => sv.status === 'all' || (sv.status === 'arch' ? l.archived : !l.archived && (sv.status === 'active' || lotState(l) === sv.status)))
    .filter((l) => matches(q, [l.species, l.sci, l.variety, l.pelleted && 'pelleted', l.source, l.code, l.storage, l.notes, parName(l.p1), parName(l.p2)]));
  const by = SORTS[sv.sort] || SORTS.species;
  rows.sort((a, b) => by(a, b) * sv.dir || lotName(a).localeCompare(lotName(b)));
  const onSort = (k: string) => sortBy(k, ['species']);
  const th = (k: string, label: string) => <SortTh k={k} label={label} state={sv} onSort={onSort} />;

  return (
    <div>
      <section className="band dark">
        <div className="wrap">
          <div className="head" style={{ margin: 0 }}>
            <div>
              <h1>Seed inventory</h1>
              <p className="mut" style={{ marginTop: 10 }}>
                {all.length ? `${plural(n.active, 'active lot')}${n.arch ? ` · ${n.arch} archived` : ''}` : 'Every packet, jar and harvest you own, with what is left in it.'}
              </p>
            </div>
            {st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'lot' })}>Add seed lot</button>}
          </div>
          <Figs items={[
            [n.active, 'active lots'],
            [new Set(act.map((l) => l.species.toLowerCase())).size, 'species'],
            [seeds || '—', 'seeds on hand'],
            [n.low + n.empty || '—', 'low or empty'],
          ]} />
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          <div className="lbar">
            <Tabs label="Filter seed lots" defs={[['active', 'Active'], ['low', 'Low'], ['empty', 'Empty'], ['arch', 'Archived'], ['all', 'All']]}
              counts={n} value={sv.status} onChange={(status) => set({ status })} />
            <input type="search" placeholder="Search species, variety, source, storage" aria-label="Search seed lots" value={sv.q}
              onChange={(e) => set({ q: e.target.value })} />
          </div>
          <div className="scroll">
            <table className="stack xt">
              <thead>
                <tr>
                  {th('species', 'Seed')}
                  {th('onhand', 'On hand')}
                  {th('acquired', 'Acquired')}
                  {th('germ', 'Germ test')}
                  <th>Stratification</th>
                  {th('used', 'Sown so far')}
                  <th>Storage</th>
                </tr>
              </thead>
              <tbody>
                {rows.length ? rows.map((l) => <Row key={l.id} l={l} />) : (
                  <tr><td colSpan={7} className="mut" style={{ textAlign: 'center', padding: 28 }}>
                    {all.length ? 'No seed lots match.' : 'No seeds yet. Add your first packet.'}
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

function Row({ l }: { l: Lot }) {
  const s = lotState(l), flag = s === 'low' ? 'Low' : s === 'empty' ? 'Empty' : l.archived ? 'Archived' : '';
  const open = () => openDialog({ type: 'lot', id: l.id });
  return (
    <tr data-id={st.canEdit ? l.id : undefined} onClick={(ev) => st.canEdit && !(ev.target as HTMLElement).closest('a,button') && open()}>
      <td data-l="Seed">
        {st.canEdit ? <button className="link" onClick={open}>{l.species}</button> : <b>{l.species}</b>}
        {l.sci && <small><i>{l.sci}</i></small>}
        <small>{[l.variety, l.pelleted && 'Pelleted', l.source, l.code && `lot ${l.code}`].filter(Boolean).join(' · ')}</small>
      </td>
      <td data-l="On hand" className="num">
        <span className={s === 'low' || s === 'empty' ? 'stale' : ''}>{fmtQty(l.onHand, l.unit)}</span>
        {flag && <small>{flag}</small>}
      </td>
      <td data-l="Acquired" className="num">{l.acquired ? fdy(l.acquired) : '—'}{l.year != null && <small>Harvested {l.year}</small>}</td>
      <td data-l="Germ test" className="num">
        {l.germ != null ? <>{r1(l.germ)}%{l.germOn && <small>{fdy(l.germOn)}</small>}</> : '—'}
      </td>
      <td data-l="Stratification">{l.strat.method !== 'none' ? strat(l.strat).text : '—'}</td>
      <td data-l="Sown so far" className="num">
        {l.times ? <>{l.used} seeds<small>{plural(l.times, 'group')}</small></> : '—'}
      </td>
      <td data-l="Storage">{l.storage || '—'}</td>
    </tr>
  );
}
