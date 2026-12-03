import { useState } from 'react';
import { Check, X, ChevronDown, Plus } from 'lucide-react';

import type { ResolutionItem } from '../api/resolution';
import { Button } from './Button';

/**
 * Задача recipe-ingredient-resolution, подзадачи 5–6.
 *
 * Карточка экрана «Разобрать»: одно название (одно «молоко» из 20 рецептов —
 * одна карточка) и четыре действия, как решил владелец:
 * <ol>
 *   <li><b>Выбрать продукт</b> — связать с существующим;</li>
 *   <li><b>Создать новый</b> — открыть форму с предзаполнением
 *       (создание PCS/PACK без веса штуки блокируется — правило номенклатуры);</li>
 *   <li><b>По вкусу / не заводить</b> — пометить ignored;</li>
 *   <li><b>Отложить</b> — ничего не менять, карточка останется.</li>
 * </ol>
 *
 * Группировка и количество использований показываются явно: владелец должен
 * одним взглядом понимать, сколько работы закрывает одно действие.
 */
export interface ResolutionCardProps {
  item: ResolutionItem;
  products: Array<{ id: string | number; name: string; unit: string }>;
  /** Применить: связать с продуктом (существующим или только что созданным). */
  onPick: (item: ResolutionItem, ingredientId: string | number) => void | Promise<void>;
  /** Пометить «не заводить». */
  onIgnore: (item: ResolutionItem) => void | Promise<void>;
  /** Открыть форму создания продукта с предзаполнением. */
  onCreate?: (item: ResolutionItem) => void;
  busy?: boolean;
}

export function ResolutionCard({ item, products, onPick, onIgnore, onCreate, busy }: ResolutionCardProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState(false);

  const filtered = products
    .filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 8);

  const statusLabel = item.status === 'SUGGESTED'
    ? `Похоже на «${item.suggestedIngredientName}» (${Math.round(item.confidence * 100)}%)`
    : item.status === 'RESOLVED'
      ? `Уже сопоставлено с «${item.suggestedIngredientName}»`
      : 'Продукт не найден';

  return (
    <div
      className="rounded-xl p-4"
      style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
      data-testid={`resolution-card-${item.nameNorm}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold" style={{ color: 'var(--text)' }} data-testid="resolution-name">
            {item.displayName}
          </div>
          <div className="text-sm mt-0.5" style={{ color: 'var(--muted)' }} data-testid="resolution-usage">
            {item.usageCount} {usageText(item.usageCount)} · {statusLabel}
          </div>
        </div>
        {item.status === 'RESOLVED' ? (
          <span
            className="text-xs px-2 py-0.5 rounded-full whitespace-nowrap"
            style={{ background: 'color-mix(in srgb, var(--wave-400) 16%, transparent)', color: 'var(--wave-300)' }}
            data-testid="resolution-resolved-badge"
          >
            сопоставлено
          </span>
        ) : null}
      </div>

      <button
        type="button"
        className="text-xs mt-2 flex items-center gap-1"
        style={{ color: 'var(--muted)' }}
        onClick={() => setExpanded((v) => !v)}
        data-testid="resolution-toggle-usage"
      >
        <ChevronDown size={14} style={{ transform: expanded ? 'rotate(180deg)' : 'none' }} />
        {expanded ? 'Скрыть' : 'Где встречается'}
      </button>
      {expanded ? (
        <ul className="mt-2 space-y-1 text-xs" style={{ color: 'var(--text-2)' }} data-testid="resolution-usage-list">
          {item.occurrences.map((o, i) => (
            <li key={i} className="truncate">
              {o.recipeName} — {o.raw} ({o.amount})
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap gap-2 mt-3">
        <Button
          variant="soft"
          size="sm"
          onClick={() => setOpen((v) => !v)}
          disabled={busy}
          data-testid="resolution-pick"
        >
          <Check size={15} /> Выбрать продукт
        </Button>
        {onCreate ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onCreate(item)}
            disabled={busy}
            data-testid="resolution-create"
          >
            <Plus size={15} /> Создать новый
          </Button>
        ) : null}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => onIgnore(item)}
          disabled={busy}
          data-testid="resolution-ignore"
        >
          <X size={15} /> По вкусу
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOpen(false)}
          disabled={busy}
          data-testid="resolution-skip"
        >
          Отложить
        </Button>
      </div>

      {open ? (
        <div className="mt-3 pt-3" style={{ borderTop: '1px solid var(--border)' }}>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Найти продукт…"
            aria-label="Найти продукт"
            className="w-full px-3 py-2 rounded-lg outline-none text-sm mb-2"
            style={{ background: 'var(--elev)', color: 'var(--text)', border: '1px solid var(--border)' }}
            data-testid="resolution-search"
          />
          <div className="max-h-56 overflow-y-auto">
            {filtered.map((p) => (
              <button
                key={String(p.id)}
                type="button"
                className="w-full text-left px-3 py-2 rounded-lg text-sm hover:opacity-80"
                style={{ color: 'var(--text)' }}
                onClick={() => { void onPick(item, p.id); setOpen(false); }}
                disabled={busy}
                data-testid={`resolution-option-${p.id}`}
              >
                {p.name}
                <span className="ml-2 text-xs" style={{ color: 'var(--muted)' }}>{p.unit}</span>
              </button>
            ))}
            {filtered.length === 0 ? (
              <p className="text-sm py-2" style={{ color: 'var(--muted)' }} data-testid="resolution-not-found">
                Ничего не найдено — создайте новый продукт.
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function usageText(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'рецепт';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'рецепта';
  return 'рецептов';
}

export default ResolutionCard;
