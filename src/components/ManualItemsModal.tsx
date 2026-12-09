import { useState } from 'react';
import { Trash2, X } from 'lucide-react';

import { addManualItem, deleteManualItem, type TripManualItem } from '../api/tripManualItems';
import { formatQty } from '../utils/format';
import type { UnitOfMeasure } from '../types';
import { errorDetail } from '../utils/apiError';
import { createLocalManualItem, deleteLocalManualItem, isNetworkError } from '../offline/tripLocalActions';

import Modal from './Modal';
import { Button } from './Button';
import AddProductPicker from './AddProductPicker';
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
  const categories = useProductCategories(isAdmin);

  const allOptions = [...extraOptions, ...products
    .filter(p => p.enabled !== false)
    .map(p => ({ value: String(p.id), label: p.name, imageUrl: p.imageUrl, hint: [p.category, ({ KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' } as Record<string, string>)[p.unit] ?? p.unit].filter(Boolean).join(' · ') || undefined } as { value: string; label: string; imageUrl?: string | null; hint?: string; unit?: UnitOfMeasure }))];
  const options = allOptions;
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

  return (
    <Modal onClose={onClose}>
      <div
        className="modal trip-add-modal"
        role="dialog"
        aria-label={title}
      >
        <div className="modal-head flex items-start justify-between gap-3 mb-1">
          <div>
            <div className="modal-title">Добавить продукт</div>
            <div className="modal-sub">{scope === 'day' ? (dayLabel || 'В день') : 'На весь поход'}</div>
          </div>
          <button type="button" className="btn btn-icon btn-sm btn-ghost" onClick={onClose} aria-label="Закрыть">✕</button>
        </div>

        <div className="space-y-3">
          {dayId != null && (
            <div className="m-sec">
              <div className="m-sec-label">Куда добавить</div>
              <div className="seg" role="tablist" aria-label="Куда добавить">
                <button type="button" role="tab" aria-selected={scope === 'trip'}
                  className={`seg-btn${scope === 'trip' ? ' active' : ''}`}
                  onClick={() => setScope('trip')}>На весь поход</button>
                <button type="button" role="tab" aria-selected={scope === 'day'}
                  className={`seg-btn${scope === 'day' ? ' active' : ''}`}
                  onClick={() => setScope('day')}>В день</button>
              </div>
            </div>
          )}
          <AddProductPicker
            onCancel={onClose}
            options={options.map(o => ({ value: o.value, label: o.label, hint: o.hint, unit: o.unit }))}
            selected={selected}
            onSelect={(v) => {
              setSelected(v);
              setAddQuery('');
              // Количество по умолчанию — 1, иначе поле выглядит пустым/битым.
              setAmount((prev) => (prev == null || prev === 0 ? 1 : prev));
            }}
            amount={amount}
            onAmount={setAmount}
            unit={productUnit}
            onAdd={() => void handleAdd()}
            busy={busy}
            onQueryChange={setAddQuery}
            ownFooter={false}
            amountHint={existingQtyHint}
          >
          </AddProductPicker>
        </div>

        {/* Подвал — прямой ребёнок .modal, как .modal-foot в макете. */}
        <div className="modal-foot">
          <Button variant="soft" onClick={onClose}>Отмена</Button>
          <Button variant="primary" onClick={() => void handleAdd()}
            disabled={!selected || !(amount != null && amount > 0) || busy}>
            {busy ? 'Добавляем…' : 'Добавить'}
          </Button>
        </div>

        {/* Fix-6 (п.7): брендовый диалог подтверждений */}
        {confirmDialog}
      </div>
    </Modal>
  );
}
