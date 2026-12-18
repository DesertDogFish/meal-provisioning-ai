import { Navigate, Route, Routes, useNavigate } from 'react-router-dom';
import { BoardView } from './components/BoardView';
import {
  EpicStackView,
  JournalView,
  MetricsView,
  ModelWizardView,
  NewCardView,
  NotificationsView,
  ShellDesignView,
  SidebarView,
  SoulHistoryView,
  SoulView,
  StatesView,
  TickReportView,
} from './components/PanelViews';
import { RawScreen } from './components/RawScreen';
import { RawStyle } from './components/RawStyle';
import { ShellLayout } from './components/ShellLayout';
import { PanelProvider } from './components/panelStore';
import { ThemeProvider } from './components/ThemeProvider';
import { Screen } from './components/Screen';
import { staticScreens } from './screens/registry';
import { Agents } from './screens/Agents';
import { Experiments, ExperimentsSettings } from './screens/Experiments';
import { Releases } from './screens/Releases';
import { ReviewQueue } from './screens/ReviewQueue';
import { SettingsAccess } from './screens/SettingsAccess';
import LegacyIndex from './legacy/LegacyIndex';
import LegacyCard from './legacy/LegacyCard';

/** k4955: пункты навигации S6 «Настройки», у которых есть собственный маршрут. */
const SETTINGS_NAV_ROUTES: Record<string, string> = {
  access: '/settings/access',
  experiments: '/settings/experiments',
};

const SETTINGS_ROUTE_PATHS = new Set(Object.values(SETTINGS_NAV_ROUTES));

/** Ссылки навигации сырого экрана S6 ведут на маршруты: сам экран владельца не правится. */
function settingsTransform(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('.set-nav-item[data-nav]').forEach((item) => {
    const to = SETTINGS_NAV_ROUTES[item.getAttribute('data-nav') ?? ''];
    if (to) item.setAttribute('href', to);
  });
  return doc.body.innerHTML;
}

/** S6 «Настройки»: клик по «Доступ»/«Эксперименты» уводит на их маршруты, а не в ?state=. */
function SettingsScreen() {
  const navigate = useNavigate();
  return (
    <RawScreen
      screenKey="06-settings"
      state="models"
      transform={settingsTransform}
      interceptHref={(href) => {
        if (!SETTINGS_ROUTE_PATHS.has(href)) return false;
        navigate(href);
        return true;
      }}
    />
  );
}

/** «Доступ» отдельным маршрутом: стили S6 и состояние, в котором его панель видна. */
function SettingsAccessScreen() {
  return (
    <div data-state="access">
      <RawStyle screenKey="06-settings" />
      <SettingsAccess />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <PanelProvider>
        <Routes>
          <Route path="/" element={<ShellLayout />}>
            <Route index element={<Navigate to="/board" replace />} />
            <Route path="board" element={<BoardView />} />
            <Route path="agents" element={<Agents />} />
            <Route path="releases" element={<Releases />} />
            <Route path="review-queue" element={<ReviewQueue />} />
            <Route path="metrics" element={<MetricsView />} />
            {/* эксперименты - подраздел метрик (S4) и настроек (S6), таб хедера остаётся активным */}
            <Route path="metrics/experiments" element={<Experiments />} />
            <Route path="journal" element={<JournalView />} />
            <Route path="settings" element={<SettingsScreen />} />
            <Route path="settings/access" element={<SettingsAccessScreen />} />
            <Route path="settings/experiments" element={<ExperimentsSettings />} />
            <Route path="settings/soul" element={<SoulView />} />
            <Route path="settings/soul/history" element={<SoulHistoryView />} />
            <Route path="notifications" element={<NotificationsView />} />
            <Route path="sidebar" element={<SidebarView />} />
            <Route path="states" element={<StatesView />} />
            <Route path="tick-report" element={<TickReportView />} />
            <Route path="model-wizard" element={<ModelWizardView />} />
            <Route path="epic" element={<EpicStackView />} />
            <Route path="new-card" element={<NewCardView />} />
            <Route path="shell" element={<ShellDesignView />} />
            {/* прямой адрес экспериментов ведёт в подраздел метрик */}
            <Route path="experiments" element={<Navigate to="/metrics/experiments" replace />} />
          </Route>

          {/* классический вид (fallback вне табов): экраны дизайна 1:1 по старым адресам */}
          {Object.entries(staticScreens).map(([key, screen]) => (
            <Route key={key} path={screen.route} element={<Screen screen={screen} />} />
          ))}

          {/* legacy-прототипы D1/D2 */}
          <Route path="/legacy" element={<LegacyIndex />} />
          <Route path="/card" element={<LegacyCard />} />
          <Route path="*" element={<Navigate to="/board" replace />} />
        </Routes>
      </PanelProvider>
    </ThemeProvider>
  );
}
