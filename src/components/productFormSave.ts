/**
 * k1687 (R8): сохранение продукта - вынесено из ProductFormModal.tsx.
 *
 * Валидация обязательных полей, PUT/POST продукта, установка цены и тосты об ошибках.
 */
import { createProduct, setIngredientPrice, updateProduct } from '../hooks/useProductApi';
import type { UnitOfMeasure } from '../types';
import { errorDetail, toApiError } from '../utils/apiError';
import { isHttpUrl } from '../utils/url';

import type { ProductFormModalProduct } from './ProductFormModal';

export interface ProductSaveDeps {
  formName: string;
  formCategory: string;
  formUnit: UnitOfMeasure;
  formCalories: number | null;
  formPieceWeightG: number | null;
  formImageUrl: string;
  formPackSize: number | null;
  formRoundToPacks: boolean;
  formEmisCode: string;
  formPrice: string;
  formPriceDate: string;
  duplicateWarning: { type: 'hard' | 'soft'; message: string } | null;
  editing: ProductFormModalProduct | null;
  showError: (message: string) => void;
  showSuccess: (message: string) => void;
  handleClose: () => void;
  onSaved?: () => void | Promise<void>;
}

export function createProductSave({
  formName, formCategory, formUnit, formCalories, formPieceWeightG, formImageUrl, formPackSize, formRoundToPacks,
  formEmisCode, formPrice, formPriceDate, duplicateWarning, editing, showError, showSuccess, handleClose, onSaved,
}: ProductSaveDeps) {
  const handleSave = async () => {
    if (!formName || !formCategory) {
      showError('Заполните обязательные поля');
      return;
    }
    if (duplicateWarning?.type === 'hard') {
      showError('Продукт с таким именем и единицей уже существует');
      return;
    }
    if ((formUnit === 'PCS' || formUnit === 'PACK') && formCalories && !formPieceWeightG) {
      showError('Для шт/уп с калорийностью обязателен вес 1 шт/уп в граммах');
      return;
    }
    const imageUrl = formImageUrl.trim();
    if (imageUrl && !isHttpUrl(imageUrl)) {
      showError('Ссылка на картинку должна начинаться с http:// или https://');
      return;
    }

    try {
      const body = {
        name: formName,
        categoryId: parseInt(formCategory),
        unit: formUnit,
        packSize: formPackSize,
        roundToPacks: formRoundToPacks,
        kcalPer100g: formCalories,
        pieceWeightG: formPieceWeightG,
        emisCode: formEmisCode.trim() || null,
        imageUrl: imageUrl || null,
      };

      let savedId: string | number | undefined = editing?.id;
      // k1614 P0: PUT только когда есть id (иначе было `PUT /admin/products/undefined`
      // для `initialProduct` без id — «Создать продукт» из мобильного «Разбора»).
      if (editing?.id != null) {
        await updateProduct(editing.id, body);
        showSuccess('Продукт обновлён');
      } else {
        const created = await createProduct<{ id?: string | number }>(body);
        savedId = created?.id ?? savedId;
        showSuccess('Продукт создан');
      }

      const priceVal = Number(formPrice.replace(',', '.'));
      if (formPrice.trim() && savedId != null) {
        if (!(priceVal > 0)) {
          showError('Цена должна быть числом больше нуля');
        } else {
          try {
            await setIngredientPrice({
              ingredientId: savedId,
              pricePerUnit: priceVal,
              currency: 'RUB',
              effectiveFrom: formPriceDate || new Date().toISOString().slice(0, 10),
            });
            showSuccess('Цена установлена');
          } catch (priceErr) {
            showError(errorDetail(priceErr) ?? 'Продукт сохранён, но цену установить не удалось');
          }
        }
      }

      const cb = onSaved;
      if (cb) await cb();
      handleClose();
    } catch (error) {
      // Сужение через общий хелпер: без него приходилось писать String(error?.message)
      // на any, и опечатка в поле молча давала пустую строку.
      const e = toApiError(error);
      const raw = `${e.message ?? ''} ${e.detail ?? ''}`;
      if (raw.includes('DUPLICATE_PRODUCT') || /already exists/i.test(raw)) {
        showError('Продукт с таким названием и единицей измерения уже существует.');
      } else {
        showError(errorDetail(error) ?? 'Ошибка сохранения');
      }
    }
  };

  return handleSave;
}
