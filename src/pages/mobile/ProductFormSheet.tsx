import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

import { api } from '../../api/client';
import CustomSelect from '../../components/CustomSelect';
import { lockBodyScroll, unlockBodyScroll } from '../../components/Modal';
import { useToast } from '../../components/ToastProvider';
import type { ProductRow } from '../../components/products/productsFilter';
import type { ProductCategory, UnitOfMeasure } from '../../types';
import { errorDetail, toApiError } from '../../utils/apiError';
import { formatDateInput, parseDateInput } from '../../utils/dateInput';
import { getDefaultUnit } from '../../utils/preferences';

/** Единицы — ровно как в макете (#dd-funit: кг / л / шт / уп). */
const UNIT_OPTIONS: { value: UnitOfMeasure; label: string }[] = [
  { value: 'KG', label: 'кг' },
  { value: 'L', label: 'л' },
  { value: 'PCS', label: 'шт' },
  { value: 'PACK', label: 'уп' },
];

const todayIso = () => new Date().toISOString().slice(0, 10);

const EMIS_HINT_FREE = 'Не привязан. Если не знаете код — оставьте пустым, цена будет считаться по средней.';
const EMIS_HINT_BOUND = 'Будет привязан к ЕМИСС — цена подтянется из источника.';

export interface ProductFormSheetProps {
  /** null — создание нового продукта. */
  product: ProductRow | null;
  categories: ProductCategory[];
  onClose: () => void;
  onSaved: () => void | Promise<void>;
}

/**
 * k1237: нижний лист «Новый продукт / Изменить продукт» — 1:1 #ov-form из
 * m-products.html: шапка с подзаголовком, поля Название → Категория →
 * Цена/Единица → Цена на дату → (подсказка) → Код ЕМИСС, подвал Отмена/Сохранить.
 *
 * Контракт сохранения — тот же, что у веб-модалки ProductFormModal:
 *   POST/PUT /admin/products  (+ POST /admin/ingredient-prices, если цену задали).
 * Поля, которых в макете нет (упаковка, калорийность, вес штуки, картинка),
 * при правке переносятся из продукта без изменений — правка листа их не стирает.
 */
export default function ProductFormSheet({ product, categories, onClose, onSaved }: ProductFormSheetProps) {
  const editing = product;
  const { showError, showSuccess } = useToast();

  const [name, setName] = useState(editing?.name ?? '');
  const [categoryId, setCategoryId] = useState(
    editing?.categoryId != null ? String(editing.categoryId) : (categories[0] ? String(categories[0].id) : ''),
  );
  const [unit, setUnit] = useState<UnitOfMeasure>(editing?.unit ?? getDefaultUnit());
  const [price, setPrice] = useState(
    editing?.currentPrice?.value != null ? String(editing.currentPrice.value) : '',
  );
  const [priceDate, setPriceDate] = useState(
    editing?.currentPrice?.effectiveFrom ? formatDateInput(editing.currentPrice.effectiveFrom) : formatDateInput(todayIso()),
  );
  const [emisCode, setEmisCode] = useState(editing?.emisCode ?? '');
  const [saving, setSaving] = useState(false);

  // Esc закрывает, фон не скроллится — как у остальных листов.
  useEffect(() => {
    lockBodyScroll();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      unlockBodyScroll();
    };
  }, [onClose]);

  const categoryOptions = useMemo(
    () => (categories.length > 0
      ? categories.map(c => ({ value: String(c.id), label: c.name }))
      : (editing?.categoryId != null && editing.categoryName
        ? [{ value: String(editing.categoryId), label: editing.categoryName }]
        : [])),
    [categories, editing],
  );

  const unitOptions = useMemo(() => UNIT_OPTIONS.map(u => ({ value: u.value, label: u.label })), []);

  const save = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      showError('Укажите название');
      return;
    }
    if (!categoryId) {
      showError('Выберите категорию');
      return;
    }

    const priceText = price.trim();
    const priceVal = Number(priceText.replace(',', '.'));
    if (priceText && !(priceVal > 0)) {
      showError('Цена должна быть числом больше нуля');
      return;
    }

    setSaving(true);
    try {
      const body = {
        name: trimmed,
        categoryId: Number(categoryId),
        unit,
        // Поля, которых нет в макете, не теряем при правке.
        packSize: editing?.packSize ?? null,
        roundToPacks: editing?.roundToPacks ?? false,
        kcalPer100g: editing?.kcalPer100g ?? null,
        pieceWeightG: editing?.pieceWeightG ?? null,
        emisCode: emisCode.trim() || null,
        imageUrl: editing?.imageUrl ?? null,
      };

      let savedId: string | number | undefined = editing?.id;
      if (editing) {
        await api.put(`/admin/products/${editing.id}`, body);
      } else {
        const created = await api.post<{ id?: string | number }>('/admin/products', body);
        savedId = created?.id ?? savedId;
      }

      // Цену пишем, только если её задали и она отличается от действующей:
      // иначе правка названия добавляла бы в историю цен ещё одну запись «на сегодня».
      const current = editing?.currentPrice?.value ?? null;
      const priceChanged = priceText !== '' && (current == null || Math.abs(priceVal - current) > 0.004);
      if (priceChanged && savedId != null) {
        await api.post('/admin/ingredient-prices', {
          ingredientId: savedId,
          pricePerUnit: priceVal,
          currency: 'RUB',
          effectiveFrom: parseDateInput(priceDate) || todayIso(),
        });
      }

      showSuccess('Сохранено');
      await onSaved();
      onClose();
    } catch (error) {
      const e = toApiError(error);
      const raw = `${e.message ?? ''} ${e.detail ?? ''}`;
      if (raw.includes('DUPLICATE_PRODUCT') || /already exists/i.test(raw)) {
        showError('Продукт с таким названием и единицей измерения уже существует.');
      } else {
        showError(errorDetail(error) ?? 'Ошибка сохранения');
      }
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div className="mp-form-overlay" onClick={onClose}>
      <div
        className="mp-form-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={editing ? 'Изменить продукт' : 'Новый продукт'}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mp-form-h">
          <div>
            <div className="mp-form-title">{editing ? 'Изменить продукт' : 'Новый продукт'}</div>
            <div className="mp-form-sub">Название, категория, цена на дату</div>
          </div>
          <button type="button" className="icon-btn" aria-label="Закрыть" onClick={onClose}>
            <X size={20} aria-hidden />
          </button>
        </div>

        <div className="mp-form-b">
          <div className="field">
            <label htmlFor="mp-f-name">Название</label>
            <input
              id="mp-f-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например, Крупа гречневая"
            />
          </div>

          <div className="field">
            <label>Категория</label>
            <CustomSelect ariaLabel="Категория" value={categoryId} onChange={setCategoryId} options={categoryOptions} />
          </div>

          <div className="field-row">
            <div className="field">
              <label htmlFor="mp-f-price">Цена, ₽</label>
              <input
                id="mp-f-price"
                type="number"
                min="0"
                inputMode="decimal"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="0"
              />
            </div>
            <div className="field">
              <label>Единица</label>
              <CustomSelect
                ariaLabel="Единица измерения"
                value={unit}
                onChange={(v) => setUnit(v as UnitOfMeasure)}
                options={unitOptions}
              />
            </div>
          </div>

          <div className="field">
            <label htmlFor="mp-f-date">Цена на дату</label>
            <input
              id="mp-f-date"
              type="text"
              inputMode="numeric"
              value={priceDate}
              onChange={(e) => setPriceDate(e.target.value)}
            />
          </div>

          <div className="row-meta">
            Цена хранится с датой: при новой цене создаётся запись на сегодня, старые остаются в истории.
          </div>

          <div className="field">
            <label htmlFor="mp-f-emis">Код ЕМИСС</label>
            <input
              id="mp-f-emis"
              value={emisCode}
              onChange={(e) => setEmisCode(e.target.value)}
              placeholder="например, 12345"
            />
            <div className="row-meta">{emisCode.trim() ? EMIS_HINT_BOUND : EMIS_HINT_FREE}</div>
          </div>
        </div>

        <div className="mp-form-f">
          <button type="button" className="btn btn-soft" onClick={onClose}>Отмена</button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>Сохранить</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
