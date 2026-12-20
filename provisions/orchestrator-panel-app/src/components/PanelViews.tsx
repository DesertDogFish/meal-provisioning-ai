/* D3 · рабочие виды панели: каждый экран дизайна открывается внутри общего каркаса.
   D4 · метрики, журнал и уведомления - живые React-экраны вместо сырой разметки. */
import { Journal } from '../screens/Journal';
import { Metrics } from '../screens/Metrics';
import { NotificationsPage } from './NotificationCenter';
import { RawScreen, type RawScreenKey } from './RawScreen';
import { Sidebar } from './Sidebar';
import { usePanel } from './panelStore';

function rawView(screenKey: RawScreenKey, state?: string) {
  return function RawView() {
    return <RawScreen screenKey={screenKey} state={state} />;
  };
}

export const MetricsView = () => <Metrics />;
export const JournalView = () => <Journal />;
export const SettingsView = rawView('06-settings', 'models');
export const SoulView = rawView('06b-roles-soul');
export const SoulHistoryView = rawView('06c-roles-history');
export const NotificationsView = () => <NotificationsPage />;
/** k5179: боковая панель с фильтрами - живой экран маршрута /sidebar; сырой макет остаётся на /07-sidebar. */
export function SidebarView() {
  const { state } = usePanel();
  return <Sidebar cards={state.cards} />;
}
export const StatesView = rawView('10-states');
export const TickReportView = rawView('12-tick-report');
export const ModelWizardView = rawView('13-model-wizard', 'model');
export const EpicStackView = rawView('09-epic-stack');
export const NewCardView = rawView('11-new-card');
export const ShellDesignView = rawView('01-shell');
