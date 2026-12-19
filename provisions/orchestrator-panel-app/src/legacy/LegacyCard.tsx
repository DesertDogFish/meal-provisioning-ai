import cardHtml from '../screens/raw/card.html?raw';
import cardCss from '../styles/card.css?raw';
import { LegacyPage } from '../components/LegacyPage';

export default function LegacyCard() {
  return (
    <LegacyPage
      kind="card"
      html={cardHtml}
      css={cardCss}
      theme="light"
      state="description"
      title="Карточка k4687 · Оркестратор"
    />
  );
}
