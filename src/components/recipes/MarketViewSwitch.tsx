import { LayoutGrid, List, Rows3 } from 'lucide-react';

import { MARKET_VIEWS, MARKET_VIEW_LABELS, type MarketView } from '../../utils/recipesMarketView';

/**
 * k1736 (S3): переключатель вида витрины — «плитки / рейка / список».
 *
 * Две формы одной модели (макет, правило владельца):
 *  - desktop — .rm-switch recipes-market-web.html: текстовые кнопки 11 px,
 *    активная — подчёркнутая;
 *  - mobile  — .rm-top-switch m-recipes-market.html: иконные кнопки 30×30 в
 *    рамке 10 px, активная — --accent-quiet/--accent.
 * Состояние — aria-pressed у каждой кнопки (так же в макете и в остальных
 * переключателях проекта: SettingsWebView, RecipeCookView).
 *
 * a11y: группа подписана («Вид каталога»), у иконок есть aria-label с подписью
 * режима, поэтому скринридер читает «плитки/рейка/список», а не «кнопка».
 */
/** Мобильный макет подписывает иконки с заглавной («Плитки»), десктопный текст — как в MARKET_VIEW_LABELS. */
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const ICONS: Record<MarketView, typeof LayoutGrid> = {
  tiles: LayoutGrid,
  rail: Rows3,
  list: List,
};

export default function MarketViewSwitch({
  view, onChange, variant = 'desktop',
}: {
  view: MarketView;
  onChange: (next: MarketView) => void;
  variant?: 'desktop' | 'mobile';
}) {
  const mobile = variant === 'mobile';
  return (
    <div
      className={mobile ? 'rm-top-switch' : 'rm-switch'}
      role="group"
      aria-label="Вид каталога"
      data-testid={mobile ? 'market-view-switch-mobile' : 'market-view-switch'}
      data-variant={variant}
    >
      {MARKET_VIEWS.map((item) => {
        const Icon = ICONS[item];
        const label = MARKET_VIEW_LABELS[item];
        const on = view === item;
        return (
          <button
            key={item}
            type="button"
            className={on ? 'is-on' : undefined}
            aria-pressed={on}
            aria-label={mobile ? cap(label) : undefined}
            title={mobile ? cap(label) : undefined}
            onClick={() => onChange(item)}
            data-testid={'market-view-' + item}
          >
            {mobile ? <Icon size={16} aria-hidden /> : label}
          </button>
        );
      })}
    </div>
  );
}
