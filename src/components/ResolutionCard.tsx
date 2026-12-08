import { useId, useMemo, useState } from 'react';
import { Check, ChevronDown, Clock, Plus, Sparkles } from 'lucide-react';

import type { ResolutionItem } from '../types/resolution';
import {
  createCandidates,
  dishesLabel,
  isToTaste,
  similarCandidates,
  STATUS_LABEL,
  totalGrams,
  totalMeals,
  variantsOf,
} from '../utils/resolutionView';

import { Button } from './Button';

/**
 * Карточка экрана «Разобрать» (/resolution): одно нормализованное название.
 *
 * Устройство карточки (решения владельца):
 *  1. НАЗВАНИЕ крупно — это единица работы; «молоко» из 20 блюд = одна карточка.
 *  2. Сколько блюд его используют и сколько граммов/приёмов зависит — цифры,
 *     по которым человек решает, браться ли за название сейчас.
 *  3. Примеры исходных написаний — чтобы узнать «свою» строку из каталога.
 *  4. «Похожие продукты» — ТОЛЬКО по кнопке «Связать с …». Похожее совпадение
 *     никогда не применяется само: риск дублей-близнецов («Молоко» и «Молоко 3%»).
 *  5. «По вкусу» и «Отложить» — разные вещи и разные подписи с подсказкой:
 *     первое значит «продукт нужен, граммов нет», второе «вернусь позже».
 */
export interface ResolutionCardProps {
  item: ResolutionItem;
  products: Array<{ id: string | number; name: string; unit: string }>;
  /** Связать с продуктом (существующим или только что созданным). */
  onPick: (item: ResolutionItem, ingredientId: string | number) => void | Promise<void>;
  /** Пометить «по вкусу» / снять пометку. */
  onToggleTaste: (item: ResolutionItem) => void | Promise<void>;
  /** Отложить / вернуть из отложенных. */
  onToggleDefer: (item: ResolutionItem) => void | Promise<void>;
  /** Открыть форму создания продукта с предзаполнением. */
  onCreate?: (item: ResolutionItem) => void;
  busy?: boolean;
}

export function ResolutionCard({
  item,
  products,
  onPick,
  onToggleTaste,
  onToggleDefer,
  onCreate,
  busy,
}: ResolutionCardProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);
  const searchId = useId();

  const variants = useMemo(() => variantsOf(item), [item]);
  const grams = useMemo(() => totalGrams(item), [item]);
  const meals = useMemo(() => totalMeals(item), [item]);
  const wantGrams = isToTaste(item);
  const deferred = item.status === 'DEFERRED';

  const similar = useMemo(() => similarCandidates(item), [item]);
  const fresh = useMemo(() => createCandidates(item), [item]);
  const newName = fresh[0]?.name ?? item.displayName;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const pool = products.filter((p) => !q || p.name.toLowerCase().includes(q));
    return pool.slice(0, 8);
  }, [products, query]);

  // Подсказка под кнопками: что реально произойдёт с данными. Без неё «по вкусу»
  // и «отложить» на глаз неразличимы, а разница принципиальная.
  const hint = deferred
    ? 'Отложено: в расчёте покупки не используется, в плане похода нет. Вернуть — и название снова в работе.'
    : wantGrams
      ? 'По вкусу: продукт в расчёте покупки есть, граммов нет — количество человек проставит сам.'
      : 'Количество нужно: пока не связано, граммы этого названия в расчёт покупки не идут.';

  return (
    <article
      className="resolution-card"
      data-testid={`resolution-card-${item.nameNorm}`}
      data-status={item.status}
      data-to-taste={wantGrams ? 'true' : 'false'}
    >
      <header className="resolution-card__head">
        <h3 className="resolution-card__name" data-testid="resolution-name">
          {item.displayName}
        </h3>
        <div className="resolution-card__badges">
          {wantGrams ? (
            <span className="resolution-badge resolution-badge--taste" data-testid="resolution-taste-badge">
              по вкусу
            </span>
          ) : null}
          {deferred ? (
            <span className="resolution-badge resolution-badge--deferred" data-testid="resolution-deferred-badge">
              отложено
            </span>
          ) : (
            <span className="resolution-badge" data-testid="resolution-status-badge">
              {STATUS_LABEL[item.status]}
            </span>
          )}
        </div>
      </header>

      <p className="resolution-card__stats" data-testid="resolution-usage">
        <span data-testid="resolution-usage-count">
          {dishesLabel(item.usageCount)}
        </span>
        <span aria-hidden> · </span>
        <span data-testid="resolution-usage-meals">{meals} приём(а) пищи</span>
        <span aria-hidden> · </span>
        <span data-testid="resolution-usage-grams">
          {wantGrams || grams === 0 ? 'граммы не заданы' : `${grams.toLocaleString('ru-RU')} г зависит`}
        </span>
      </p>

      {variants.length > 0 ? (
        <div className="resolution-card__variants" data-testid="resolution-variants">
          <span className="resolution-card__variants-label">как пишут в рецептах:</span>
          <ul className="resolution-card__chips">
            {variants.map((v) => (
              <li key={v} className="resolution-chip" title={v}>
                {v}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <p className="resolution-card__hint" data-testid="resolution-hint">
        {hint}
      </p>

      {similar.length > 0 && !deferred ? (
        <section className="resolution-similar" data-testid="resolution-similar">
          <h4 className="resolution-similar__title">
            <Sparkles size={14} aria-hidden /> Похожие продукты
          </h4>
          <p className="resolution-similar__note">Связываем только по кнопке — похожесть не приговор.</p>
          <ul className="resolution-similar__list">
            {similar.slice(0, 4).map((c) => (
              <li key={String(c.id)} className="resolution-similar__row">
                <span className="resolution-similar__name">{c.name}</span>
                <span className="resolution-similar__conf">{Math.round(c.confidence * 100)}%</span>
                <Button
                  variant="soft"
                  size="sm"
                  onClick={() => { void onPick(item, c.id!); }}
                  disabled={busy}
                  data-testid={`resolution-link-${c.id}`}
                  aria-label={`Связать с «${c.name}»`}
                >
                  Связать с «{c.name}»
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="resolution-card__actions">
        <Button
          variant="soft"
          onClick={() => setOpen((v) => !v)}
          disabled={busy}
          data-testid="resolution-pick"
          aria-expanded={open}
        >
          <Check size={15} aria-hidden /> Выбрать продукт
        </Button>
        {onCreate ? (
          <Button
            variant="ghost"
            onClick={() => onCreate(item)}
            disabled={busy}
            data-testid="resolution-create"
          >
            <Plus size={15} aria-hidden /> Создать с этим названием
          </Button>
        ) : null}
        <Button
          variant={wantGrams ? 'primary' : 'ghost'}
          onClick={() => { void onToggleTaste(item); }}
          disabled={busy || deferred}
          data-testid="resolution-ignore"
          aria-pressed={wantGrams}
          title="Продукт нужен, но количество неизвестно — граммов в покупке не будет"
        >
          {wantGrams ? 'Вернуть в работу' : 'По вкусу'}
        </Button>
        <Button
          variant="ghost"
          onClick={() => { void onToggleDefer(item); }}
          disabled={busy}
          data-testid="resolution-skip"
        >
          <Clock size={15} aria-hidden /> {deferred ? 'Вернуть' : 'Отложить'}
        </Button>
      </div>

      {open ? (
        <div className="resolution-picker" data-testid="resolution-picker">
          <label className="sr-only" htmlFor={searchId}>Найти продукт</label>
          <input
            id={searchId}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Найти продукт…"
            className="resolution-picker__input"
            data-testid="resolution-search"
          />
          <ul className="resolution-picker__list">
            {filtered.map((p) => (
              <li key={String(p.id)}>
                <button
                  type="button"
                  className="resolution-picker__option"
                  onClick={() => { void onPick(item, p.id); setOpen(false); }}
                  disabled={busy}
                  data-testid={`resolution-option-${p.id}`}
                >
                  <span className="resolution-picker__name">{p.name}</span>
                  <span className="resolution-picker__unit">{p.unit}</span>
                </button>
              </li>
            ))}
            {filtered.length === 0 ? (
              <li className="resolution-picker__empty" data-testid="resolution-not-found">
                Ничего не найдено — создайте продукт с этим названием.
              </li>
            ) : null}
          </ul>
        </div>
      ) : null}

      <button
        type="button"
        className="resolution-card__toggle"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        data-testid="resolution-toggle-usage"
      >
        <ChevronDown size={16} aria-hidden className={expanded ? 'is-open' : undefined} />
        {expanded ? 'Скрыть, где встречается' : `Где встречается (${item.occurrences.length})`}
      </button>
      {expanded ? (
        <ul className="resolution-card__occurrences" data-testid="resolution-usage-list">
          {item.occurrences.map((o, i) => (
            <li key={`${o.recipeId}-${i}`}>
              <span className="resolution-card__occurrence-recipe">{o.recipeName}</span>
              <span className="resolution-card__occurrence-raw">
                «{o.raw}»{o.amount != null && o.amount > 0 ? ` · ${o.amount} ${o.unit ?? ''}` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}

      {fresh.length > 0 && !deferred ? (
        <p className="resolution-card__new" data-testid="resolution-new-suggestion">
          В справочнике нет подходящего продукта. <strong>«{newName}»</strong> можно завести,
          сохранив название каталога.
        </p>
      ) : null}
    </article>
  );
}

export default ResolutionCard;
