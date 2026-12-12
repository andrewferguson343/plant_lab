/** A hybrid parent: a tracked plant, or just a name. */
export type Par = { plant: string | null; name: string; tag: string | null; exp: string | null } | null;

export interface Summary {
  groupCount?: number;
  plantCount?: number;
  observationCount?: number;
  species?: string | null;
  seedsSown?: number | null;
  sprouted?: number | null;
  alive?: number | null;
  germinationPct?: number | null;
  bestGroup?: string | null;
  bestGroupPct?: number | null;
  nextStratEnd?: string | null;
  lastObservedOn?: string | null;
}

export type ExpStatus = 'planning' | 'active' | 'done';

export interface Exp {
  id: string;
  name: string;
  hyp: string;
  status: ExpStatus;
  start: string | null;
  end: string | null;
  notes: string;
  flasked: boolean;
  flaskedOn: string | null;
  /** The flasked experiment this one is a replate of. */
  parent: string | null;
  parentName: string;
  createdAt: number;
  updatedAt: number;
  last?: number;
  sum: Summary;
}

export interface Strat {
  method: string;
  start?: string | null;
  days: number | null;
  /** Always °C; the UI converts. */
  temp: number | null;
}

export interface Grp {
  id: string;
  exp: string;
  name: string;
  control: boolean;
  color: number;
  species: string;
  variety: string;
  medium: string;
  strat: Strat;
  pre: string;
  sow: string | null;
  sown: number | null;
  loc: string;
  notes: string;
  p1: Par;
  p2: Par;
  lot: string | null;
  lotLabel: string;
  /** Grown from seed, or taken as cuttings from a mother plant. For cuttings, sow is the day they were taken and sown how many. */
  prop: 'seed' | 'cutting';
  mother: Par;
  createdAt: number;
  updatedAt: number;
}

/** A group of cuttings taken from a mother plant. */
export interface CuttingUse {
  groupId: string;
  groupName: string;
  experimentId: string;
  experimentName: string;
  takenOn: string | null;
  count: number | null;
}

export interface Plant {
  id: string;
  exp: string | null;
  grp: string | null;
  tag: string;
  status: string;
  since: string | null;
  notes: string;
  species: string;
  variety: string;
  loc: string;
  source: string;
  acq: string | null;
  lot: string | null;
  expName: string;
  grpName: string;
  grpSpecies: string;
  grpVariety: string;
  lotLabel: string;
  /** Marked as a mother plant. One with cuttings taken from it is a mother too: see isMother. */
  mother: boolean;
  cuttings: CuttingUse[];
  createdAt: number;
  updatedAt: number;
}

/** Cumulative totals for one group: g sprouted, a alive. */
export interface Count {
  g?: number;
  a?: number;
}

export interface Env {
  t?: number;
  rh?: number;
  light?: number;
  moist?: string;
}

export interface Log {
  id: string;
  exp: string;
  date: string;
  grp: string | null;
  plant: string | null;
  counts: Record<string, Count>;
  env: Env;
  note: string;
  photos: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SeedUse {
  groupId: string;
  experimentId: string;
  experimentName: string;
  groupName: string;
  seeds: number;
  sownOn: string | null;
  groupExists: boolean;
}

export interface Lot {
  id: string;
  species: string;
  variety: string;
  srcType: string;
  source: string;
  code: string;
  acquired: string | null;
  year: number | null;
  onHand: number;
  unit: string;
  low: number | null;
  germ: number | null;
  germOn: string | null;
  strat: Strat;
  storage: string;
  p1: Par;
  p2: Par;
  archived: boolean;
  notes: string;
  used: number;
  times: number;
  uses: SeedUse[];
  createdAt: number;
  updatedAt: number;
}
