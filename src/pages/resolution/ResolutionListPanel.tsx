import type { ResolutionItem } from '../../types/resolution';
import {
  amountSummary, dishSourcesLabel, groupByDish, similarCandidates,
} from '../../utils/resolutionView';
import { productsWord } from '../../utils/text';
import { formatRelativeDateTimeComma } from '../../utils/relativeDateTime';
import KebabMenu, { type KebabItem } from '../../components/KebabMenu';
import { rowHint, rowResult } from '../mobile/resolution/resolutionRows';

export interface ResolutionListActions {
  onPick: (item: ResolutionItem, productId: string | number) => void;
  onCreate: (item: ResolutionItem) => void;
  /** k1697: подтвердить высокоуверенное предложение автомата. */
  onConfirm: (item: ResolutionItem) => void;
  /** k1697: отклонить связь (не предлагать снова). */
  onReject: (item: ResolutionItem) => void;
  /** k1697: вернуть отклонённое в работу. */
  onUndoReject: (item: ResolutionItem) => void;
  /** Отложить / вернуть из отложенных. */
  onToggleDefer: (item: ResolutionItem) => void;
  /** Какие пометки уже стоят (по nameNorm) — для подписи «Вернуть». */
  isDeferred?: (norm: string) => boolean;
  /**
   * Открыть «Связать название» — поиск по всему справочнику.
   * Без колбэка (изолированный рендер) главная кнопка «Связать» недоступна:
   * вести ей некуда.
   */
  onOpenLink?: (item: ResolutionItem) => void;
}

export interface ResolutionListPanelProps extends ResolutionListActions {
  items: ResolutionItem[];
  /** 'wait' — рабочие строки, 'done' — итог (мобильный таб «Решённые»). */
  mode?: 'wait' | 'done';
}

/**
 * k2457: список «Разбора» = пачка блюд.
 *
 * Решение владельца: разбираем не безымянные названия, а блюда, в которых они
 * встретились. Поэтому карточка — блюдо (рецепт), а внутри строки продуктов:
 * количество из рецепта, подсказка по совпадению и ОДНА главная кнопка.
 * Второстепенные действия (создать, связать с похожим, отложить, отклонить)
 * живут в меню ⋮, чтобы ряд кнопок не расползался.
 *
 * Название, встретившееся в нескольких блюдах, показывается в первом из них,
 * а остальные блюда идут подписью «в N блюдах»: связывание решает название
 * целиком, дублировать одну задачу по каждому рецепту — шум.
 */
export default function ResolutionListPanel({
  items, mode = 'wait',
  onPick, onCreate, onConfirm, onReject, onUndoReject, onToggleDefer,
  isDeferred, onOpenLink,
}: ResolutionListPanelProps) {
  const groups = groupByDish(items);

  const primaryFor = (item: ResolutionItem) => {
    if (mode === 'done') {
      return item.status === 'REJECTED' ? (
        <button type="button" className="btn btn-soft btn-sm"
          onClick={() => onUndoReject(item)}>Вернуть</button>
      ) : null;
    }
    if (item.status === 'REJECTED') {
      return (
        <button type="button" className="btn btn-soft btn-sm"
          onClick={() => onUndoReject(item)}>Вернуть в работу</button>
      );
    }
    if (item.status === 'AUTO_LINKED') {
      return (
        <button type="button" className="btn btn-primary btn-sm"
          disabled={item.suggestedIngredientId == null}
          onClick={() => onConfirm(item)}
          data-testid={`resolution-primary-${item.nameNorm}`}>Подтвердить</button>
      );
    }
    return (
      <button type="button" className="btn btn-primary btn-sm"
        disabled={!onOpenLink}
        onClick={() => onOpenLink?.(item)}
        data-testid={`resolution-primary-${item.nameNorm}`}>Связать</button>
    );
  };

  const menuFor = (item: ResolutionItem): KebabItem[] => {
    if (mode === 'done' || item.status === 'REJECTED') return [];
    const menu: KebabItem[] = [];
    if (item.status === 'AUTO_LINKED') {
      if (onOpenLink) {
        menu.push({ id: 'link', label: 'Другой продукт', onSelect: () => onOpenLink(item) });
      }
      menu.push({ id: 'reject', label: 'Отклонить', danger: true, onSelect: () => onReject(item) });
    } else {
      menu.push({ id: 'create', label: 'Создать продукт', onSelect: () => onCreate(item) });
      if (onOpenLink) {
        menu.push({ id: 'link', label: 'Связать с другим…', onSelect: () => onOpenLink(item) });
      }
      for (const candidate of similarCandidates(item).slice(0, 3)) {
        if (candidate.id == null) continue;
        menu.push({
          id: `pick-${candidate.id}`,
          label: `Связать с «${candidate.name}»`,
          onSelect: () => onPick(item, candidate.id!),
        });
      }
    }
    menu.push({
      id: 'defer',
      label: isDeferred?.(item.nameNorm) ? 'Вернуть из отложенных' : 'Отложить',
      onSelect: () => onToggleDefer(item),
    });
    return menu;
  };

  if (groups.length === 0) return null;

  return (
    <div className="res-dishes" data-testid="resolution-list">
      {groups.map((group) => (
        <section
          key={group.recipeId != null ? String(group.recipeId) : 'no-dish'}
          className="res-dish"
          data-testid={`resolution-dish-${group.recipeId ?? 'none'}`}
        >
          <header className="res-dish__head">
            <h2 className="res-dish__title">{group.recipeName ?? 'Без блюда'}</h2>
            <span className="res-dish__meta">
              {group.items.length} {productsWord(group.items.length)}
            </span>
          </header>
          <div className="res-dish__items">
            {group.items.map((item) => {
              const hint = mode === 'done' ? '' : rowHint(item);
              const menu = menuFor(item);
              return (
                <article
                  className="res-row"
                  key={item.nameNorm}
                  data-status={item.status}
                  data-name-norm={item.nameNorm}
                >
                  <div className="res-row__main">
                    <div className="res-row__name">{item.displayName}</div>
                    <div className="res-row__meta">
                      {[amountSummary(item), dishSourcesLabel(item)].filter(Boolean).join(' · ')}
                    </div>
                    {mode === 'done' ? (
                      <div className="res-row__hint res-row__hint--result">
                        {rowResult(item)}
                        {item.decidedAt ? (
                          <> · <span className="res-when">{formatRelativeDateTimeComma(item.decidedAt)}</span></>
                        ) : null}
                      </div>
                    ) : hint ? (
                      <div className="res-row__hint">{hint}</div>
                    ) : null}
                  </div>
                  <div className="res-row__act">
                    {primaryFor(item)}
                    {menu.length > 0 ? (
                      <KebabMenu
                        label={`Действия: ${item.displayName}`}
                        items={menu}
                        testId={`resolution-menu-${item.nameNorm}`}
                      />
                    ) : null}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
