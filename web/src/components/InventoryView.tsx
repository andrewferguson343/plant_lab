import { openDialog, S, st } from '../lib/store';
import type { Stock } from '../lib/types';
import { fdy, matches, plural } from '../lib/util';
import { Figs, SortTh, Tabs, useViewState } from './ui';

const name = (l: Stock) => [l.species, l.variety].filter(Boolean).join(' · ');
const lastMove = (l: Stock) => l.moves.reduce<string | null>((d, m) => (!d || m.movedOn > d ? m.movedOn : d), null);
const fromGrows = (l: Stock) => l.moves.filter((m) => m.kind === 'grow').reduce((s, m) => s + m.qty, 0);

const SORTS: Record<string, (a: Stock, b: Stock) => number> = {
  name: (a, b) => name(a).localeCompare(name(b), undefined, { numeric: true }),
  count: (a, b) => a.count - b.count,
  loc: (a, b) => (a.loc || '￿').localeCompare(b.loc || '￿'),
  last: (a, b) => (lastMove(a) || '').localeCompare(lastMove(b) || ''),
};

/** Plants kept by count, one line per species and variety. */
export function InventoryView() {
  const [sv, set, sortBy] = useViewState('pl.stock', { status: 'have', q: '', sort: 'name', dir: 1 });
  const all = [...S.stock.values()];
  const have = all.filter((l) => l.count > 0);
  const n: Record<string, number> = { have: have.length, empty: all.length - have.length, all: all.length };
  const q = sv.q.trim().toLowerCase();
  const rows = all
    .filter((l) => sv.status === 'all' || (sv.status === 'have' ? l.count > 0 : l.count <= 0))
    .filter((l) => matches(q, [l.species, l.variety, l.loc, l.notes]));
  const by = SORTS[sv.sort] || SORTS.name;
  rows.sort((a, b) => by(a, b) * sv.dir || SORTS.name(a, b));
  const onSort = (k: string) => sortBy(k, ['name', 'loc']);
  const th = (k: string, label: string) => <SortTh k={k} label={label} state={sv} onSort={onSort} />;
  const total = have.reduce((s, l) => s + l.count, 0);

  return (
    <div>
      <section className="band dark">
        <div className="wrap">
          <div className="head" style={{ margin: 0 }}>
            <div>
              <h1>Inventory</h1>
              <p className="mut" style={{ marginTop: 10 }}>
                {all.length ? `${plural(total, 'plant')} on hand, in ${plural(have.length, 'line')}` : 'Plants you keep by count, one line per species and variety.'}
              </p>
            </div>
            {st.canEdit && <button className="pri" onClick={() => openDialog({ type: 'stock' })}>Add plants</button>}
          </div>
          <Figs items={[
            [total, 'plants on hand'],
            [have.length, 'lines in stock'],
            [new Set(have.map((l) => l.species.toLowerCase())).size, 'species'],
            [all.reduce((s, l) => s + fromGrows(l), 0) || '—', 'moved in from grows'],
          ]} />
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          <div className="lbar">
            <Tabs label="Filter inventory" defs={[['have', 'In stock'], ['empty', 'None left'], ['all', 'All']]}
              counts={n} value={sv.status} onChange={(status) => set({ status })} />
            <input type="search" placeholder="Search species, variety, location" aria-label="Search inventory" value={sv.q}
              onChange={(e) => set({ q: e.target.value })} />
          </div>
          <div className="scroll">
            <table className="stack xt">
              <thead>
                <tr>
                  {th('name', 'Plant')}
                  {th('count', 'On hand')}
                  {th('loc', 'Location')}
                  {th('last', 'Last change')}
                  <th>From grows</th>
                </tr>
              </thead>
              <tbody>
                {rows.length ? rows.map((l) => <Row key={l.id} l={l} />) : (
                  <tr><td colSpan={5} className="mut" style={{ textAlign: 'center', padding: 28 }}>
                    {all.length ? 'No lines match.' : 'Nothing in inventory yet. Add plants, or move them in from a plant group in a grow.'}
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

function Row({ l }: { l: Stock }) {
  const open = () => openDialog({ type: 'stock', id: l.id });
  const last = lastMove(l), grows = l.moves.filter((m) => m.kind === 'grow');
  return (
    <tr data-id={l.id} onClick={(ev) => !(ev.target as HTMLElement).closest('a,button') && open()}>
      <td data-l="Plant"><button className="link" onClick={open}>{l.species}</button>{l.variety && <small>{l.variety}</small>}</td>
      <td data-l="On hand" className={`num${l.count <= 0 ? ' mut' : ''}`}><b>{l.count}</b></td>
      <td data-l="Location">{l.loc || '—'}</td>
      <td data-l="Last change" className="num">{last ? fdy(last) : '—'}</td>
      <td data-l="From grows" className="num">
        {grows.length ? <>{grows.reduce((s, m) => s + m.qty, 0)}<small>{plural(grows.length, 'group')}</small></> : '—'}
      </td>
    </tr>
  );
}
