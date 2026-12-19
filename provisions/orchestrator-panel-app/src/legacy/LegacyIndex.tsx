import indexHtml from '../screens/raw/index.html?raw';
import { LegacyPage } from '../components/LegacyPage';

export default function LegacyIndex() {
  return (
    <LegacyPage
      kind="index"
      html={indexHtml}
      theme="light"
      state="collapsed"
      title="Доска и боковая панель · Оркестратор"
    />
  );
}
