/* API mapping: server JSON <-> the UI's internal shapes. */
import type { Exp, ExpStatus, Grp, Log, Lot, Par, Plant, Stock } from './types';
import { uid } from './util';

/** Identifies this tab, so it can ignore the change events it caused itself. */
export const CID = uid().slice(0, 8);

// Server payloads are loosely typed on purpose: the mappers below are the one place that knows them.
type J = any;

const T = (s?: string | null) => (s ? Date.parse(s) : 0);
export const nz = (s: unknown) => (s == null || String(s).trim() === '' ? null : String(s).trim());
const parFrom = (p: J): Par => (p ? { plant: p.plantId || null, name: p.name || '', tag: p.plantTag || null, exp: p.experimentId || null } : null);
const parTo = (p: Par) => (p && (p.plant || nz(p.name)) ? { plantId: p.plant || null, name: nz(p.name) } : null);

const plantFrom = (p: J): Plant => ({
  id: p.id, exp: p.experimentId || null, grp: p.groupId || null, tag: p.tag, status: p.status, since: p.since, notes: p.notes || '',
  species: p.species || '', variety: p.variety || '', loc: p.location || '', source: p.source || '', acq: p.acquiredOn || null,
  lot: p.seedLotId || null, expName: p.experimentName || '', grpName: p.groupName || '', grpSpecies: p.groupSpecies || '',
  grpVariety: p.groupVariety || '', lotLabel: p.seedLotLabel || '', role: p.role === 'mother' ? 'mother' : 'special', cuttings: p.cuttings || [],
  createdAt: T(p.createdAt), updatedAt: T(p.updatedAt),
});
const plantTo = (d: Plant) => ({
  experimentId: d.exp || null, groupId: d.exp ? d.grp || null : null, tag: d.tag, status: d.status, since: d.since || null,
  notes: nz(d.notes), species: nz(d.species), variety: nz(d.variety), location: nz(d.loc), source: nz(d.source),
  acquiredOn: d.acq || null, seedLotId: d.lot || null, role: d.role || 'special',
});

export const fromApi = {
  exp: (e: J): Exp => ({
    id: e.id, name: e.name, hyp: e.hypothesis || '', status: e.status as ExpStatus, start: e.startDate, end: e.endDate,
    notes: e.notes || '', flasked: !!e.flasked, flaskedOn: e.flaskedOn || null, parent: e.parentId || null,
    parentName: e.parentName || '', archivedAt: e.archivedAt || null, createdAt: T(e.createdAt), updatedAt: T(e.updatedAt), last: T(e.lastActivityAt),
    sum: e.summary || {},
  }),
  grp: (g: J): Grp => {
    const s = g.stratification || {};
    return {
      id: g.id, exp: g.experimentId, name: g.name, control: g.control, color: g.color, species: g.species || '', sci: g.scientificName || '',
      variety: g.variety || '', medium: g.medium || '',
      strat: { method: s.method || 'none', start: s.startDate || null, days: s.days ?? null, temp: s.tempC ?? null },
      pre: g.pretreatment || '', sow: g.sowDate, sown: g.seedsSown, loc: g.location || '', notes: g.notes || '',
      p1: parFrom(g.parent1), p2: parFrom(g.parent2), lot: g.seedLotId || null, lotLabel: g.seedLotLabel || '',
      prop: g.propagation === 'cutting' ? 'cutting' : 'seed', mother: parFrom(g.mother), stock: g.stock || null,
      createdAt: T(g.createdAt), updatedAt: T(g.updatedAt),
    };
  },
  plant: plantFrom,
  inv: plantFrom,
  stock: (s: J): Stock => ({
    id: s.id, species: s.species, variety: s.variety || '', loc: s.location || '', notes: s.notes || '', count: s.count ?? 0,
    moves: (s.moves || []).map((m: J) => ({ ...m, note: m.note || '' })), createdAt: T(s.createdAt), updatedAt: T(s.updatedAt),
  }),
  lot: (l: J): Lot => {
    const s = l.stratification || {};
    return {
      id: l.id, species: l.species, sci: l.scientificName || '', variety: l.variety || '', srcType: l.sourceType || '', source: l.source || '',
      code: l.lotCode || '', acquired: l.acquiredOn || null, year: l.harvestYear ?? null, onHand: l.onHand, unit: l.unit,
      low: l.lowStockAt ?? null, germ: l.germTestPct ?? null, germOn: l.germTestedOn || null,
      strat: { method: s.method || 'none', days: s.days ?? null, temp: s.tempC ?? null }, storage: l.storage || '',
      p1: parFrom(l.parent1), p2: parFrom(l.parent2), pelleted: !!l.pelleted, archived: !!l.archived, notes: l.notes || '',
      used: l.seedsUsed || 0, times: l.timesUsed || 0, uses: l.uses || [], createdAt: T(l.createdAt), updatedAt: T(l.updatedAt),
    };
  },
  log: (o: J): Log => {
    const v = o.environment || {};
    const env: Log['env'] = {};
    if (v.tempC != null) env.t = v.tempC;
    if (v.humidityPct != null) env.rh = v.humidityPct;
    if (v.lightHours != null) env.light = v.lightHours;
    if (v.moisture) env.moist = v.moisture;
    return {
      id: o.id, exp: o.experimentId, date: o.observedOn, grp: o.groupId, plant: o.plantId,
      counts: Object.fromEntries((o.counts || []).map((c: J) => [c.groupId, {
        ...(c.sprouted != null && { g: c.sprouted }), ...(c.alive != null && { a: c.alive }),
      }])),
      env, note: o.note || '', photos: o.photoIds || [], createdAt: T(o.createdAt), updatedAt: T(o.updatedAt),
    };
  },
};

export const toApi = {
  exp: (d: Exp) => ({
    name: d.name, hypothesis: nz(d.hyp), status: d.status, startDate: d.start || null, endDate: d.end || null, notes: nz(d.notes),
    flasked: !!d.flasked, flaskedOn: d.flasked ? d.flaskedOn || null : null, parentId: d.parent || null,
  }),
  grp: (d: Grp) => ({
    experimentId: d.exp, name: d.name, control: !!d.control, color: d.color ?? 0, species: nz(d.species), scientificName: nz(d.sci), variety: nz(d.variety),
    medium: nz(d.medium),
    stratification: { method: d.strat?.method || 'none', startDate: d.strat?.start || null, days: d.strat?.days ?? null, tempC: d.strat?.temp ?? null },
    pretreatment: nz(d.pre), sowDate: d.sow || null, seedsSown: d.sown ?? null, location: nz(d.loc), notes: nz(d.notes),
    parent1: parTo(d.p1), parent2: parTo(d.p2), propagation: d.prop || 'seed',
    seedLotId: d.prop === 'cutting' ? null : d.lot || null, mother: d.prop === 'cutting' ? parTo(d.mother) : null,
  }),
  plant: plantTo,
  inv: plantTo,
  stock: (d: Stock) => ({ species: d.species, variety: nz(d.variety), location: nz(d.loc), notes: nz(d.notes) }),
  lot: (d: Lot) => ({
    species: d.species, scientificName: nz(d.sci), variety: nz(d.variety), sourceType: d.srcType || null, source: nz(d.source), lotCode: nz(d.code),
    acquiredOn: d.acquired || null, harvestYear: d.year ?? null, onHand: d.onHand ?? 0, unit: d.unit || 'seeds',
    lowStockAt: d.low ?? null, germTestPct: d.germ ?? null, germTestedOn: d.germOn || null,
    stratification: { method: d.strat?.method || 'none', startDate: null, days: d.strat?.days ?? null, tempC: d.strat?.temp ?? null },
    storage: nz(d.storage), parent1: parTo(d.p1), parent2: parTo(d.p2), pelleted: !!d.pelleted, archived: !!d.archived, notes: nz(d.notes),
  }),
  log: (d: Log) => {
    const v = d.env || {};
    return {
      experimentId: d.exp, observedOn: d.date, groupId: d.grp || null, plantId: d.plant || null,
      counts: Object.entries(d.counts || {}).map(([groupId, c]) => ({ groupId, sprouted: c.g ?? null, alive: c.a ?? null })),
      environment: Object.keys(v).length
        ? { tempC: v.t ?? null, humidityPct: v.rh ?? null, lightHours: v.light ?? null, moisture: v.moist || null }
        : null,
      note: nz(d.note), photoIds: d.photos || [],
    };
  },
};

export interface ApiError {
  status: number;
  message: string;
}

/** On /u/<handle>: the public lab being looked at, read-only. Null in your own lab. */
export const PUB = /^\/u\/([a-z0-9-]+)\/?$/i.exec(location.pathname)?.[1]?.toLowerCase() ?? null;

/** In a public lab, reads go to that lab's read-only mirror of the API. */
function pubUrl(url: string) {
  if (!PUB || !url.startsWith('/api/') || url.startsWith('/api/u/') || url === '/api/session') return url;
  return `/api/u/${PUB}/${url.slice(5)}`;
}

export const photoUrl = (id: string) => pubUrl(`/api/photos/${encodeURIComponent(id)}`);

export async function api<T = J>(method: string, url: string, body?: BodyInit | null, headers: Record<string, string> = {}): Promise<T> {
  if (method === 'GET') url = pubUrl(url);
  let r: Response;
  try {
    r = await fetch(url, { method, body, headers: { 'X-Client': CID, ...headers } });
  } catch {
    throw { status: 0, message: "Can't reach the Seed & Flask server." } satisfies ApiError;
  }
  if (!r.ok) {
    let p: J = {};
    try {
      p = await r.json();
    } catch {
      /* not JSON */
    }
    throw { status: r.status, message: p.detail || p.title || `HTTP ${r.status}` } satisfies ApiError;
  }
  // 204, or a 202 with nothing to say
  const text = r.status === 204 ? '' : await r.text();
  return (text ? JSON.parse(text) : null) as T;
}

export function errText(e: unknown) {
  const err = e as Partial<ApiError> | undefined;
  if (!err?.status) return "Couldn't reach the server. Check your connection and try again.";
  if (err.status === 401) return 'You were signed out. Reload the page to sign in again.';
  return `Couldn't save: ${err.message}`;
}
