import { useEffect, useMemo, useRef, useState } from 'react';

import { addManualItem, deleteManualItem, type TripManualItem } from '../api/tripManualItems';
import { formatQty } from '../utils/format';
import { humanizeUnit } from '../utils/text';
import type { UnitOfMeasure } from '../types';
import { errorDetail } from '../utils/apiError';
import { createLocalManualItem, deleteLocalManualItem, isNetworkError } from '../offline/tripLocalActions';

import Modal from './Modal';
import '../styles/m-sheet.css';
import '../styles/manual-items.css';
// Fix-6 (п.13) → bugs-recipes-catalog п.5 (R8): создание продукта из свободного
// ввода — общий компонент (тот же сценарий в редакторе блюда)
import { useProductCategories, normalizeProductName } from './FreeProductCreate';
import { useToast } from './ToastProvider';
import { useConfirm } from './ConfirmDialog'; // Fix-6 (п.7)

/**
 * U40 (список 26.10) / PLAN R3 (mock+UI-часть): ручные позиции закупки —
 * продукты к дню или ко всему походу ВНЕ блюд (антисептик, аптечка, топливо).
 *
 * Разметка — точная копия #ov-prod (provisions/design-lab/trip2.html:366–381):
 * .field/.seg#p-scope, поиск, .cat-row, .pick-list, .qty-row, .modal-foot.
 *
 * Количество — абсолют (шт/кг/л на день или поход), НЕ на порцию.
 * Позиции вливаются в «Закупка на поход», «Закупка по дням» и «Чеклист»
 * (см. utils/manualItems.ts). Хранение — сервер (mock: in-memory; backend-задача R3).
 */

export interface ManualProductOption {
  id: string;
  name: string;
  unit: UnitOfMeasure;
  category?: string;
  imageUrl?: string | null;
  enabled?: boolean;
}

interface Props {
  tripId: string;
  /** null = позиции на весь поход */
  dayId: string | null;
  dayLabel?: string;
  /** уже добавленные позиции этой области (день/поход) */
  items: TripManualItem[];
  products: ManualProductOption[];
  /** Fix-6 (п.13): админ может завести продукт, которого нет в справочнике */
  isAdmin?: boolean;
  onClose: () => void;
  /** после успешного добавления/удаления — родитель перечитывает список */
  onChanged: () => void;
}

const PAGE = 60;

export default function ManualItemsModal({ tripId, dayId, dayLabel, items, products, isAdmin = false, onClose, onChanged }: Props) {
  const { showError, showInfo } = useToast();
  const { confirm, dialog: confirmDialog } = useConfirm();
  const [selected, setSelected] = useState<string>('');
  // По умолчанию 1: пустое поле количества выглядело сломанным.
  const [amount, setAmount] = useState<number | null>(1);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  // Как в макете #ov-prod: «Куда добавить» — на весь поход или в день.
  const [scope, setScope] = useState<'trip' | 'day'>(dayId == null ? 'trip' : 'day');

  // Fix-6 (п.13) → bugs-recipes-catalog п.5 (R8): free-text «создать продукт»
  // вынесен в общий FreeProductCreate (его же использует редактор блюда);
  // здесь остаются только запрос/опции; категории — общий хук (один запрос).
  const [addQuery, setAddQuery] = useState('');
  const [extraOptions, setExtraOptions] = useState<Array<{ value: string; label: string; hint?: string; unit?: UnitOfMeasure }>>([]);
  const [category, setCategory] = useState('');
  const [catOpen, setCatOpen] = useState(false);
  const [favOnly, setFavOnly] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const ddRef = useRef<HTMLDivElement>(null);
  const categories = useProductCategories(isAdmin);

  const allOptions = [...extraOptions, ...products
    .filter(p => p.enabled !== false)
    .map(p => ({ value: String(p.id), label: p.name, imageUrl: p.imageUrl, hint: [p.category, ({ KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' } as Record<string, string>)[p.unit] ?? p.unit].filter(Boolean).join(' · ') || undefined } as { value: string; label: string; imageUrl?: string | null; hint?: string; unit?: UnitOfMeasure }))];
  const productCategories = useMemo(() => {
    const set = new Set<string>();
    for (const p of products) if (p.category && p.category.trim()) set.add(p.category);
    return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
  }, [products]);
  const options = allOptions.filter(o => {
    if (category && !(o.hint ?? '').startsWith(category)) return false;
    const q = addQuery.trim().toLowerCase();
    return !q || o.label.toLowerCase().includes(q);
  });

  // единица выбранного продукта (созданные на лету помнят свою unit)
  const productUnit: UnitOfMeasure =
    products.find(p => String(p.id) === selected)?.unit
    ?? allOptions.find(o => o.value === selected)?.unit
    ?? 'PCS';
  // предложение «добавить новый продукт»: запрос непустой, ничего не выбрано,
  // точного совпадения по имени в справочнике нет
  const q = normalizeProductName(addQuery);
  const freeQuery = !selected && q.length >= 2 && !options.some(o => normalizeProductName(o.label).includes(q));

  // Подсказка «уже в закупке» — по макету показывается над количеством.
  const existingQtyHint = (() => {
    if (!selected) return undefined;
    const found = items.find((mi) => String(mi.ingredientId) === selected
      && (scope === 'trip' ? mi.dayId == null : String(mi.dayId) === String(dayId)));
    if (!found) return undefined;
    return `· в закупке уже ${formatQty(found.amount, found.unit)}`;
  })();

  useEffect(() => {
    if (!catOpen) return;
    const onDoc = (e: MouseEvent) => { if (ddRef.current && !ddRef.current.contains(e.target as Node)) setCatOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCatOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [catOpen]);

  const handleAdd = async () => {
    if (!selected || !(amount != null && amount > 0)) {
      showError('Выберите продукт и укажите количество больше нуля');
      return;
    }
    setBusy(true);
    try {
      await addManualItem(tripId, { dayId: scope === 'day' ? dayId : null, ingredientId: selected, amount, note: undefined });
      setSelected(''); setAmount(null); setNote('');
      onChanged();
    } catch (err) {
      // k941: без сети — локальная позиция + очередь.
      if (isNetworkError(err) && selected) {
        await createLocalManualItem({ tripId, item: {
          dayId: scope === 'day' ? (dayId ?? null) : null, ingredientId: selected,
          ingredientName: options.find((o) => o.value === selected)?.label ?? selected,
          unit: productUnit, amount, note: undefined,
        } });
        showInfo('Нет сети: позиция добавлена локально и уйдёт при синхронизации');
        setSelected(''); setAmount(null); setNote('');
        onChanged();
        return;
      }
      showError(errorDetail(err) ?? 'Не удалось добавить позицию');
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (itemId: string, itemName: string) => {
    // Fix-6 (п.7): удаление меняет закупку/чек — брендовое предупреждение
    const ok = await confirm({
      title: `Удалить позицию «${itemName}»?`,
      confirmLabel: 'Удалить',
      message: <>Позиция уйдёт из закупки и чека, суммы пересчитаются.</>,
    });
    if (!ok) return;
    try {
      await deleteManualItem(tripId, itemId);
      onChanged();
    } catch (err) {
      if (isNetworkError(err)) {
        await deleteLocalManualItem(tripId, itemId);
        showInfo('Нет сети: позиция удалена локально и уйдёт при синхронизации');
        onChanged();
        return;
      }
      showError(errorDetail(err) ?? 'Не удалось удалить позицию');
    }
  };

  // Владелец (07.11.2026): «продукты к дню» → «Доп. закупка».
  const title = dayId == null
    ? 'Доп. закупка на поход'
    : `Доп. закупка${dayLabel ? ` · ${dayLabel}` : ''}`;
  void freeQuery;
  void categories;
  const visible = options.slice(0, shown);
  const counter = options.length ? (options.length + (options.length === allOptions.length ? ' товаров' : ` из ${allOptions.length}`)) : '';

  return (
    <Modal onClose={onClose}>
      <div className="modal trip-add-modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          <div>
            <div className="modal-title" id="p-title">Добавить продукт</div>
            <div className="m-sub modal-sub" id="p-sub">{scope === 'day' ? (dayLabel || 'В день') : 'На весь поход'}</div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className="modal-body" style={{ gap: 8, paddingBottom: 0 }}>
          {dayId != null && (
            <div className="field" style={{ gap: 6 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-2)' }}>Куда добавить</label>
              <div className="seg" id="p-scope" role="group" aria-label="Куда добавить"
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr' }}>
                <button type="button" data-scope="trip" aria-selected={scope === 'trip'} onClick={() => setScope('trip')}>
                  На весь поход
                </button>
                <button type="button" data-scope="day" aria-selected={scope === 'day'} onClick={() => setScope('day')}>
                  В день
                </button>
              </div>
            </div>
          )}

          <div className="search-wrap">
            <input className="inp" id="p-rec" value={addQuery} autoFocus
              onChange={(e) => { setAddQuery(e.target.value); setShown(PAGE); }}
              placeholder="Найти продукт…" aria-label="Найти продукт" />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
          </div>

          <div className="cat-row">
            <div className="cat-left">
              <div className="dd" ref={ddRef} data-open={catOpen ? 'true' : 'false'}>
                <button type="button" className="cat-trigger" id="p-cat-btn" aria-label="Все категории"
                  aria-expanded={catOpen} onClick={() => setCatOpen((v) => !v)}>
                  <span id="p-cat-name">{category || 'Все категории'}</span>
                  <span className="cat-cnt" id="p-cat-cnt">{category ? '' : String(productCategories.length)}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                <div className="dd-menu" hidden={!catOpen} role="listbox" aria-label="Категории продуктов">
                  {['', ...productCategories].map((c) => (
                    <button key={c || 'all'} type="button" role="option" className="dd-item"
                      aria-selected={(category || '') === c}
                      onClick={() => { setCategory(c); setShown(PAGE); setCatOpen(false); }}>
                      {c || 'Все категории'}
                    </button>
                  ))}
                </div>
              </div>
              <button type="button" className="fav-toggle" id="p-fav" aria-pressed={favOnly}
                aria-label="Только любимые" onClick={() => setFavOnly((v) => !v)}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
                  strokeLinejoin="round" aria-hidden>
                  <path d="M12 3.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.2-4.1 5.8-.8z" />
                </svg>
              </button>
            </div>
            <span className="list-counter" id="p-count">{counter}</span>
          </div>

          <div className="pick-list" id="p-list" role="listbox" aria-label="Продукты">
            {visible.length === 0 && <div className="pick-empty">Ничего не найдено</div>}
            {visible.map((o) => {
              const active = o.value === selected;
              return (
                <div key={o.value} role="option" tabIndex={0} aria-selected={active} className="pick"
                  data-pickp={o.value}
                  onClick={() => {
                    setSelected(o.value);
                    setAddQuery('');
                    // Количество по умолчанию — 1, иначе поле выглядит пустым/битым.
                    setAmount((prev) => (prev == null || prev === 0 ? 1 : prev));
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault();
                    setSelected(o.value);
                    setAddQuery('');
                    setAmount((prev) => (prev == null || prev === 0 ? 1 : prev));
                  }}>
                  <span className="pick-mark" aria-hidden />
                  <span className="pick-body">
                    <span className="pick-name">{o.label}</span>
                    <span className="pick-meta">{o.hint ?? ''}</span>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="list-more" id="p-more" hidden={options.length <= shown}>
            {options.length > shown && (
              <button type="button" id="p-showmore" onClick={() => setShown((n) => n + PAGE)}>
                Показать ещё {options.length - shown}
              </button>
            )}
          </div>

          <div className="qty-row" id="p-qty" hidden={!selected}>
            <span className="m-type-label">Количество</span>
            <div className="qty-right">
              <span className="qty-hint" id="p-hint" />
              <span className="qty-hint" id="p-was">{existingQtyHint ?? ''}</span>
              <div className="amount-field">
                <input className="amount-inp compact-input" id="p-amt" inputMode="decimal" placeholder="0"
                  value={amount ?? ''} aria-label="Количество"
                  onChange={(e) => setAmount(e.target.value === '' ? null : Number(e.target.value.replace(',', '.')))} />
                <button type="button" className="unit-chip" id="p-unit-btn" tabIndex={-1}>
                  <span id="p-unit">{humanizeUnit(productUnit)}</span>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <div className="modal-foot" style={{ gap: 8 }}>
          <button type="button" className="btn btn-soft" onClick={onClose}>Отмена</button>
          <button type="button" className="btn btn-primary" id="p-add" onClick={() => void handleAdd()}
            disabled={!selected || !(amount != null && amount > 0) || busy}>
            {busy ? 'Добавляем…' : 'Добавить'}
          </button>
        </div>

        {/* Fix-6 (п.7): брендовый диалог подтверждений */}
        {confirmDialog}
      </div>
    </Modal>
  );
}
