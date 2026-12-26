import { useEffect } from 'react';
import { AdminView } from './components/AdminView';
import { Empty } from './components/Empty';
import { ExperimentsList } from './components/ExperimentsList';
import { ExperimentView } from './components/ExperimentView';
import { Brand, Header } from './components/Header';
import { InventoryView } from './components/InventoryView';
import { CalendarView } from './components/CalendarView';
import { parseTree, TreeView } from './components/TreeView';
import { PlantsView } from './components/PlantsView';
import { SeedsView } from './components/SeedsView';
import { SignIn } from './components/SignIn';
import { Gate } from './components/ui';
import { ExpDialog } from './dialogs/ExpDialog';
import { GroupDialog } from './dialogs/GroupDialog';
import { LogDialog } from './dialogs/LogDialog';
import { LotDialog } from './dialogs/LotDialog';
import { ConfirmDialog, ExportDialog, PhotoDialog, ToastBar } from './dialogs/Misc';
import { PlantDialog } from './dialogs/PlantDialog';
import { StockDialog } from './dialogs/StockDialog';
import { AccountDialog } from './dialogs/AccountDialog';
import { ThemeDialog } from './dialogs/ThemeDialog';
import { ListsDialog } from './dialogs/ListsDialog';
import { ReportDialog } from './dialogs/ReportDialog';
import { TaskDialog } from './dialogs/TaskDialog';
import { ToStockDialog } from './dialogs/ToStockDialog';
import { curId, ensureLoaded, S, st, ui, useStore, viewOf } from './lib/store';

/* Pages are picked by the URL hash: # grows, #e-<id> one grow, #inventory, #plants, #seeds. */
function Page({ view, cur }: { view: ReturnType<typeof viewOf>; cur: string | null }) {
  if (st.session === 'checking') return <Gate msg={st.sessionErr ? "Can't reach the Seed & Flask server. Retrying…" : 'Opening your lab…'} />;
  if (st.session === 'out') return <SignIn />;
  if (st.session === 'gone') return <Gate msg="This lab isn't shared, or the link is wrong." />;
  if (st.session === 'public' && (view === 'cal')) return <Gate msg="The calendar isn't shared." />;
  if (!st.loaded.exp) return <Gate msg={st.loadErr ? "Can't reach the Seed & Flask server. Retrying…" : 'Opening your lab…'} />;
  if (view === 'seeds') {
    if (st.loaded.lot) return <SeedsView />;
    return <Gate msg={st.loadFail.lot ? "Couldn't load the seed inventory. It will retry when the connection is back." : 'Opening seed inventory…'} />;
  }
  if (view === 'cal') return st.loaded.cal ? <CalendarView /> : <Gate msg="Opening the calendar…" />;
  if (view === 'admin') return st.user?.admin && !st.pub ? <AdminView /> : <Gate msg="Only admins can see this page." />;
  if (view === 'tree') {
    const t = parseTree(location.hash);
    return t ? <TreeView key={location.hash} type={t.type} id={t.id} /> : <Gate msg="That family tree link isn't valid." />;
  }
  if (view === 'stock') {
    if (st.loaded.stock) return <InventoryView />;
    return <Gate msg={st.loadFail.stock ? "Couldn't load the inventory. It will retry when the connection is back." : 'Opening inventory…'} />;
  }
  if (view === 'plants') {
    if (st.loaded.inv) return <PlantsView />;
    return <Gate msg={st.loadFail.inv ? "Couldn't load your plants. It will retry when the connection is back." : 'Opening plants…'} />;
  }
  if (!S.exp.size) return <Empty />;
  if (!cur) return <ExperimentsList />;
  if (st.expLoaded !== cur) {
    return <Gate msg={st.expFail === cur ? "Couldn't load this grow. It will retry when the connection is back." : 'Opening grow…'} />;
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
    case 'stock': return <StockDialog key={key} d={d} />;
    case 'task': return <TaskDialog key={key} d={d} />;
    case 'tostock': return <ToStockDialog key={key} d={d} />;
    case 'export': return <ExportDialog key={key} d={d} />;
    case 'photo': return <PhotoDialog key={key} d={d} />;
    case 'account': return <AccountDialog key={key} d={d} />;
    case 'theme': return <ThemeDialog key={key} d={d} />;
    case 'lists': return <ListsDialog key={key} d={d} />;
    case 'report': return <ReportDialog key={key} d={d} />;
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
      {st.session === 'in' || st.session === 'public' ? <Header view={view} cur={cur} /> : <header className="top"><Brand /></header>}
      <main>
        <Page view={view} cur={cur} />
      </main>
      <ActiveDialog />
      {c && <ConfirmDialog key={confirmKeys.get(c)} />}
      <ToastBar />
    </>
  );
}
