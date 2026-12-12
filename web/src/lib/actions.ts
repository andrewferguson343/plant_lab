/* Deletes, each with an undo that re-saves what was removed. */
import { errText } from './api';
import { confirmDel, drop, emit, loadInv, picks, pool, put, S, st, toast } from './store';
import { grpsOf, logsOf, lotName, parLabel, plantExp, plantsOf, replatesOf } from './selectors';
import type { Exp, Grp, Lot, Par, Plant } from './types';
import { plural } from './util';

export async function deleteExp(e: Exp) {
  const gs = grpsOf(e.id), ls = logsOf(e.id), ps = plantsOf(e.id), rs = replatesOf(e.id);
  const np = plural(ps.length, 'plant');
  const ok = await confirmDel(
    `Delete “${e.name}” with ${plural(gs.length, 'group')} and ${plural(ls.length, 'log entry', 'log entries')}?`,
    ps.length ? `Keep its ${np} under Plants. Unticked, they're deleted too.` : null,
  );
  if (!ok) return;
  const keep = ps.length > 0 && ok.keep;
  try {
    await drop('exp', e.id, keep ? '?keepPlants=true' : '');
  } catch (err) {
    toast(errText(err));
    return;
  }
  // its replates stay, without a parent
  for (const r of rs) if (S.exp.has(r.id)) S.exp.set(r.id, { ...S.exp.get(r.id)!, parent: null, parentName: '' });
  if (st.loaded.inv) loadInv();
  location.hash = '';
  // Undo re-saves every plant from memory, which also moves kept plants back from the inventory.
  toast(keep ? `Deleted “${e.name}”. ${np} moved to Plants.` : `Deleted “${e.name}”`, async () => {
    try {
      await put('exp', e);
      await pool(gs.map((g) => () => put('grp', g)));
      await pool(ps.map((p) => () => put('plant', p)));
      await pool(ls.map((l) => () => put('log', l)));
      await pool(rs.filter((r) => S.exp.has(r.id)).map((r) => () => put('exp', { ...S.exp.get(r.id)!, parent: e.id, parentName: e.name })));
      if (st.loaded.inv) loadInv();
      st.expLoaded = null;
      location.hash = 'e-' + e.id;
    } catch (err) {
      toast(errText(err));
    }
  });
}

export async function deleteGrp(g: Grp) {
  const ps = plantsOf(g.exp).filter((p) => p.grp === g.id), pids = new Set(ps.map((p) => p.id)), ls = logsOf(g.exp);
  const own = ls.filter((l) => l.grp === g.id || (l.plant && pids.has(l.plant)));
  const shared = ls.filter((l) => !own.includes(l) && l.counts?.[g.id]);
  const np = plural(ps.length, 'plant');
  const ok = await confirmDel(
    `Delete group “${g.name}”? Its counts in ${plural(own.length + shared.length, 'log entry', 'log entries')} go with it.`,
    ps.length ? `Keep its ${np} in this experiment, without a group. Unticked, they're deleted too.` : null,
  );
  if (!ok) return;
  const keep = ps.length > 0 && ok.keep;
  try {
    await drop('grp', g.id, keep ? '?keepPlants=true' : '');
  } catch (err) {
    toast(errText(err));
    return;
  }
  for (const p of ps) {
    if (keep) S.plant.set(p.id, { ...p, grp: null, species: p.species || g.species, variety: p.variety || g.variety });
    else S.plant.delete(p.id);
  }
  for (const l of own) if (!keep || l.grp === g.id) S.log.delete(l.id);
  for (const l of shared) {
    const c = { ...l.counts };
    delete c[g.id];
    S.log.set(l.id, { ...l, counts: c });
  }
  emit();
  toast(keep ? `Deleted “${g.name}”. Its ${np} stay in the experiment.` : `Deleted “${g.name}”`, async () => {
    try {
      await put('grp', g);
      await pool(ps.map((p) => () => put('plant', p)));
      await pool([...own, ...shared].map((l) => () => put('log', l)));
    } catch (err) {
      toast(errText(err));
    }
  });
}

export async function deleteLot(l: Lot) {
  const hist = l.times ? ` Its record of ${plural(l.times, 'sowing')} goes with it; archiving keeps that.` : '';
  if (!(await confirmDel(`Delete ${lotName(l)}?${hist} Groups and plants grown from it keep their data.`))) return;
  try {
    await drop('lot', l.id);
  } catch (e) {
    toast(errText(e));
    return;
  }
  toast(`Deleted ${lotName(l)}`, async () => {
    try {
      await put('lot', { ...l, uses: [], used: 0, times: 0 });
    } catch (e) {
      toast(errText(e));
    }
  });
}

export async function deletePlant(p: Plant, kind: 'plant' | 'inv') {
  const ls = kind === 'plant' && p.exp ? logsOf(p.exp).filter((l) => l.plant === p.id) : [];
  if (kind === 'inv' && p.exp && !(await confirmDel(`Delete plant ${p.tag}? Any log entries about it in “${plantExp(p)}” go with it.`))) return;
  try {
    await drop(kind, p.id);
  } catch (e) {
    toast(errText(e));
    return;
  }
  for (const l of ls) S.log.delete(l.id);
  emit();
  toast(`Deleted plant ${p.tag}`, async () => {
    try {
      await put(kind, p);
      await pool(ls.map((l) => () => put('log', l)));
    } catch (e) {
      toast(errText(e));
    }
  });
}

export async function delLog(id: string) {
  const l = S.log.get(id);
  if (!l) return;
  try {
    await drop('log', id);
  } catch (e) {
    toast(errText(e));
    return;
  }
  toast('Entry deleted', () => {
    put('log', l).catch((e) => toast(errText(e)));
  });
}

/** Reads a parent field: an earlier value kept as is, a picked tracked plant, or free text. */
export function parIn(text: string, ...olds: Par[]): Par {
  const v = text.trim();
  if (!v) return null;
  for (const o of olds) if (o && v === parLabel(o)) return o;
  const p = picks.get(v);
  return p ? { plant: p.id, name: p.tag, tag: p.tag, exp: p.exp } : { plant: null, name: v, tag: null, exp: null };
}
