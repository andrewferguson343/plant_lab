import { useEffect, useState, type FormEvent } from 'react';
import { parIn } from '../lib/actions';
import { errText } from '../lib/api';
import { closeDialog, curId, loadInv, loadLots, loadPicks, picks, put, S, st, toast, type Dialog } from '../lib/store';
import { fmtQty, grpsOf, lotName, parLabel, pickLabel } from '../lib/selectors';
import type { Grp } from '../lib/types';
import { iv, num, stamp, today, uid } from '../lib/util';
import { LotOptions, Modal, MotherPicks } from '../components/ui';

/** A name not used by another group of the grow: "Tomato", then "Tomato 2". */
function freeName(base: string, taken: Set<string>) {
  if (!taken.has(base.toLowerCase())) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`.toLowerCase())) n++;
  return `${base} ${n}`;
}

/**
 * A new plant group: only where it comes from, how many and when. It starts from the grow's last group (how it was
 * grown, the mother, the date and count, the location), takes the next free colour, and gets its seed lot's cross and
 * stratification. Everything else is filled in on its card.
 */
export function GroupDialog({ d }: { d: Extract<Dialog, { type: 'grp' }> }) {
  const cur = curId()!;
  const groups = grpsOf(cur), prev = groups.at(-1);
  const [prop, setProp] = useState<Grp['prop']>(prev?.prop || 'seed');
  const [lotId, setLotId] = useState(prev?.lot && S.lot.get(prev.lot) && !S.lot.get(prev.lot)!.archived ? prev.lot : '');
  const [mother, setMother] = useState(parLabel(prev?.mother ?? null));
  const [count, setCount] = useState(iv(prev?.sown));
  const [on, setOn] = useState(prev?.sow || today());
  const [typed, setTyped] = useState<string | null>(null);
  const close = () => closeDialog(d);
  useEffect(() => {
    loadPicks(pickLabel);
    loadLots();
  }, []);

  const cut = prop === 'cutting';
  const lot = S.lot.get(lotId);
  const haveSeed = [...S.lot.values()].some((l) => !l.archived);
  const over = !cut && !!lot && lot.unit === 'seeds' && (num(count) || 0) > lot.onHand;
  const taken = new Set(groups.map((g) => g.name.toLowerCase()));
  const base = cut ? (picks.get(mother.trim())?.tag || mother.trim() ? `${picks.get(mother.trim())?.tag || mother.trim()} cuttings` : 'Cuttings') : lot?.species || '';
  const name = typed ?? (base ? freeName(base, taken) : '');

  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    if (!name.trim()) return toast('Give the group a name.');
    const used = new Set(groups.map((g) => g.color));
    const now = stamp();
    const doc: Grp = {
      id: uid(), exp: cur, name: name.trim(), color: [0, 1, 2, 3, 4, 5].find((c) => !used.has(c)) ?? 0, control: false,
      species: '', sci: '', variety: '', medium: '', strat: { method: 'none', start: null, days: null, temp: null },
      pre: '', sow: on || null, sown: num(count), loc: prev?.loc || '', notes: '', p1: null, p2: null,
      lot: null, lotLabel: '', prop, mother: null, stock: null, createdAt: now, updatedAt: now,
    };
    if (cut) {
      const m = parIn(mother, prev?.mother ?? null);
      if (!m) return toast('Pick or type the mother plant.');
      doc.mother = m;
      // a tracked mother names the plant; an untracked one keeps the last group's
      const p = picks.get(mother.trim());
      doc.species = p ? p.species || p.grpSpecies : prev?.prop === 'cutting' ? prev.species : '';
      doc.variety = p ? p.variety || (p.species ? '' : p.grpVariety) : prev?.prop === 'cutting' ? prev.variety : '';
    } else {
      if (!lot) return toast('Pick the seed lot this group is sown from.');
      if (over) return toast("That's more seeds than the lot has.");
      Object.assign(doc, {
        lot: lot.id, lotLabel: lotName(lot), species: lot.species, sci: lot.sci, variety: lot.variety, p1: lot.p1, p2: lot.p2,
        strat: { method: lot.strat.method, start: null, days: lot.strat.days, temp: lot.strat.temp },
      });
    }
    put('grp', doc).then(() => {
      if (st.loaded.lot) loadLots();
      if (st.loaded.inv && cut) loadInv(); // the mother's list of cuttings
    }).catch((err) => toast(errText(err)));
    close();
  };

  return (
    <Modal onClose={close}>
      <form onSubmit={submit}>
        <h2>New plant group</h2>
        <div className="seg" role="radiogroup" aria-label="Grown from">
          <label><input type="radio" name="prop" checked={!cut} onChange={() => setProp('seed')} /><span>Seed</span></label>
          <label><input type="radio" name="prop" checked={cut} onChange={() => setProp('cutting')} /><span>Cuttings</span></label>
        </div>
        {cut ? (
          <>
            <label>Mother plant<input required list="motherPicks" autoComplete="off" value={mother} onChange={(ev) => setMother(ev.target.value)} /></label>
            <MotherPicks />
          </>
        ) : haveSeed || lot ? (
          <label>Seed lot
            <select required value={lotId} onChange={(ev) => setLotId(ev.target.value)}>
              <LotOptions required current={lotId || null} />
            </select>
          </label>
        ) : (
          <p className="hint stale">No seed in inventory yet. Add the seed under <a href="#seeds">Seeds</a> first.</p>
        )}
        <div className="two">
          <label>{cut ? 'Cuttings taken' : 'Seeds sown'}<input type="number" min={0} inputMode="numeric" value={count} onChange={(ev) => setCount(ev.target.value)} /></label>
          <label>{cut ? 'Taken on' : 'Sown on'}<input type="date" required value={on} onChange={(ev) => setOn(ev.target.value)} /></label>
        </div>
        {lot && !cut && lot.unit === 'seeds' && (
          <p className={`hint${over ? ' stale' : ''}`} style={{ marginTop: -6 }}>
            {over ? `That's more than the lot has (${fmtQty(lot.onHand, 'seeds')}).` : `${fmtQty(lot.onHand - (num(count) || 0), 'seeds')} left in the lot after sowing.`}
          </p>
        )}
        <label>Group name<input required maxLength={80} value={name} placeholder={cut ? '' : 'Named after the seed you pick'}
          onChange={(ev) => setTyped(ev.target.value)} /></label>
        <p className="hint">Stratification, medium, treatment, colour and the rest go on the group's card.</p>
        <footer>
          <button type="button" onClick={close}>Cancel</button>
          <button className="pri" type="submit" disabled={!cut && !haveSeed && !lot}>Add group</button>
        </footer>
      </form>
    </Modal>
  );
}
