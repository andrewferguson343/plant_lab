import { useEffect, useState, type FormEvent } from 'react';
import { parIn } from '../lib/actions';
import { errText } from '../lib/api';
import { closeDialog, loadLots, loadPicks, picks, put, S, st, toast, type Dialog } from '../lib/store';
import { fmtQty, lotName, pickLabel, replatesOf } from '../lib/selectors';
import type { Exp, Grp } from '../lib/types';
import { num, stamp, today, uid } from '../lib/util';
import { LotOptions, Modal, MotherPicks } from '../components/ui';

/**
 * A new grow, or a new replate of a flasked grow (parentId). Only what a grow can't start without: a new grow
 * that isn't a replate starts from seed in the seed inventory, or from cuttings of a mother plant (cuttingsFrom
 * preselects one), and that becomes its first plant group. Everything else is filled in on the grow's page.
 */
export function ExpDialog({ d }: { d: Extract<Dialog, { type: 'exp' }> }) {
  const par = d.parentId ? S.exp.get(d.parentId) ?? null : null;
  const mom = d.cuttingsFrom ? S.inv.get(d.cuttingsFrom) ?? S.plant.get(d.cuttingsFrom) ?? null : null;
  const [from, setFrom] = useState<'seed' | 'cutting'>(mom ? 'cutting' : 'seed');
  const [lotId, setLotId] = useState('');
  const [mother, setMother] = useState(mom ? pickLabel(mom) : '');
  const [count, setCount] = useState('');
  const [on, setOn] = useState(today());
  // the name follows what it's grown from until it's typed over
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const close = () => closeDialog(d);
  useEffect(() => {
    if (par) return;
    loadPicks(pickLabel);
    loadLots();
  }, []);

  const lot = lotId ? S.lot.get(lotId) : undefined;
  const haveSeed = [...S.lot.values()].some((l) => !l.archived);
  const overSown = !!lot && lot.unit === 'seeds' && (num(count) || 0) > lot.onHand;
  const momTag = mom && mother === pickLabel(mom) ? mom.tag : picks.get(mother.trim())?.tag || mother.trim();
  const auto = par ? `${par.name} replate ${replatesOf(par.id).length + 1}` : from === 'seed' ? lot?.species || '' : momTag ? `${momTag} cuttings` : '';
  const name = typed ?? auto;

  const grow = (id: string, now: number): Exp => ({
    id, name: name.trim(), hyp: par ? par.hyp : '', status: on > today() ? 'planning' : 'active', start: on || null, end: null, notes: '',
    flasked: false, flaskedOn: null, parent: par?.id || null, parentName: par?.name || '', archivedAt: null, sum: {}, createdAt: now, updatedAt: now,
  });

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!name.trim()) return toast('Give the grow a name.');
    const id = uid(), now = stamp();
    if (par) {
      put('exp', grow(id, now)).catch((err) => toast(errText(err)));
      close();
      location.hash = 'e-' + id;
      return;
    }
    const blank = {
      id: uid(), exp: id, control: false, color: 0, medium: '', strat: { method: 'none', start: null, days: null, temp: null },
      pre: '', loc: '', notes: '', p1: null, p2: null, stock: null, sow: on || null, sown: num(count), createdAt: now, updatedAt: now,
    };
    let group: Grp;
    if (from === 'seed') {
      if (!lot) return toast('Pick the seed lot to sow from. Add the seed under Seeds first.');
      if (overSown) return toast("That's more seeds than the lot has.");
      group = {
        ...blank, name: lot.species || 'Seed', species: lot.species, sci: lot.sci, variety: lot.variety,
        p1: lot.p1, p2: lot.p2, lot: lot.id, lotLabel: lotName(lot), prop: 'seed', mother: null,
        strat: { method: lot.strat.method, start: null, days: lot.strat.days, temp: lot.strat.temp },
      };
    } else {
      const momPar = mom ? { plant: mom.id, name: mom.tag, tag: mom.tag, exp: mom.exp } : null;
      const m = parIn(mother, momPar);
      if (!m) return toast('Pick or type the mother plant.');
      const p = m.plant ? (mom?.id === m.plant ? mom : picks.get(mother.trim())) : undefined;
      group = {
        ...blank, name: 'Cuttings', species: p ? p.species || p.grpSpecies : '', sci: '',
        variety: p ? p.variety || (p.species ? '' : p.grpVariety) : '', lot: null, lotLabel: '', prop: 'cutting', mother: m,
      };
    }
    // the grow first, so its group never arrives before it
    setBusy(true);
    try {
      await put('exp', grow(id, now));
      await put('grp', group);
      if (st.loaded.lot) loadLots(); // the seed it took
    } catch (err) {
      toast(errText(err));
      setBusy(false);
      return;
    }
    close();
    location.hash = 'e-' + id;
  };

  const nameField = (
    <label>Name<input required maxLength={120} value={name} placeholder={from === 'seed' && !par ? 'Named after the seed you pick' : ''}
      onChange={(ev) => setTyped(ev.target.value)} /></label>
  );

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>{par ? `Replate “${par.name}”` : 'New grow'}</h2>
        {par ? (
          <>
            {nameField}
            <label>Replated on<input type="date" required value={on} onChange={(ev) => setOn(ev.target.value)} /></label>
          </>
        ) : (
          <>
            <div className="seg" role="radiogroup" aria-label="Start from">
              <label><input type="radio" name="from" checked={from === 'seed'} onChange={() => setFrom('seed')} /><span>Seed</span></label>
              <label><input type="radio" name="from" checked={from === 'cutting'} onChange={() => setFrom('cutting')} /><span>Cuttings</span></label>
            </div>
            {from === 'seed' ? (
              haveSeed || lot ? (
                <>
                  <label>Seed lot
                    <select required value={lotId} onChange={(ev) => setLotId(ev.target.value)}>
                      <LotOptions required current={lotId || null} />
                    </select>
                  </label>
                  <div className="two">
                    <label>Seeds sown<input type="number" min={0} inputMode="numeric" value={count} onChange={(ev) => setCount(ev.target.value)} /></label>
                    <label>Sown on<input type="date" required value={on} onChange={(ev) => setOn(ev.target.value)} /></label>
                  </div>
                  {lot && lot.unit === 'seeds' && (
                    <p className={`hint${overSown ? ' stale' : ''}`} style={{ marginTop: -6 }}>
                      {overSown ? `That's more than the lot has (${fmtQty(lot.onHand, 'seeds')}).` : `${fmtQty(lot.onHand - (num(count) || 0), 'seeds')} left in the lot after sowing.`}
                    </p>
                  )}
                </>
              ) : (
                <p className="hint stale">No seed in inventory yet. Add the seed under <a href="#seeds">Seeds</a> first, then start the grow.</p>
              )
            ) : (
              <>
                <label>Mother plant<input required list="motherPicks" autoComplete="off" value={mother} onChange={(ev) => setMother(ev.target.value)} /></label>
                <MotherPicks />
                <div className="two">
                  <label>Cuttings taken<input type="number" min={0} inputMode="numeric" value={count} onChange={(ev) => setCount(ev.target.value)} /></label>
                  <label>Taken on<input type="date" required value={on} onChange={(ev) => setOn(ev.target.value)} /></label>
                </div>
              </>
            )}
            {nameField}
          </>
        )}
        <p className="hint">
          {par ? 'Description, notes and groups go on the grow page.' : 'Stratification, medium, parents, notes and more groups go on the grow page, whenever you get to them.'}
        </p>
        <footer>
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={busy || (!par && from === 'seed' && !haveSeed && !lot)}>{par ? 'Create replate' : 'Start grow'}</button>
        </footer>
      </form>
    </Modal>
  );
}
