import { useSettingsPage } from './useSettingsPage';
import SettingsWebView from './SettingsWebView';

export default function SettingsPage() {
  const vm = useSettingsPage();
  return <SettingsWebView vm={vm} />;
}
