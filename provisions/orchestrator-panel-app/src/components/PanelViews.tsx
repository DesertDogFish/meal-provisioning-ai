/* D3 · рабочие виды панели: каждый экран дизайна открывается внутри общего каркаса. */
import { RawScreen, type RawScreenKey } from './RawScreen';

function rawView(screenKey: RawScreenKey, state?: string) {
  return function RawView() {
    return <RawScreen screenKey={screenKey} state={state} />;
  };
}

export const MetricsView = rawView('04-metrics');
export const JournalView = rawView('05-journal');
export const SettingsView = rawView('06-settings', 'models');
export const SoulView = rawView('06b-roles-soul');
export const SoulHistoryView = rawView('06c-roles-history');
export const NotificationsView = rawView('08-notifications');
export const SidebarView = rawView('07-sidebar');
export const StatesView = rawView('10-states');
export const TickReportView = rawView('12-tick-report');
export const ModelWizardView = rawView('13-model-wizard', 'model');
export const EpicStackView = rawView('09-epic-stack');
export const NewCardView = rawView('11-new-card');
export const ShellDesignView = rawView('01-shell');
