/*
 * The lab's client state: one module-level store, read by components through useStore().
 * Writes are optimistic: the UI updates at once, then the server's copy (or a rollback) lands.
 * Other devices' changes arrive as server-sent events.
 */
import { useSyncExternalStore } from 'react';
import { api, CID, errText, fromApi, PUB, toApi } from './api';
import type { CalItem, Exp, Grp, Log, Lot, Plant, Stock } from './types';
import { r1, today } from './util';

export interface Docs {
  exp: Exp;
  grp: Grp;
  plant: Plant;
  log: Log;
  lot: Lot;
  /** Every individually tracked plant (mothers and special plants), in a grow or not. */
  inv: Plant;
  /** Inventory lines: plants kept by count. */
  stock: Stock;
}
export type Kind = keyof Docs;

const PATHS: Record<Kind, string> = { exp: 'experiments', grp: 'groups', plant: 'plants', log: 'observations', lot: 'seed-lots', inv: 'plants', stock: 'stock' };

export const S: { [K in Kind]: Map<string, Docs[K]> } = {
  exp: new Map(), grp: new Map(), plant: new Map(), log: new Map(), lot: new Map(), inv: new Map(), stock: new Map(),
};

export const st = {
  loaded: { exp: false, lot: false, inv: false, stock: false, cal: false },
  loadFail: { lot: false, inv: false, stock: false },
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
  /** checking until the server answers; out shows the sign-in screen; public is someone's shared lab (/u/name), and gone one that isn't shared. */
  session: 'checking' as 'checking' | 'out' | 'in' | 'public' | 'gone',
  /** The shared lab being looked at. */
  pub: null as { name: string; handle: string } | null,
  user: null as SessionUser | null,
  /** Ways to sign in (Google, GitHub; development accounts in dev). */
  signIn: [] as SignInOption[],
  /** Couldn't ask the server who is signed in. */
  sessionErr: false,
};

export type SessionUser = { id: string; name: string; email: string | null; admin: boolean };
export type SignInOption = { id: string; name: string; url: string };

export async function loadSession() {
  try {
    const s = await api<{ canEdit: boolean; user: SessionUser | null; signIn: SignInOption[] }>('GET', '/api/session');
    st.canEdit = s.canEdit;
    st.user = s.user;
    st.signIn = s.signIn;
    st.session = s.user ? 'in' : 'out';
    st.sessionErr = false;
  } catch {
    // keep what we had; the first check retries until the server answers
    st.sessionErr = true;
  }
  emit();
}

/* ---------- your account ---------- */
export type Account = { name: string; email: string | null; handle: string | null; publicLab: boolean; publicBlocked: boolean; photoBytes: number; photoQuota: number };

export const loadAccount = () => api<Account>('GET', '/api/account');

export async function saveAccount(s: { name?: string; handle: string | null; publicLab: boolean }) {
  const a = await api<Account>('PUT', '/api/account', JSON.stringify(s), { 'Content-Type': 'application/json' });
  if (st.user) st.user = { ...st.user, name: a.name };
  emit();
  return a;
}

/** Deletes the account and the whole lab, then shows the sign-in screen. */
export async function deleteAccount() {
  await api('DELETE', '/api/account');
  location.replace('/');
}

/** Signs out here (the session is ended on the server) and goes back to the sign-in screen. */
export async function signOut() {
  try {
    await api('POST', '/api/logout');
  } catch {
    /* the reload shows whatever is true */
  }
  location.replace('/');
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
/* ---------- theme (per device) ---------- */
export const THEMES = [
  { id: 'system', name: 'System', band: '#15402d', bg: 'linear-gradient(90deg,#ffffff 50%,#0d1511 50%)', leaf: '#c4ef4f', ink: '#56685d', dots: ['#1f8a4c', '#c4501f', '#5fd38d'] },
  { id: 'light', name: 'Light', band: '#15402d', bg: '#ffffff', leaf: '#c4ef4f', ink: '#13201a', dots: ['#1f8a4c', '#c4501f', '#2d5fc4'] },
  { id: 'dark', name: 'Dark', band: '#0a2117', bg: '#0d1511', leaf: '#c4ef4f', ink: '#e4ede6', dots: ['#5fd38d', '#ff9466', '#86abff'] },
  { id: 'notebook', name: 'Lab notebook', band: '#1d2a44', bg: '#fbf8f1', leaf: '#f2c14e', ink: '#1d2a44', dots: ['#2a7a4b', '#c0571f', '#2d5fc4'] },
  { id: 'terracotta', name: 'Terracotta', band: '#7a3418', bg: '#fbf4ec', leaf: '#f0a868', ink: '#3a2418', dots: ['#4f7d3a', '#c4501f', '#3b65a8'] },
  { id: 'orchid', name: 'Orchid', band: '#4a2358', bg: '#fbf8fc', leaf: '#f6a6d1', ink: '#2b1d33', dots: ['#2f8a5a', '#a03ca0', '#3d5fc4'] },
  { id: 'greenhouse', name: 'Greenhouse night', band: '#0b2a2a', bg: '#0f1d1d', leaf: '#b7e07a', ink: '#d6e4dc', dots: ['#7fd6a0', '#f0a477', '#8ab8f0'] },
  { id: 'mocha', name: 'Mocha', band: '#11111b', bg: '#1e1e2e', leaf: '#a6e3a1', ink: '#cdd6f4', dots: ['#cba6f7', '#fab387', '#89b4fa'] },
  { id: 'growlight', name: 'Grow light', band: '#241a0d', bg: '#17120c', leaf: '#ffb547', ink: '#f1e2c6', dots: ['#c8d66a', '#ff9a5c', '#e39ac0'] },
  { id: 'contrast', name: 'High contrast', band: '#000000', bg: 'linear-gradient(90deg,#ffffff 50%,#000000 50%)', leaf: '#ffe600', ink: '#808080', dots: ['#006b2e', '#b33a00', '#4dff88'] },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];

export let theme: ThemeId = 'system';
try {
  const t = localStorage.getItem('pl.theme');
  if (THEMES.some((x) => x.id === t)) theme = t as ThemeId;
} catch {
  /* private mode */
}

/** The browser's own bar matches the header band. */
function syncThemeColor() {
  const band = getComputedStyle(document.documentElement).getPropertyValue('--band').trim();
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', band.startsWith('#') ? band : THEMES.find((x) => x.id === theme)!.band);
}

export function setTheme(t: ThemeId) {
  theme = t;
  if (t === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem('pl.theme', t);
  } catch {
    /* private mode: for this visit only */
  }
  syncThemeColor();
  emit();
}
if (typeof document !== 'undefined') queueMicrotask(syncThemeColor);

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
      if (k === 'exp' || k === 'grp' || k === 'log') calendarDirty();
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
  if (k === 'exp' || k === 'grp' || k === 'log') calendarDirty();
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

/** Archives or unarchives a grow. Archiving offers Undo. */
export async function setArchived(e: Exp, archived: boolean) {
  try {
    const r = await serial('exp' + e.id, () => api('POST', `/api/experiments/${e.id}/${archived ? 'archive' : 'unarchive'}`));
    S.exp.set(e.id, fromApi.exp(r));
    emit();
  } catch (err) {
    toast(errText(err));
    return;
  }
  if (archived) toast(`Archived “${e.name}”`, () => setArchived(e, false));
}

/* ---------- inventory counts ---------- */
const putLine = (line: unknown) => {
  const l = fromApi.stock(line);
  S.stock.set(l.id, l);
  emit();
  return l;
};

/** Moves a group's plants into the inventory line for its species and variety. One move per group: again edits it. */
export async function moveToStock(g: Grp, body: { species: string; variety: string; count: number; movedOn: string; note: string }) {
  const l = putLine(await serial('tostock' + g.id, () =>
    api('PUT', `/api/groups/${g.id}/stock`, JSON.stringify(body), { 'Content-Type': 'application/json' })));
  if (S.grp.has(g.id)) S.grp.set(g.id, { ...S.grp.get(g.id)!, stock: { stockId: l.id, count: body.count, movedOn: body.movedOn } });
  if (st.loaded.stock) loadStock(); // the line it came from, if it moved
  emit();
  return l;
}
export async function unmoveFromStock(g: Grp) {
  await serial('tostock' + g.id, () => api('DELETE', `/api/groups/${g.id}/stock`));
  if (S.grp.has(g.id)) S.grp.set(g.id, { ...S.grp.get(g.id)!, stock: null });
  if (st.loaded.stock) loadStock();
  emit();
}
/** Records a change to a line's count. amount: how many for bought/sold/died/gave-away, signed for other, the new total for recount. */
export async function recordMove(id: string, body: { stockId: string; movedOn: string; kind: string; amount: number; note: string }) {
  return putLine(await serial('move' + id, () =>
    api('PUT', `/api/stock-moves/${id}`, JSON.stringify(body), { 'Content-Type': 'application/json' })));
}
export async function deleteMove(stockId: string, id: string) {
  await serial('move' + id, () => api('DELETE', `/api/stock-moves/${id}`));
  return putLine(await api('GET', `/api/stock/${stockId}`));
}

/* ---------- reads ---------- */
function toMap<K extends Kind>(k: K, list: unknown[]): Map<string, Docs[K]> {
  const f = fromApi[k] as (j: unknown) => Docs[K];
  return new Map(list.map((x) => {
    const d = f(x);
    return [d.id, d];
  }));
}

/* ---------- calendar ---------- */
export let cal: CalItem[] = [];
let calT: ReturnType<typeof setTimeout> | undefined;
export async function loadCalendar() {
  try {
    cal = await api<CalItem[]>('GET', `/api/calendar?today=${today()}`);
    st.loaded.cal = true;
    emit();
  } catch {
    /* keep what we had */
  }
}
/** Grows, groups, log entries and tasks feed the calendar: refresh it shortly after they change. */
function calendarDirty() {
  clearTimeout(calT);
  calT = setTimeout(loadCalendar, 400);
}
/** Due today or overdue, and not done: the number on the Calendar tab. */
export const dueNow = () => cal.filter((i) => !i.done && (i.overdue || i.date <= today())).length;

export async function saveTask(id: string, body: { title: string; dueOn: string; experimentId: string | null; notes: string; done: boolean }) {
  await serial('task' + id, () => api('PUT', `/api/tasks/${id}`, JSON.stringify(body), { 'Content-Type': 'application/json' }));
  await loadCalendar();
}
export async function deleteTask(id: string) {
  await serial('task' + id, () => api('DELETE', `/api/tasks/${id}`));
  await loadCalendar();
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
const loading: Partial<Record<'lot' | 'inv' | 'stock', Promise<void> | null>> = {};
function loadKind(k: 'lot' | 'inv' | 'stock', url: string) {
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
export const loadStock = () => loadKind('stock', '/api/stock');

export type View = 'exps' | 'seeds' | 'plants' | 'stock' | 'tree' | 'cal' | 'admin';
export function viewOf(hash: string): View {
  const h = hash.slice(1);
  if (h.startsWith('tree-')) return 'tree';
  return h === 'seeds' ? 'seeds' : h === 'plants' ? 'plants' : h === 'inventory' ? 'stock' : h === 'calendar' ? 'cal' : h === 'admin' ? 'admin' : 'exps';
}

/** Starts whatever load the current page still needs. Safe to call on every render. */
export function ensureLoaded() {
  if (!st.loaded.exp) return;
  const view = viewOf(location.hash), cur = curId();
  if (view === 'seeds' && !st.loaded.lot && !st.loadFail.lot) loadLots();
  if (view === 'plants' && !st.loaded.inv && !st.loadFail.inv) loadInv();
  if (view === 'stock' && !st.loaded.stock && !st.loadFail.stock) loadStock();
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

/* ---------- quick picks for free-text fields, from everything entered so far ---------- */
export interface Suggestions {
  species: string[];
  scientific: string[];
  /** Common names with the scientific name most used with each. */
  names: { common: string; scientific: string }[];
  varieties: { species: string; variety: string }[];
  media: string[];
  locations: string[];
  storage: string[];
  suppliers: string[];
  origins: string[];
  pretreatments: string[];
}
export let sug: Suggestions = { species: [], scientific: [], names: [], varieties: [], media: [], locations: [], storage: [], suppliers: [], origins: [], pretreatments: [] };
/** The scientific name used before with this common name, if any. */
export const sciFor = (common: string) => sug.names.find((n) => n.common.toLowerCase() === common.trim().toLowerCase())?.scientific || '';

export async function loadSuggestions() {
  try {
    sug = await api<Suggestions>('GET', '/api/suggestions');
    emit();
  } catch {
    /* the fields still take free text */
  }
}

/* ---------- dialogs, confirm, toast ---------- */
export type Dialog =
  | { type: 'exp'; parentId?: string | null; cuttingsFrom?: string | null }
  | { type: 'grp' }
  | { type: 'log'; id?: string | null; about?: string }
  | { type: 'plant'; id?: string | null; kind: 'plant' | 'inv' }
  | { type: 'lot'; id?: string | null }
  | { type: 'stock'; id?: string | null }
  | { type: 'tostock'; groupId: string }
  | { type: 'task'; id?: string | null; date?: string; experimentId?: string | null }
  | { type: 'export' }
  | { type: 'account' }
  | { type: 'theme' }
  | { type: 'lists'; kind?: 'media' | 'pretreatments' | 'suppliers' | 'origins' | 'locations' | 'storage' }
  | { type: 'report' }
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

const READ_ONLY_DIALOGS = new Set(['export', 'photo', 'stock', 'theme', 'report']);
/** Whether this visitor can change things in the grow: signed in (or no password), and the grow isn't archived. */
export const canChange = (expId: string | null | undefined) => st.canEdit && !(expId && S.exp.get(expId)?.archivedAt);

export function openDialog(d: Dialog) {
  if (!st.loaded.exp) return;
  if (!st.canEdit && !READ_ONLY_DIALOGS.has(d.type)) return;
  // nothing in an archived grow opens for editing
  const cur = curId();
  if ((d.type === 'grp' || d.type === 'log' || (d.type === 'plant' && d.kind === 'plant')) && !canChange(cur)) return;
  if (d.type === 'plant' && d.id && d.kind === 'inv' && !canChange(S.inv.get(d.id)?.exp)) return;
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
/** Finds out who is signed in, then opens their lab. Signed out, nothing else loads: the sign-in screen shows. */
export async function start() {
  if (PUB) return startPublic();
  await loadSession();
  while (st.session === 'checking') {
    await new Promise((r) => setTimeout(r, 3000));
    await loadSession();
  }
  if (st.session === 'in') startLab();
}

/** Someone's shared lab: read-only, no live updates, no calendar. Anyone can look, signed in or not. */
async function startPublic() {
  for (;;) {
    try {
      st.pub = await api<{ name: string; handle: string }>('GET', `/api/u/${PUB}`);
      st.session = 'public';
      document.title = `${st.pub.name || st.pub.handle}'s lab · Seed & Flask`;
      break;
    } catch (e) {
      if ((e as { status?: number }).status === 404) {
        st.session = 'gone';
        emit();
        return;
      }
      st.sessionErr = true;
      emit();
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
  st.canEdit = false;
  emit();
  startLab();
}

function startLab() {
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
    } else if (h === '#inventory') {
      st.loadFail.stock = false;
      loadStock();
    } else if (!h.startsWith('#e-') && h !== '#admin') loadAll();
    emit();
  });

  if (PUB) {
    loadAll();
    return;
  }

  let pendingAll = false, pendingExp = false, pendingLots = false, pendingInv = false, pendingStock = false;
  let syncT: ReturnType<typeof setTimeout> | undefined;
  const es = new EventSource('/api/events');
  es.onopen = () => {
    const again = st.everLive;
    st.live = true;
    st.everLive = true;
    emit();
    if (again || !st.loaded.exp) loadAll();
    if (again) {
      // signed out elsewhere (or the session ran out): back to the sign-in screen
      loadSession();
      loadCalendar();
    }
    if (again) {
      st.loadFail.lot = st.loadFail.inv = st.loadFail.stock = false;
      st.expFail = null;
      if (st.loaded.lot) loadLots();
      if (st.loaded.inv) loadInv();
      if (st.loaded.stock) loadStock();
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
    if (m.entity === 'experiment' || m.entity === 'group' || m.entity === 'observation' || m.entity === 'task') calendarDirty();
    if (m.entity === 'task') return;
    if (m.entity === 'stock') {
      pendingStock = true;
      return schedule();
    }
    if (m.entity === 'seedlot') {
      if (cur && [...S.grp.values()].some((g) => g.lot === m.id)) pendingExp = true;
    } else if (m.entity === 'experiment' || !cur) pendingAll = true;
    else if (m.experimentId === cur) pendingExp = true;
    schedule();
  };
  function schedule() {
    clearTimeout(syncT);
    syncT = setTimeout(() => {
      const c = curId();
      if (pendingAll) loadAll();
      else if (pendingExp && c && st.expLoaded === c) loadExp(c);
      if (pendingLots && st.loaded.lot) loadLots();
      if (pendingInv && st.loaded.inv) loadInv();
      if (pendingStock && st.loaded.stock) loadStock();
      pendingAll = pendingExp = pendingLots = pendingInv = pendingStock = false;
    }, 250);
  }
  loadAll();
  loadCalendar();
  // the calendar's "today" moves on at midnight, and the weekly reminders with it
  setInterval(loadCalendar, 30 * 60 * 1000);
}
