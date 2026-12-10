import { useSettingsPage } from './useSettingsPage';
import SettingsMobile from './mobile/SettingsMobile';
import SettingsWebView from './SettingsWebView';

/**
 * `/settings`: на телефоне — мобильный макет `m-settings.html` (`SettingsMobile`),
 * на десктопе — прежняя панель с навигацией (`SettingsWebView`).
 */
export default function SettingsPage() {
  const vm = useSettingsPage();
  return vm.isMobile ? <SettingsMobile vm={vm} /> : <SettingsWebView vm={vm} />;
}
