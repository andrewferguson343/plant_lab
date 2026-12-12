import { useEffect } from 'react';
import { Empty } from './components/Empty';
import { ExperimentsList } from './components/ExperimentsList';
import { ExperimentView } from './components/ExperimentView';
import { Header } from './components/Header';
import { PlantsView } from './components/PlantsView';
import { SeedsView } from './components/SeedsView';
import { Gate } from './components/ui';
import { ExpDialog } from './dialogs/ExpDialog';
import { GroupDialog } from './dialogs/GroupDialog';
import { LogDialog } from './dialogs/LogDialog';
import { LotDialog } from './dialogs/LotDialog';
import { ConfirmDialog, ExportDialog, PhotoDialog, ToastBar } from './dialogs/Misc';
import { PlantDialog } from './dialogs/PlantDialog';
import { curId, ensureLoaded, S, st, ui, useStore, viewOf } from './lib/store';

/* Pages are picked by the URL hash: # experiments, #e-<id> one experiment, #seeds, #plants. */
function Page({ view, cur }: { view: ReturnType<typeof viewOf>; cur: string | null }) {
  if (!st.loaded.exp) return <Gate msg={st.loadErr ? "Can't reach the Plant lab server. Retrying…" : 'Opening your lab…'} />;
  if (view === 'seeds') {
    if (st.loaded.lot) return <SeedsView />;
    return <Gate msg={st.loadFail.lot ? "Couldn't load the seed inventory. It will retry when the connection is back." : 'Opening seed inventory…'} />;
  }
  if (view === 'plants') {
    if (st.loaded.inv) return <PlantsView />;
    return <Gate msg={st.loadFail.inv ? "Couldn't load your plants. It will retry when the connection is back." : 'Opening plants…'} />;
  }
  if (!S.exp.size) return <Empty />;
  if (!cur) return <ExperimentsList />;
  if (st.expLoaded !== cur) {
    return <Gate msg={st.expFail === cur ? "Couldn't load this experiment. It will retry when the connection is back." : 'Opening experiment…'} />;
  }
  return <ExperimentView key={cur} id={cur} />;
}

let dialogKey = 0;
const keys = new WeakMap<object, number>();
/** Each opening of a dialog gets a fresh component, so its form starts from the record as it is now. */
function ActiveDialog() {
  const d = ui.dialog;
  if (!d) return null;
  if (!keys.has(d)) keys.set(d, ++dialogKey);
  const key = keys.get(d);
  switch (d.type) {
    case 'exp': return <ExpDialog key={key} d={d} />;
    case 'grp': return curId() ? <GroupDialog key={key} d={d} /> : null;
    case 'log': return curId() ? <LogDialog key={key} d={d} /> : null;
    case 'plant': return <PlantDialog key={key} d={d} />;
    case 'lot': return <LotDialog key={key} d={d} />;
    case 'export': return <ExportDialog key={key} d={d} />;
    case 'photo': return <PhotoDialog key={key} d={d} />;
  }
}

let confirmKey = 0;
const confirmKeys = new WeakMap<object, number>();

export function App() {
  useStore();
  const view = viewOf(location.hash), cur = curId();
  useEffect(() => ensureLoaded());
  const c = ui.confirm;
  if (c && !confirmKeys.has(c)) confirmKeys.set(c, ++confirmKey);
  return (
    <>
      <Header view={view} cur={cur} />
      <main>
        <Page view={view} cur={cur} />
      </main>
      <ActiveDialog />
      {c && <ConfirmDialog key={confirmKeys.get(c)} />}
      <ToastBar />
    </>
  );
}
