/*
 * The lab's client state: one module-level store, read by components through useStore().
 * Writes are optimistic: the UI updates at once, then the server's copy (or a rollback) lands.
 * Other devices' changes arrive as server-sent events.
 */
import { useSyncExternalStore } from 'react';
import { api, CID, fromApi, toApi } from './api';
import type { Exp, Grp, Log, Lot, Plant } from './types';
import { r1 } from './util';

export interface Docs {
  exp: Exp;
  grp: Grp;
  plant: Plant;
  log: Log;
  lot: Lot;
  /** The plant inventory: every plant, in an experiment or not. */
  inv: Plant;
}
export type Kind = keyof Docs;

const PATHS: Record<Kind, string> = { exp: 'experiments', grp: 'groups', plant: 'plants', log: 'observations', lot: 'seed-lots', inv: 'plants' };

export const S: { [K in Kind]: Map<string, Docs[K]> } = {
  exp: new Map(), grp: new Map(), plant: new Map(), log: new Map(), lot: new Map(), inv: new Map(),
};

export const st = {
  loaded: { exp: false, lot: false, inv: false },
  loadFail: { lot: false, inv: false },
  loadErr: false,
  /** The experiment whose groups, plants and log are in S. */
  expLoaded: null as string | null,
  expLoading: null as string | null,
  expFail: null as string | null,
  inflight: 0,
  live: false,
  everLive: false,
  /** Whether this visitor can change data. Off until the server says otherwise. */
  canEdit: false,
  /** Whether signing in would let them (the lab is public to read, and has a password). */
  canSignIn: false,
};

export async function loadSession() {
  try {
    const s = await api<{ canEdit: boolean; canSignIn: boolean }>('GET', '/api/session');
    st.canEdit = s.canEdit;
    st.canSignIn = s.canSignIn;
  } catch {
    /* keep what we had */
  }
  emit();
}

/** Asks the browser to prompt for the lab password; it then sends it with every /api request. */
export async function signIn() {
  try {
    await api('GET', '/api/sign-in');
  } catch {
    /* prompt cancelled or wrong password */
  }
  await loadSession();
  if (!st.canEdit) toast('Not signed in.');
}

/* ---------- subscription ---------- */
let version = 0;
const subs = new Set<() => void>();
export function emit() {
  version++;
  for (const f of subs) f();
}
const subscribe = (f: () => void) => {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
};
export const useStore = () => useSyncExternalStore(subscribe, () => version);

/** The experiment the page is on, from the URL (#e-<id>), if it exists. */
export function curId(): string | null {
  const h = location.hash.slice(1);
  return h.startsWith('e-') && S.exp.has(h.slice(2)) ? h.slice(2) : null;
}

/* ---------- temperature unit (stored in °C) ---------- */
export let unit: 'F' | 'C' = 'F';
try {
  unit = localStorage.getItem('pl.unit') === 'C' ? 'C' : 'F';
} catch {
  /* private mode */
}
export function setUnit(u: 'F' | 'C') {
  unit = u;
  try {
    localStorage.setItem('pl.unit', u);
  } catch {
    /* private mode */
  }
  emit();
}
/** Converts a displayed temperature between units, for a field the user already filled in. */
export const convertShown = (v: number, from: 'F' | 'C', to: 'F' | 'C') => (from === to ? v : to === 'C' ? r1(((v - 32) * 5) / 9) : r1((v * 9) / 5 + 32));
export const toC = (v: number | null) => (v == null ? null : unit === 'F' ? r1(((v - 32) * 5) / 9) : v);
export const fromC = (c: number | null) => (c == null ? null : unit === 'F' ? r1((c * 9) / 5 + 32) : r1(c));
export const fmtT = (c: number | null | undefined) => (c == null ? '' : `${Math.round(fromC(c)!)}°${unit}`);

/* ---------- writes ---------- */
const queue = new Map<string, Promise<unknown>>();
/** Runs writes to the same record one after another, so they land in order. */
async function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  st.inflight++;
  emit();
  const p = (queue.get(key) || Promise.resolve()).catch(() => {}).then(fn);
  queue.set(key, p);
  try {
    return await p;
  } finally {
    st.inflight--;
    emit();
  }
}

export function put<K extends Kind>(k: K, doc: Docs[K]): Promise<Docs[K]> {
  const m = S[k] as Map<string, Docs[K]>;
  const had = m.has(doc.id), prev = m.get(doc.id);
  m.set(doc.id, doc);
  emit();
  const body = JSON.stringify((toApi[k] as (d: Docs[K]) => unknown)(doc));
  return serial(k + doc.id, () => api('PUT', `/api/${PATHS[k]}/${doc.id}`, body, { 'Content-Type': 'application/json' }))
    .then((r) => {
      const d = (fromApi[k] as (j: unknown) => Docs[K])(r);
      if (m.has(d.id)) m.set(d.id, d);
      emit();
      return d;
    })
    .catch((e) => {
      if (had) m.set(doc.id, prev!);
      else m.delete(doc.id);
      emit();
      throw e;
    });
}

export function drop<K extends Kind>(k: K, id: string, qs = ''): Promise<unknown> {
  const m = S[k] as Map<string, Docs[K]>;
  const prev = m.get(id);
  m.delete(id);
  emit();
  return serial(k + id, () => api('DELETE', `/api/${PATHS[k]}/${id}${qs}`)).catch((e) => {
    if (prev) m.set(id, prev);
    emit();
    throw e;
  });
}

/** Runs async tasks n at a time. */
export async function pool(tasks: (() => Promise<unknown>)[], n = 4) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, tasks.length) }, async () => {
    while (i < tasks.length) await tasks[i++]();
  }));
}

/* ---------- reads ---------- */
function toMap<K extends Kind>(k: K, list: unknown[]): Map<string, Docs[K]> {
  const f = fromApi[k] as (j: unknown) => Docs[K];
  return new Map(list.map((x) => {
    const d = f(x);
    return [d.id, d];
  }));
}

export async function loadAll() {
  try {
    S.exp = toMap('exp', await api('GET', '/api/experiments'));
    st.loaded.exp = true;
    st.loadErr = false;
  } catch {
    st.loadErr = true;
  }
  emit();
  const cur = curId();
  if (st.expLoaded && st.expLoaded === cur) loadExp(cur);
}

export async function loadExp(id: string) {
  if (st.expLoading === id) return;
  st.expLoading = id;
  try {
    const [g, p, o] = await Promise.all(['groups', 'plants', 'observations'].map((c) => api('GET', `/api/experiments/${id}/${c}`)));
    if (curId() !== id) return;
    S.grp = toMap('grp', g);
    S.plant = toMap('plant', p);
    S.log = toMap('log', o);
    st.expLoaded = id;
    st.expFail = null;
  } catch {
    if (curId() === id && st.expLoaded !== id) st.expFail = id;
  } finally {
    if (st.expLoading === id) st.expLoading = null;
    emit();
  }
}

/* Inventory lists load on demand: one request in flight per kind, failures remembered so the page doesn't spin. */
const loading: Partial<Record<'lot' | 'inv', Promise<void> | null>> = {};
function loadKind(k: 'lot' | 'inv', url: string) {
  return (loading[k] ||= (async () => {
    try {
      S[k] = toMap(k, await api('GET', url)) as never;
      st.loaded[k] = true;
      st.loadFail[k] = false;
    } catch {
      st.loadFail[k] = true;
    } finally {
      loading[k] = null;
      emit();
    }
  })());
}
export const loadLots = () => loadKind('lot', '/api/seed-lots');
export const loadInv = () => loadKind('inv', '/api/plants');

export type View = 'exps' | 'seeds' | 'plants';
export function viewOf(hash: string): View {
  const h = hash.slice(1);
  return h === 'seeds' ? 'seeds' : h === 'plants' ? 'plants' : 'exps';
}

/** Starts whatever load the current page still needs. Safe to call on every render. */
export function ensureLoaded() {
  if (!st.loaded.exp) return;
  const view = viewOf(location.hash), cur = curId();
  if (view === 'seeds' && !st.loaded.lot && !st.loadFail.lot) loadLots();
  if (view === 'plants' && !st.loaded.inv && !st.loadFail.inv) loadInv();
  if (view === 'exps' && cur && st.expLoaded !== cur && st.expFail !== cur) loadExp(cur);
}

/* ---------- plant picks for hybrid parents ---------- */
export let picks = new Map<string, Plant>();
export async function loadPicks(label: (p: Plant) => string) {
  try {
    const all = (await api<unknown[]>('GET', '/api/plants')).map(fromApi.plant);
    picks = new Map(all.map((p) => [label(p), p]));
    emit();
  } catch {
    /* the field still takes free text */
  }
}

/* ---------- dialogs, confirm, toast ---------- */
export type Dialog =
  | { type: 'exp'; id?: string | null; parentId?: string | null }
  | { type: 'grp'; id?: string | null }
  | { type: 'log'; id?: string | null; about?: string }
  | { type: 'plant'; id?: string | null; kind: 'plant' | 'inv' }
  | { type: 'lot'; id?: string | null }
  | { type: 'export' }
  | { type: 'photo'; id: string };

export interface Confirm {
  msg: string;
  keepLabel: string | null;
  resolve: (v: false | { keep: boolean }) => void;
}

export interface Toast {
  msg: string;
  undo?: () => void;
  key: number;
}

export const ui = {
  dialog: null as Dialog | null,
  confirm: null as Confirm | null,
  toast: null as Toast | null,
};

const READ_ONLY_DIALOGS = new Set(['export', 'photo']);
export function openDialog(d: Dialog) {
  if (!st.loaded.exp) return;
  if (!st.canEdit && !READ_ONLY_DIALOGS.has(d.type)) return;
  ui.dialog = d;
  emit();
}
/** Closes d, or whatever is open. Passing d keeps a stale close from closing a newer dialog. */
export function closeDialog(d?: Dialog) {
  if (!d || ui.dialog === d) {
    ui.dialog = null;
    emit();
  }
}

/** Asks before deleting. With keepLabel, offers a "keep the plants" checkbox, on by default. */
export function confirmDel(msg: string, keepLabel?: string | null): Promise<false | { keep: boolean }> {
  ui.confirm?.resolve(false);
  return new Promise((res) => {
    const c: Confirm = {
      msg,
      keepLabel: keepLabel || null,
      resolve: (v) => {
        if (ui.confirm === c) ui.confirm = null;
        emit();
        res(v);
      },
    };
    ui.confirm = c;
    emit();
  });
}

let tTimer: ReturnType<typeof setTimeout> | null = null, tExpire: (() => void) | null = null, tKey = 0;
export function toast(msg: string, undo?: () => void, onExpire?: () => void) {
  if (tTimer) {
    clearTimeout(tTimer);
    const f = tExpire;
    tExpire = null;
    f?.();
  }
  ui.toast = { msg, undo, key: ++tKey };
  tExpire = onExpire || null;
  tTimer = setTimeout(() => {
    tTimer = null;
    ui.toast = null;
    emit();
    const f = tExpire;
    tExpire = null;
    f?.();
  }, undo ? 8000 : 4500);
  emit();
}
export function runUndo() {
  const t = ui.toast;
  if (tTimer) clearTimeout(tTimer);
  tTimer = null;
  tExpire = null;
  ui.toast = null;
  emit();
  t?.undo?.();
}

/* ---------- live sync and navigation ---------- */
export function start() {
  window.addEventListener('hashchange', () => {
    ui.dialog = null;
    ui.confirm?.resolve(false);
    window.scrollTo(0, 0);
    const h = location.hash;
    st.expFail = null;
    if (h === '#seeds') {
      st.loadFail.lot = false;
      loadLots();
    } else if (h === '#plants') {
      st.loadFail.inv = false;
      loadInv();
    } else if (!h.startsWith('#e-')) loadAll();
    emit();
  });

  let pendingAll = false, pendingExp = false, pendingLots = false, pendingInv = false;
  let syncT: ReturnType<typeof setTimeout> | undefined;
  const es = new EventSource('/api/events');
  es.onopen = () => {
    const again = st.everLive;
    st.live = true;
    st.everLive = true;
    emit();
    if (again || !st.loaded.exp) loadAll();
    if (again) loadSession();
    if (again) {
      st.loadFail.lot = st.loadFail.inv = false;
      st.expFail = null;
      if (st.loaded.lot) loadLots();
      if (st.loaded.inv) loadInv();
    }
  };
  es.onerror = () => {
    st.live = false;
    emit();
  };
  es.onmessage = (ev) => {
    let m: { source?: string; entity?: string; id?: string; experimentId?: string };
    try {
      m = JSON.parse(ev.data);
    } catch {
      return;
    }
    if (m.source === CID) return;
    const cur = curId();
    // groups move seed stock and rename sowing history; plants, groups and experiments show in the plant list
    if (m.entity === 'seedlot' || m.entity === 'group' || m.entity === 'experiment') pendingLots = true;
    if (m.entity === 'plant' || m.entity === 'group' || m.entity === 'experiment') pendingInv = true;
    if (m.entity === 'seedlot') {
      if (cur && [...S.grp.values()].some((g) => g.lot === m.id)) pendingExp = true;
    } else if (m.entity === 'experiment' || !cur) pendingAll = true;
    else if (m.experimentId === cur) pendingExp = true;
    clearTimeout(syncT);
    syncT = setTimeout(() => {
      const c = curId();
      if (pendingAll) loadAll();
      else if (pendingExp && c && st.expLoaded === c) loadExp(c);
      if (pendingLots && st.loaded.lot) loadLots();
      if (pendingInv && st.loaded.inv) loadInv();
      pendingAll = pendingExp = pendingLots = pendingInv = false;
    }, 250);
  };
  loadSession();
  loadAll();
}
