/* Derived data and labels, read from the store. */
import { fmtT, S } from './store';
import type { Env, Exp, Grp, Log, Lot, Par, Plant, Strat } from './types';
import { addDays, dd, fd, pd, r1, today } from './util';

export const STATUS: Record<string, string> = { planning: 'Planning', active: 'Running', done: 'Finished' };
export const SORDER: Record<string, number> = { active: 0, planning: 1, done: 2 };
export const PLANT_STATUS: Record<string, string> = {
  seedling: 'Seedling', growing: 'Growing', healthy: 'Healthy', poor: 'Poor', ready: 'Ready', transplanted: 'Transplanted', flowering: 'Flowering', fruiting: 'Fruiting',
  dormant: 'Dormant', died: 'Died', 'gave-away': 'Gave away',
};
export const METHOD: Record<string, string> = {
  none: 'None', 'cold-moist': 'Cold-moist', 'warm-moist': 'Warm-moist', 'warm-cold': 'Warm then cold', 'cold-dry': 'Cold-dry',
  outdoor: 'Outdoor / winter sown', other: 'Other',
};
export const GONE = new Set(['died', 'gave-away']);

export const byCreated = (a: { createdAt: number }, b: { createdAt: number }) => (a.createdAt || 0) - (b.createdAt || 0);
export const grpsOf = (e: string | null) => [...S.grp.values()].filter((g) => g.exp === e).sort(byCreated);
export const plantsOf = (e: string | null) =>
  [...S.plant.values()].filter((p) => p.exp === e).sort((a, b) => String(a.tag).localeCompare(String(b.tag), undefined, { numeric: true }));
export const logsOf = (e: string | null) =>
  [...S.log.values()].filter((l) => l.exp === e).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : byCreated(a, b)));
export const col = (g?: { color: number } | null) => `var(--s${(g?.color ?? 0) % 6})`;

/* flasking lineage: replates are child experiments of the flasked experiment they came from */
export const replatesOf = (id: string) => [...S.exp.values()].filter((x) => x.parent === id).sort(byCreated);
export const parentName = (e: Partial<Exp>) => (e.parent && S.exp.get(e.parent)?.name) || e.parentName || 'a deleted grow';
export function descendantsOf(id: string) {
  const out = new Set<string>(), stack = [id];
  while (stack.length) {
    for (const c of replatesOf(stack.pop()!)) {
      if (!out.has(c.id)) {
        out.add(c.id);
        stack.push(c.id);
      }
    }
  }
  return out;
}

export const lastActivity = (e: Exp) => Math.max(e.last || 0, e.createdAt || 0);
export function dayInfo(e: Exp) {
  const td = today();
  if (!e.start) return { text: '—', v: -1e9 };
  if (e.start > td) return { text: `Starts ${fd(e.start)}`, v: -dd(td, e.start) };
  if (e.status === 'done') {
    const n = dd(e.start, e.end && e.end < td ? e.end : td) + 1;
    return { text: `Ran ${n} d`, v: n };
  }
  const n = dd(e.start, td) + 1;
  return { text: `Day ${n}`, v: n };
}
export function loggedInfo(e: Exp) {
  const d = e.sum.lastObservedOn;
  if (!d) return { text: e.status === 'active' ? 'Never' : '—', stale: e.status === 'active', v: -1e15 };
  const n = dd(d, today());
  return { text: n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} d ago`, stale: e.status === 'active' && n > 3, v: pd(d).getTime() };
}

export interface GStats {
  germ: number | null;
  alive: number | null;
  pct: number | null;
  surv: number | null;
  first: number | null;
  t50: number | null;
  curve: { x: number; y: number }[];
  day: number | null;
}
/** A group's latest counts, germination curve, first sprout and T50 (day half the final count had sprouted). */
export function gStats(g: Grp, logs: Log[]): GStats {
  const pts: { date: string; day: number | null; g: number | null; a: number | null }[] = [];
  for (const l of logs) {
    const c = l.counts?.[g.id];
    if (!c) continue;
    pts.push({ date: l.date, day: g.sow ? dd(g.sow, l.date) : null, g: c.g ?? null, a: c.a ?? null });
  }
  const gp = pts.filter((p) => p.g != null) as { day: number | null; g: number }[];
  const ap = pts.filter((p) => p.a != null);
  const germ = gp.length ? gp[gp.length - 1].g : null;
  const alive = ap.length ? ap[ap.length - 1].a : null;
  const pct = g.sown && germ != null ? (germ / g.sown) * 100 : null;
  const first = gp.find((p) => p.g > 0 && p.day != null);
  let t50: number | null = null;
  if (germ != null && germ > 0 && g.sow) {
    const target = germ / 2;
    let prev = { day: 0, g: 0 };
    for (const p of gp.filter((p) => p.day != null && p.day >= 0).sort((a, b) => a.day! - b.day!) as { day: number; g: number }[]) {
      if (p.g >= target) {
        t50 = p.g === prev.g ? p.day : prev.day + ((target - prev.g) / (p.g - prev.g)) * (p.day - prev.day);
        break;
      }
      prev = p;
    }
  }
  let curve: { x: number; y: number }[] = [];
  if (g.sown && g.sow) {
    const sown = g.sown;
    curve = gp
      .filter((p) => p.day != null && p.day >= 0)
      .map((p) => ({ x: p.day!, y: Math.min(100, (p.g / sown) * 100) }))
      .sort((a, b) => a.x - b.x);
    if (curve.length && curve[0].x > 0) curve.unshift({ x: 0, y: 0 });
  }
  return {
    germ, alive, pct, surv: germ != null && germ > 0 && alive != null ? (alive / germ) * 100 : null,
    first: first?.day ?? null, t50, curve, day: g.sow ? dd(g.sow, today()) : null,
  };
}

export function strat(s?: Strat | null) {
  if (!s || !s.method || s.method === 'none') return { text: 'None', state: '' };
  let t = METHOD[s.method] || s.method;
  if (s.days) t += `, ${s.days} d`;
  if (s.temp != null) t += ` at ${fmtT(s.temp)}`;
  let state = '';
  if (s.start && s.days) {
    const end = addDays(s.start, s.days), td = today();
    state = td < s.start ? `Starts ${fd(s.start)}` : td < end ? `${dd(td, end)} d left, out ${fd(end)}` : `Done ${fd(end)}`;
  }
  return { text: t, state };
}

export function envText(v: Env) {
  const p: string[] = [];
  if (v.t != null) p.push(fmtT(v.t));
  if (v.rh != null) p.push(`${v.rh}% RH`);
  if (v.light != null) p.push(`${v.light} h light`);
  if (v.moist) p.push(v.moist);
  return p.join(' · ');
}

export function aboutText(l: Log) {
  if (l.plant) {
    const p = S.plant.get(l.plant);
    return p ? `Plant ${p.tag}` : 'Plant (removed)';
  }
  if (l.grp) {
    const g = S.grp.get(l.grp);
    return g ? g.name : 'Group (removed)';
  }
  return 'Whole grow';
}

/* seed lots */
const LOT_UNIT: Record<string, string> = { seeds: 'seeds', packets: 'packets', pods: 'pods', heads: 'seed heads' };
export const fmtQty = (n: number, u: string) => {
  n = Number(n) || 0;
  const v = Number.isInteger(n) ? n : r1(n);
  if (u === 'grams') return `${v} g`;
  const w = LOT_UNIT[u] || u;
  return `${v} ${n === 1 ? w.replace(/s$/, '') : w}`;
};
export const lotName = (l: Pick<Lot, 'species' | 'variety'>) => [l.species, l.variety].filter(Boolean).join(' · ');
export function lotState(l: Lot) {
  if (l.archived) return 'arch';
  if (l.onHand <= 0) return 'empty';
  if (l.low != null && l.onHand <= l.low) return 'low';
  return 'ok';
}

/* plants */
export const plantSp = (p: Plant) => [p.species || p.grpSpecies, p.variety || (p.species ? '' : p.grpVariety)].filter(Boolean).join(' · ');
/** A mother plant, or one cuttings were taken from. */
export const isMother = (p: Plant) => p.role === 'mother' || (p.cuttings?.length ?? 0) > 0;
export const isCut = (g: Grp) => g.prop === 'cutting';
/** What a count of this group means: seeds sprout, cuttings root. */
export const took = (g: Grp) => (isCut(g) ? 'rooted' : 'germinated');
/** The word for a set of groups: one kind, or both. */
export function tookAll(gs: Grp[], seed = 'germinated', cut = 'rooted') {
  const c = gs.filter(isCut).length;
  return c === 0 ? seed : c === gs.length ? cut : `${seed} or ${cut}`;
}
export const plantExp = (p: Plant) => (p.exp ? S.exp.get(p.exp)?.name || p.expName : '');

/* hybrid parents: a tracked plant (any experiment) or free text */
export const expName = (id: string | null) => (id ? S.exp.get(id)?.name || 'another grow' : 'no grow');
export const pickLabel = (p: Plant) => `${p.tag} · ${expName(p.exp)}`;
export const parLabel = (p: Par) => (!p ? '' : p.plant && p.tag ? `${p.tag} · ${expName(p.exp)}` : p.name || '');
export const parName = (p: Par) => (p ? p.tag || p.name || '' : '');
