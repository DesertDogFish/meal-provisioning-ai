import { useState, useEffect, useRef, useMemo } from 'react';
import { X } from 'lucide-react';

import { api } from '../api/client';
import type { ProductNameCheck } from '../api/productTypes';
import type { UnitOfMeasure, ProductCategory } from '../types';
import { humanizeUnit } from '../utils/text';
import { errorDetail, toApiError } from '../utils/apiError';
import { getDefaultUnit } from '../utils/preferences';
import { isHttpUrl } from '../utils/url';

import { useToast } from './ToastProvider';
import Modal from './Modal';
import { NumberField } from './NumberField';
import CustomSelect from './CustomSelect';
import { DatePicker } from './DatePicker';
import { EmisLinkPicker } from './EmisLinkPicker';
import { ProductThumb } from './ProductThumb';
// k274: тот же порог мобилки, что у DatePicker (≤767px) — строка цены в колонку.
import { useIsMobile } from './FilterSheet';
import { Button } from './Button';

import {
  SHORT_MONTHS, describePricePeriod, describePricePoints, formatPrice, normalizeProduct, toPricePoints,
  unitWord, type PricePoint,
} from './productPriceFormat';
import { createProductSave } from './productFormSave';

export interface ProductFormModalProduct {
  id?: string | number;
  name?: string;
  categoryId?: string | number | null;
  unit?: UnitOfMeasure;
  packSize?: number | null;
  roundToPacks?: boolean;
  kcalPer100g?: number | null;
  pieceWeightG?: number | null;
  emisCode?: string | null;
  emisName?: string | null;
  imageUrl?: string | null;
  currentPrice?: { value?: number } | null;
}

export interface ProductFormModalProps {
  /** Редактируемый продукт; null/undefined = создание нового. */
  product?: ProductFormModalProduct | null;
  /** Алиас для product (совместимость с хостом). */
  editingProduct?: ProductFormModalProduct | null;
  initialProduct?: ProductFormModalProduct | null;
  categories?: Array<Pick<ProductCategory, 'id' | 'name'>>;
  priceByIngredient?: Record<string, number>;
  prices?: Record<string, number>;
  /** Если false — ничего не рендерим (контролируемое открытие). */
  open?: boolean;
  onClose?: () => void;
  onCancel?: () => void;
  onDismiss?: () => void;
  onSaved?: () => void | Promise<void>;
  onSave?: () => void | Promise<void>;
  onSubmitted?: () => void | Promise<void>;
}

// k1687 (R8): форматтеры цен вынесены в productPriceFormat.
// eslint-disable-next-line import-x/order

export default function ProductFormModal(props: ProductFormModalProps) {
  const {
    product,
    editingProduct,
    initialProduct,
    categories = [],
    priceByIngredient,
    prices,
    open,
    onClose,
    onCancel,
    onDismiss,
  } = props;

  const editing = normalizeProduct(product ?? editingProduct ?? initialProduct ?? null);
  const close = onClose ?? onCancel ?? onDismiss;
  const priceMap = priceByIngredient ?? prices ?? {};

  const { showError, showSuccess } = useToast();
  const isMobile = useIsMobile();

  const [formName, setFormName] = useState(editing?.name ?? '');
  const [formImageUrl, setFormImageUrl] = useState(editing?.imageUrl ?? '');
  const [formCategory, setFormCategory] = useState<string>(editing?.categoryId != null ? String(editing.categoryId) : '');
  const [formUnit, setFormUnit] = useState<UnitOfMeasure>(editing?.unit ?? getDefaultUnit());
  const [formPackSize, setFormPackSize] = useState<number | null>(editing?.packSize ?? null);
  const [formRoundToPacks, setFormRoundToPacks] = useState<boolean>(editing?.roundToPacks ?? false);
  const [formCalories, setFormCalories] = useState<number | null>(editing?.kcalPer100g ?? null);
  const [formPieceWeightG, setFormPieceWeightG] = useState<number | null>(editing?.pieceWeightG ?? null);
  const [formPrice, setFormPrice] = useState('');
  const [formPriceDate, setFormPriceDate] = useState('');
  const [formEmisCode, setFormEmisCode] = useState<string>(editing?.emisCode ?? '');
  const [formEmisName, setFormEmisName] = useState<string | null>(editing?.emisName ?? null);
  const [emisPriceSeries, setEmisPriceSeries] = useState<any[]>([]);
  const [duplicateWarning, setDuplicateWarning] = useState<{ type: 'hard' | 'soft'; message: string } | null>(null);
  useEffect(() => {
    const code = formEmisCode.trim();
    if (!code) { setEmisPriceSeries([]); return; }
    let cancelled = false;
    api.get(`/admin/emis/products/${code}/prices`)
      .then((data: unknown) => { if (!cancelled) setEmisPriceSeries(Array.isArray(data) ? data : []); })
      .catch(() => { if (!cancelled) setEmisPriceSeries([]); });
    return () => { cancelled = true; };
  }, [formEmisCode]);

  // синхронизация при смене редактируемого продукта
  const lastEditingId = useRef<string | number | null | undefined>(editing?.id);
  useEffect(() => {
    if (lastEditingId.current === editing?.id) return;
    lastEditingId.current = editing?.id;
    setFormName(editing?.name ?? '');
    setFormImageUrl(editing?.imageUrl ?? '');
    setFormCategory(editing?.categoryId != null ? String(editing.categoryId) : '');
    setFormUnit(editing?.unit ?? getDefaultUnit());
    setFormPackSize(editing?.packSize ?? null);
    setFormRoundToPacks(editing?.roundToPacks ?? false);
    setFormCalories(editing?.kcalPer100g ?? null);
    setFormPieceWeightG(editing?.pieceWeightG ?? null);
    setFormPrice('');
    setFormPriceDate(editing ? new Date().toISOString().slice(0, 10) : '');
    setFormEmisCode(editing?.emisCode ?? '');
    setFormEmisName(editing?.emisName ?? null);
    setDuplicateWarning(null);
  }, [editing?.id]);

  // первичная цена при редактировании — не подставляем, как в оригинале.
  // k1614 P0: условие по id, а не по «есть initialProduct»: для предзаполнения
  // НОВОГО продукта (мобильный «Разбор») `editing` тоже не null.
  useEffect(() => {
    if (editing?.id != null) {
      setFormPrice('');
      setFormPriceDate(new Date().toISOString().slice(0, 10));
    }
  }, []);

  const dupCheckSeq = useRef(0);
  const dupDebounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  const checkDuplicate = async (name: string, unit: UnitOfMeasure) => {
    const seq = ++dupCheckSeq.current;
    if (!name) {
      setDuplicateWarning(null);
      return;
    }
    try {
      const response = await api.get<ProductNameCheck>(
        `/admin/products/check-name?name=${encodeURIComponent(name)}&unit=${unit}`
      );
      if (seq !== dupCheckSeq.current) return;
      if (response.duplicate) {
        if (response.sameUnit) {
          setDuplicateWarning({ type: 'hard', message: `Продукт «${response.existingName}» (${humanizeUnit(unit)}) уже существует.` });
        } else {
          setDuplicateWarning({ type: 'soft', message: `Есть «${response.existingName}» в другой единице. Создаёте отдельный продукт (${humanizeUnit(unit)})?` });
        }
      } else {
        setDuplicateWarning(null);
      }
    } catch (error) {
      if (seq !== dupCheckSeq.current) return;
      console.error('Failed to check duplicate:', error);
      showError('Не удалось проверить наличие такого же продукта');
    }
  };

  const scheduleDuplicateCheck = (name: string, unit: UnitOfMeasure) => {
    if (dupDebounce.current) clearTimeout(dupDebounce.current);
    dupDebounce.current = setTimeout(() => checkDuplicate(name, unit), 300);
  };

  const emisCurrentPrice = useMemo(() => {
    const n = Number(String(formPrice).replace(',', '.'));
    if (Number.isFinite(n) && n > 0) return n;
    return (editing?.currentPrice?.value ?? null);
  }, [formPrice, editing]);

  // k286: нормализованный ряд цен и максимум для высоты баров (ноль его не роняет).
  // Держим ПОСЛЕ useState/useEffect выше: второй рендер (open=false → return null
  // → снова те же хуки) обязан видеть те же useState, иначе падает с
  // «Cannot access … before initialization».
  const priceHistory = useMemo(() => toPricePoints(emisPriceSeries), [emisPriceSeries]);
  const maxPrice = useMemo(() => Math.max(...priceHistory.map(p => p.price), 1), [priceHistory]);

  if (open === false) return null;

  const handleClose = () => {
    close?.();
  };

  // k1687 (R8): сохранение продукта вынесено в createProductSave.
  const handleSave = createProductSave({
    formName, formCategory, formUnit, formCalories, formPieceWeightG, formImageUrl, formPackSize, formRoundToPacks,
    formEmisCode, formPrice, formPriceDate, duplicateWarning, editing, showError, showSuccess, handleClose,
    onSaved: props.onSaved ?? props.onSave ?? props.onSubmitted,
  });

  // k284: одно условие — одна причина. Порядок = порядок полей: название →
  // категория → жёсткий дубль (тогда кнопка тоже недоступна).
  const saveBlockedReason = !formName
    ? 'Укажите название'
    : !formCategory
      ? 'Выберите категорию'
      : duplicateWarning?.type === 'hard'
        ? 'Продукт уже есть в справочнике — выберите категорию-другого?'
        : null;
  const saveDisabled = saveBlockedReason !== null;

  return (
    <Modal onClose={handleClose}>
      <div className="modal-sheet rounded-2xl shadow-xl w-full max-w-md p-6" style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}>
        <div className="flex items-start justify-between gap-3 mb-4">
          <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>
            {/* k1614: режим определяется наличием id — как в `handleSave` (id → PUT,
                иначе POST). `initialProduct` без id — это предзаполнение НОВОГО
                продукта (мобильный «Разбор»), заголовок «Редактировать» там врал. */}
            {editing?.id != null ? 'Редактировать продукт' : 'Новый продукт'}
          </h2>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Закрыть"
            className="p-2 rounded-lg transition-colors shrink-0"
            style={{ color: 'var(--muted)' }}
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>
              Название *
            </label>
            <input
              type="text"
              value={formName}
              onChange={e => {
                setFormName(e.target.value);
                scheduleDuplicateCheck(e.target.value, formUnit);
              }}
              className="w-full px-3 py-2.5 rounded-lg outline-none"
              style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' }}
              placeholder="Например: Гречка ядрица"
            />
            {duplicateWarning && (
              <div className="mt-2 p-3 rounded-lg text-sm" style={{
                background: duplicateWarning.type === 'hard' ? 'color-mix(in srgb, var(--danger) 10%, transparent)' : 'color-mix(in srgb, var(--amber-500) 10%, transparent)',
                border: `1px solid ${duplicateWarning.type === 'hard' ? 'color-mix(in srgb, var(--danger) 30%, transparent)' : 'color-mix(in srgb, var(--amber-500) 30%, transparent)'}`,
                color: duplicateWarning.type === 'hard' ? 'var(--danger)' : 'var(--amber-300)'
              }}>
                {duplicateWarning.message}
              </div>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }} htmlFor="product-image-url">
              Ссылка на картинку
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <ProductThumb imageUrl={formImageUrl.trim() || null} name={formName || formName || 'Продукт'} size={40} />
              <input
                id="product-image-url"
                type="url"
                value={formImageUrl}
                onChange={e => setFormImageUrl(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg outline-none"
                style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' }}
                placeholder="https://example.com/product.jpg"
                aria-label="Ссылка на картинку"
              />
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Пусто — покажем инициалы; http(s)-ссылка.</p>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>
              Категория *
            </label>
            <CustomSelect
              value={formCategory}
              onChange={setFormCategory}
              options={categories.map(cat => ({ value: String(cat.id), label: cat.name }))}
              placeholder="Выберите категорию..."
              ariaLabel="Категория"
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>
              Единица измерения *
            </label>
            <div className="flex gap-1.5" role="group" aria-label="Единица измерения">
              {(['KG', 'L', 'PCS', 'PACK'] as const).map(u => (
                <button
                  key={u}
                  onClick={() => {
                    setFormUnit(u);
                    scheduleDuplicateCheck(formName, u);
                  }}
                  aria-pressed={formUnit === u}
                  className="px-3.5 py-1.5 text-sm font-semibold transition-all"
                  style={{
                    borderRadius: 'var(--r-input, 8px)',
                    background: formUnit === u ? 'var(--grad-brand)' : 'transparent',
                    border: formUnit === u ? '1px solid transparent' : '1px solid var(--border)',
                    color: formUnit === u ? 'var(--on-fire)' : 'var(--text-2)'
                  }}
                >
                  {u === 'KG' ? 'кг' : u === 'L' ? 'л' : u === 'PCS' ? 'шт' : 'уп'}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>
              Калорийность на 100 г / 100 мл (опционально)
            </label>
            <NumberField
              value={formCalories}
              stepRef={formCalories ?? 100}
              maxDecimals={0}
              onCommit={v => setFormCalories(v)}
              placeholder="ккал"
              ariaLabel="Калорийность на 100 г или 100 мл"
            />
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>Как на упаковке. Можно оставить пустым.</p>
          </div>

          {(formUnit === 'PCS' || formUnit === 'PACK') && (
            <div>
              <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>
                Вес 1 {formUnit === 'PCS' ? 'шт' : 'уп'}, г{formCalories ? ' *' : ''}
              </label>
              <NumberField
                value={formPieceWeightG}
                stepRef={formPieceWeightG ?? 100}
                maxDecimals={0}
                onCommit={v => setFormPieceWeightG(v)}
                placeholder={formUnit === 'PCS' ? "325" : "600"}
                ariaLabel={`Вес одной штуки или упаковки в граммах`}
              />
              {formCalories ? (
                <p className="text-xs mt-1" style={{ color: 'var(--fire)' }}>
                  ⚠ Обязательно: без веса ккал для шт/уп не рассчитать
                </p>
              ) : (
                <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
                  Например: 325 для банки тушёнки, 600 для блока лапши
                </p>
              )}
            </div>
          )}

          <EmisLinkPicker
            value={formEmisCode}
            linkedName={formEmisName}
            unit={formUnit}
            pieceWeightG={formPieceWeightG}
            currentPrice={emisCurrentPrice}
            onChange={(code, name) => {
              setFormEmisCode(code);
              setFormEmisName(name);
            }}
          />

          {/* k286: раньше здесь был голый <svg> из <rect> без осей и подписей —
              владелец видел «четыре пустых бирюзовых квадрата». Теперь это
              мини-бары с ценой над каждым и коротким месяцем под ним, с ролью
              img и словесным описанием диапазона для скринридера. Меньше двух
              точек — графика нет вовсе (бары из одной колонки ничего не значат). */}
          {priceHistory.length === 1 && (
            <p className="text-xs mt-2" style={{ color: 'var(--muted)' }} data-testid="emis-price-history-empty">
              История появится после 2 синхронизаций: сейчас в копии ЕМИСС одна цена — {describePricePoints(priceHistory)}.
            </p>
          )}
          {priceHistory.length >= 2 && (
            /* role="img" — на корне блока: скринридер читает ОДНО описание графика
               (диапазон, период, единицу), а не набор цифр из баров. Сами бары
               помечены aria-hidden — их значения уже есть в подписи. */
            <div
              className="mt-2"
              data-testid="emis-price-chart"
              role="img"
              aria-label={`История цены ЕМИСС: за период ${describePricePeriod(priceHistory)} цена изменилась с ${formatPrice(priceHistory[0].price)} до ${formatPrice(priceHistory[priceHistory.length - 1].price)} ₽, ${unitWord(formUnit)}`}
            >
              <p className="text-xs mb-1" style={{ color: 'var(--muted)' }} aria-hidden="true">История цены ЕМИСС (по месяцам)</p>
              <div className="emis-hist" aria-hidden="true">
                {priceHistory.map((p, i) => {
                  const h = Math.max(Math.round((p.price / maxPrice) * 100), 4);
                  const edge = i === 0 || i === priceHistory.length - 1;
                  return (
                    <div
                      // Ключ — период: он уникален в ряду по месяцам (индекс ушёл бы в React при пересортировке).
                      key={`${p.year}-${p.month}`}
                      className={`emis-hist__bar${edge ? ' emis-hist__bar--edge' : ''}`}
                      data-testid="emis-price-bar"
                      aria-hidden="true"
                    >
                      <span className="keep-num emis-hist__value" data-testid="emis-price-bar-value">
                        {formatPrice(p.price)}&nbsp;₽
                      </span>
                      <span className="emis-hist__track">
                        <span className="emis-hist__fill" style={{ height: `${h}%` }} />
                      </span>
                      <span className="emis-hist__month" data-testid="emis-price-bar-month">
                        {SHORT_MONTHS[p.month - 1] ?? ''}
                      </span>
                    </div>
                  );
                })}
              </div>
              <p className="text-xs mt-1" style={{ color: 'var(--muted)' }} aria-hidden="true">
                {describePricePeriod(priceHistory)} · подсвечены первая и последняя цена
              </p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>
              {/* k1614 P0: «сейчас цена» — только у существующего продукта (id),
                  иначе у предзаполненного НОВОГО было «(сейчас не задана)». */}
              {editing?.id != null
                ? `Цена, ₽ за ${formUnit === 'KG' ? 'кг' : formUnit === 'L' ? 'л' : formUnit === 'PCS' ? 'шт' : 'уп'}${priceMap[String(editing.id)] != null ? ` (сейчас ${priceMap[String(editing.id)]})` : ' (сейчас не задана)'}`
                : `Цена при создании, ₽ за ${formUnit === 'KG' ? 'кг' : formUnit === 'L' ? 'л' : formUnit === 'PCS' ? 'шт' : 'уп'} (опционально)`}
            </label>
            {/* k274: на телефоне (≤767px) цена и дата — в колонку. В одной строке
                дате доставалось 170px, и её календарь выдавливало за лист;
                колонкой дата занимает всю ширину, а календарь из DatePicker
                выходит инлайн (см. useIsMobile там же). */}
            <div className={isMobile ? 'flex flex-col gap-2' : 'flex gap-2'} data-testid="price-row">
              <input
                type="text"
                inputMode="decimal"
                value={formPrice}
                onChange={e => setFormPrice(e.target.value)}
                placeholder="например, 210"
                aria-label="Цена"
                className="flex-1 px-3 py-2 rounded-lg outline-none"
                style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' }}
              />
              <div style={{ width: isMobile ? '100%' : 170 }} data-testid="price-date">
                <DatePicker
                  value={formPriceDate || null}
                  onChange={setFormPriceDate}
                  placeholder="Дата действия цены"
                />
              </div>
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
              Пусто = не менять. Новая цена добавляется срезом с даты (история сохраняется).
            </p>
          </div>
        </div>

        {/* k284: кнопка «Сохранить» приглушена — рядом причина, ПОЧЕМУ её нельзя
            нажать (раньше владелец видел только серую кнопку). Класс .modal-foot
            держит подвал листа: на ≤767px он static и идёт последним — кнопки
            доступны после прокрутки листа до конца (см. modals-popups.css). */}
        <div className="modal-foot flex items-center gap-3 mt-6">
          <Button variant="ghost" size="sm" onClick={handleClose}>Отмена</Button>
          <Button
            variant="primary"
            size="sm"
            onClick={handleSave}
            disabled={saveDisabled}
            aria-label="Сохранить продукт"
            aria-describedby={saveBlockedReason ? 'product-save-blocked-reason' : undefined}
          >
            Сохранить
          </Button>
          {/* Причина недоступности — визуально рядом с кнопкой и голосом скринридера
              (aria-describedby у кнопки). Кнопка активна — причины нет и span нет. */}
          {saveBlockedReason && (
            <span
              id="product-save-blocked-reason"
              className="text-xs"
              data-testid="save-blocked-reason"
              style={{ color: 'var(--muted)' }}
            >
              {saveBlockedReason}
            </span>
          )}
        </div>
      </div>
    </Modal>
  );
}

// Именованный экспорт для совместимости с тестами/импортами.
export { ProductFormModal as ProductFormModalComponent };
export { ProductFormModal };
