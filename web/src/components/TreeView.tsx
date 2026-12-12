import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/* The family tree of anything in the lab: provenance to the left, what came of it to the right. */

export type TreeType = 'lot' | 'grp' | 'plant' | 'stock' | 'exp';

interface Node {
  key: string;
  type: TreeType | 'name';
  id: string;
  label: string;
  sub: string;
  href: string | null;
  gen: number;
}
interface Edge {
  from: string;
  to: string;
  label: string;
}
interface Graph {
  focus: string;
  nodes: Node[];
  edges: Edge[];
  truncated: boolean;
}

/** The URL of a family tree: #tree-<type>-<id>. */
export const treeHref = (type: TreeType, id: string) => `#tree-${type}-${id}`;
export function parseTree(hash: string): { type: TreeType; id: string } | null {
  const m = /^#tree-(lot|grp|plant|stock|exp)-([0-9a-f-]{36})$/.exec(hash);
  return m ? { type: m[1] as TreeType, id: m[2] } : null;
}

const KIND: Record<Node['type'], { name: string; color: string }> = {
  lot: { name: 'Seed lot', color: 'var(--s3)' },
  grp: { name: 'Plant group', color: 'var(--s0)' },
  plant: { name: 'Plant', color: 'var(--s4)' },
  stock: { name: 'Inventory', color: 'var(--s2)' },
  exp: { name: 'Grow', color: 'var(--s5)' },
  name: { name: 'Not tracked', color: 'var(--mut)' },
};

const W = 230, H = 64, GX = 86, GY = 14, PAD = 16;
const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);

/** Columns by generation; within a column, nodes sit near the middle of what they connect to. */
function layout(g: Graph) {
  const gens = [...new Set(g.nodes.map((n) => n.gen))].sort((a, b) => a - b);
  const cols = new Map<number, Node[]>(gens.map((x) => [x, g.nodes.filter((n) => n.gen === x)]));
  const nbrs = new Map<string, string[]>();
  for (const e of g.edges) {
    nbrs.set(e.from, [...(nbrs.get(e.from) || []), e.to]);
    nbrs.set(e.to, [...(nbrs.get(e.to) || []), e.from]);
  }
  const row = new Map<string, number>();
  const place = () => cols.forEach((ns) => ns.forEach((n, i) => row.set(n.key, i)));
  place();
  for (const order of [gens, [...gens].reverse(), gens]) {
    for (const x of order) {
      const ns = cols.get(x)!;
      const score = (n: Node) => {
        const r = (nbrs.get(n.key) || []).map((k) => row.get(k)!).filter((v) => v != null);
        return r.length ? r.reduce((a, b) => a + b, 0) / r.length : row.get(n.key)!;
      };
      ns.sort((a, b) => score(a) - score(b));
      place();
    }
  }
  const tallest = Math.max(...[...cols.values()].map((ns) => ns.length));
  const pos = new Map<string, { x: number; y: number }>();
  gens.forEach((x, ci) => {
    const ns = cols.get(x)!;
    const offset = ((tallest - ns.length) * (H + GY)) / 2; // centre short columns
    ns.forEach((n, i) => pos.set(n.key, { x: PAD + ci * (W + GX), y: PAD + offset + i * (H + GY) }));
  });
  return { pos, width: PAD * 2 + gens.length * W + (gens.length - 1) * GX, height: PAD * 2 + tallest * (H + GY) - GY };
}

export function TreeView({ type, id }: { type: TreeType; id: string }) {
  const [g, setG] = useState<Graph | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    api<Graph>('GET', `/api/lineage/${type}/${id}`).then(setG, (e) => setErr(e?.status === 404 ? 'That no longer exists.' : "Couldn't load the family tree."));
  }, [type, id]);

  const focus = g?.nodes.find((n) => n.key === g.focus);
  return (
    <div>
      <section className="band dark">
        <div className="wrap">
          <p className="meta"><span className="pill">Family tree</span>{focus && <span>{KIND[focus.type].name}</span>}</p>
          <h1>{focus ? focus.label : err || 'Loading…'}</h1>
          <p className="mut" style={{ marginTop: 10 }}>
            Where it came from on the left, what came of it on the right. Click a card to centre the tree on it.
          </p>
        </div>
      </section>
      <section className="band">
        <div className="wrap">
          {g && (
            <>
              <div className="legend">
                {(Object.keys(KIND) as Node['type'][]).filter((k) => g.nodes.some((n) => n.type === k)).map((k) => (
                  <span key={k}><i style={{ background: KIND[k].color }} />{KIND[k].name}</span>
                ))}
              </div>
              {g.nodes.length === 1 && <p className="emptyl">Nothing is linked to this yet: no parents, sowings, cuttings or plants from it.</p>}
              {g.truncated && <p className="hint stale">This family is large; only the nearest part is shown.</p>}
              <Drawing g={g} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}

function Drawing({ g }: { g: Graph }) {
  const { pos, width, height } = layout(g);
  return (
    <div className="scroll tree">
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Family tree">
        {g.edges.map((e) => {
          const a = pos.get(e.from), b = pos.get(e.to);
          if (!a || !b) return null;
          const x1 = a.x + W, y1 = a.y + H / 2, x2 = b.x, y2 = b.y + H / 2, mx = (x1 + x2) / 2;
          return (
            <g key={e.from + e.to}>
              <path d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke="var(--line)" strokeWidth="2" />
              <text x={mx} y={(y1 + y2) / 2 - 5} textAnchor="middle" fontSize="11" fill="var(--mut)" className="elabel">{e.label}</text>
            </g>
          );
        })}
        {g.nodes.map((n) => {
          const p = pos.get(n.key)!, k = KIND[n.type], isFocus = n.key === g.focus;
          const refocus = n.type !== 'name' && !isFocus ? treeHref(n.type as TreeType, n.id) : null;
          return (
            <g key={n.key} transform={`translate(${p.x},${p.y})`} className={`tnode${refocus ? ' go' : ''}`}
              onClick={() => { if (refocus) location.hash = refocus; }}>
              <title>{`${n.label}\n${n.sub}`}</title>
              <rect width={W} height={H} rx="10" fill="var(--panel)" stroke={isFocus ? k.color : 'var(--line)'} strokeWidth={isFocus ? 3 : 1}
                strokeDasharray={n.type === 'name' ? '4 3' : undefined} />
              <rect width="6" height={H} rx="3" fill={k.color} />
              <text x="16" y="25" fontSize="15" fontWeight="700" fill="var(--ink)">{cut(n.label, 24)}</text>
              <text x="16" y="45" fontSize="12" fill="var(--mut)">{cut(n.sub, 32)}</text>
              {n.href && (
                <a href={n.href} onClick={(ev) => ev.stopPropagation()}>
                  <text x={W - 10} y="20" fontSize="12" fontWeight="600" textAnchor="end" fill={k.color}>Open</text>
                </a>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
