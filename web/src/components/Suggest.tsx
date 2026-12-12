import { useEffect } from 'react';
import { loadSuggestions, sug } from '../lib/store';

/** Common media, offered until you have used your own. */
const MEDIA = ['Seed-starting mix', 'Peat + perlite 1:1', 'Coco coir', 'Coco coir + perlite', 'Vermiculite', 'Perlite', 'Sand',
  'Paper towel', 'Sphagnum moss', 'Rockwool', 'Peat pellet', 'Agar'];

/**
 * Datalists for a form's free-text fields, filled from everything entered before. Inputs use them with
 * list="sug-species", "sug-sci", "sug-variety" (varieties of the species typed), "sug-media", "sug-loc",
 * "sug-storage", "sug-suppliers" and "sug-origins".
 */
export function Suggest({ species = '' }: { species?: string }) {
  useEffect(() => {
    loadSuggestions();
  }, []);
  const sp = species.trim().toLowerCase();
  const varieties = [...new Set(sug.varieties.filter((v) => !sp || v.species.toLowerCase() === sp).map((v) => v.variety))];
  const used = new Set(sug.media.map((m) => m.toLowerCase()));
  const media = [...sug.media, ...MEDIA.filter((m) => !used.has(m.toLowerCase()))];
  const list = (id: string, values: string[]) => (
    <datalist id={id}>{values.map((v) => <option key={v} value={v} />)}</datalist>
  );
  return (
    <>
      {list('sug-species', sug.species)}
      {list('sug-sci', sug.scientific)}
      {list('sug-variety', varieties)}
      {list('sug-media', media)}
      {list('sug-loc', sug.locations)}
      {list('sug-storage', sug.storage)}
      {list('sug-suppliers', sug.suppliers)}
      {list('sug-origins', sug.origins)}
    </>
  );
}
