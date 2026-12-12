export const pad = (n: number) => String(n).padStart(2, '0');
export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(new Date());
/** Parses a yyyy-mm-dd date as local midnight. */
export const pd = (s: string) => {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d);
};
/** Whole days from a to b. */
export const dd = (a: string, b: string) => Math.round((pd(b).getTime() - pd(a).getTime()) / 864e5);
export const addDays = (s: string, n: number) => {
  const d = pd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const fd = (s?: string | null) => (s ? pd(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '');
export const fdy = (s?: string | null) =>
  s ? pd(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';

/** A v4 UUID. crypto.randomUUID needs a secure context, and the lab is often reached over plain HTTP on a LAN. */
export const uid = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
export const num = (v: unknown): number | null => {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
export const r1 = (v: number) => Math.round(v * 10) / 10;
export const stamp = () => Date.now();
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** Value for an <input>: '' for null. */
export const iv = (v: unknown) => (v == null ? '' : String(v));
export const matches = (q: string, vals: unknown[]) => !q || vals.some((v) => String(v ?? '').toLowerCase().includes(q));
