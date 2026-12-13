import { useEffect, useMemo, useRef, useState } from 'react';

import { api } from '../../api/client';
import type { MealType, RecipeCategory } from '../../types';
import { nonHttpUrl } from '../../utils/mediaUrl';
import { pluralize } from '../../utils/pluralize';
import { servingsWord } from '../../utils/text';
import { validateRecipe } from '../../utils/validation';
import { humanizeFieldError } from '../../utils/validationMessages';
import { normalizeProductName, useProductCategories } from '../FreeProductCreate';
import { previewTotals } from '../recipeEditorModel';
import {
  MEAL_TYPES,
  parseAmount,
  type EditableRecipe,
  type EditorProduct,
  type Row,
} from '../recipeEditorHelpers';
import { useToast } from '../ToastProvider';

/**
 * k2479: логика формы блюда вынесена из RecipeEditorModal в хук.
 *
 * Веб и мобильный рендерят один и тот же набор полей, поэтому поведение
 * (значения, строки состава, поиск продукта, валидация, сохранение) живёт
 * здесь одно на обе ветки. Различаются только обёртки и CSS-скоупы.
 */
export interface RecipeEditorFormOptions {
  /** null = создание */
  recipe: EditableRecipe | null;
  categories: RecipeCategory[];
  isAdmin?: boolean;
  onClose: () => void;
  onSaved: () => void;
}

let nextRowKey = 1;

export function useRecipeForm({ recipe, categories, isAdmin = false, onClose, onSaved }: RecipeEditorFormOptions) {
  const { showError, showSuccess } = useToast();
  const [products, setProducts] = useState<EditorProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const productCategories = useProductCategories(isAdmin);

  const [name, setName] = useState(recipe?.name ?? '');
  const [mealType, setMealType] = useState<MealType>(recipe?.mealType ?? 'LUNCH');
  const [category, setCategory] = useState(recipe?.categoryName ?? recipe?.category ?? '');
  const [categoryId, setCategoryId] = useState(recipe?.categoryId != null ? String(recipe.categoryId) : '');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [imageUrl, setImageUrl] = useState(recipe?.imageUrl ?? '');
  const [cookMinutes, setCookMinutes] = useState<string>(
    recipe?.cookMinutes != null ? String(recipe.cookMinutes) : '0',
  );
  const [baseServings, setBaseServings] = useState<string>(
    recipe?.baseServings != null ? String(recipe.baseServings) : '1',
  );
  // V41 (recipe-instructions-ui, подзадача 6): текст рецепта ОДНИМ блоком,
  // без разбивки на шаги — решение владельца. Переводы строк значимы.
  const [instructions, setInstructions] = useState(recipe?.instructions ?? '');
  const [description, setDescription] = useState(recipe?.description ?? '');
  const [rows, setRows] = useState<Row[]>(() =>
    (recipe?.ingredients ?? []).map(ri => ({
      key: nextRowKey++,
      ingredientId: ri.ingredientId,
      query: ri.ingredient?.name ?? (ri as { ingredientName?: string }).ingredientName ?? '',
      amount: String(ri.amount),
    })),
  );

  // Поиск продукта: постоянное поле над составом (макет) вместо кнопки «+ ингредиент».
  const [search, setSearch] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [openRow, setOpenRow] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  // Esc закрывает открытый список категорий (макет: состояние формы, не экран).
  useEffect(() => {
    if (!categoryOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCategoryOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [categoryOpen]);

  // k837: legacy-рецепт без categoryId — находим id по имени в справочнике.
  useEffect(() => {
    if (categoryId || !category) return;
    const found = categories.find(c => c.name.toLowerCase() === category.trim().toLowerCase());
    if (found) setCategoryId(String(found.id));
  }, [categories, category, categoryId]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await api.get<unknown>('/admin/products', { params: { size: '1000' } });
        const list = Array.isArray(res) ? res : ((res as { content?: EditorProduct[] })?.content ?? []);
        if (alive) setProducts(list);
      } catch (err: unknown) {
        if (alive) showError(err instanceof Error ? err.message : 'Не удалось загрузить продукты');
      } finally {
        if (alive) setProductsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [showError]);

  const productById = useMemo(() => {
    const m = new Map<string, EditorProduct>();
    products.forEach(p => m.set(String(p.id), p));
    return m;
  }, [products]);

  // k1687 (R8): расчёт предпросмотра вынесен в recipeEditorModel.
  const preview = useMemo(
    () => previewTotals({ rows, baseServings, productById, parseAmount }),
    [rows, baseServings, productById],
  );

  /** Есть штучная строка без веса штуки — ккал посчитать нельзя, показываем только граммы. */
  const onlyGrams = useMemo(
    () => rows.some(r => {
      const p = r.ingredientId ? productById.get(String(r.ingredientId)) : undefined;
      return !!p && (p.unit === 'PCS' || p.unit === 'PACK') && p.pieceWeightG == null;
    }),
    [rows, productById],
  );

  const takenIds = useMemo(
    () => new Set(rows.filter(r => r.ingredientId).map(r => String(r.ingredientId))),
    [rows],
  );

  const searchSuggestions = useMemo(() => {
    if (!searchOpen) return [];
    const q = normalizeProductName(search);
    const pool = products.filter(p => !takenIds.has(String(p.id)));
    const hits = q ? pool.filter(p => normalizeProductName(p.name).includes(q)) : pool;
    return hits.slice(0, q ? 5 : 4);
  }, [searchOpen, search, products, takenIds]);

  /** Свободный ввод: ≥2 символа и в справочнике нет даже частичного совпадения. */
  const freeQuery = useMemo(() => {
    const q = normalizeProductName(search);
    if (q.length < 2) return '';
    return products.some(p => normalizeProductName(p.name).includes(q)) ? '' : search.trim();
  }, [search, products]);

  const rowSuggestions = (row: Row): EditorProduct[] => {
    if (row.ingredientId) return [];
    const q = normalizeProductName(row.query);
    if (!q) return [];
    return products
      .filter(p => normalizeProductName(p.name).includes(q) && !takenIds.has(String(p.id)))
      .slice(0, 7);
  };

  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)));

  const removeRow = (key: number) => setRows(prev => prev.filter(r => r.key !== key));

  const pushRow = (p: EditorProduct) => {
    setRows(prev => [...prev, { key: nextRowKey++, ingredientId: String(p.id), query: p.name, amount: '' }]);
  };

  /** Выбор продукта из подсказок верхнего поля: строка появляется, поле чистится и держит фокус. */
  const addProduct = (p: EditorProduct) => {
    pushRow(p);
    setSearch('');
    setSearchOpen(true);
    searchRef.current?.focus();
  };

  /** Продукт создан из формы: добавляем его в справочник и сразу в состав. */
  const addCreatedProduct = (p: { id: string; name: string; unit: EditorProduct['unit'] }) => {
    setProducts(prev => (prev.some(x => String(x.id) === String(p.id))
      ? prev
      : [...prev, { id: p.id, name: p.name, unit: p.unit, kcalPer100g: null, pieceWeightG: null }]));
    pushRow({ id: p.id, name: p.name, unit: p.unit, kcalPer100g: null, pieceWeightG: null });
    setSearch('');
    setSearchOpen(false);
  };

  const bump = (field: 'cookMinutes' | 'baseServings', delta: number) => {
    const raw = field === 'cookMinutes' ? cookMinutes : baseServings;
    const min = field === 'cookMinutes' ? 0 : 1;
    const n = Number(String(raw).replace(',', '.'));
    const next = Math.max(min, (Number.isFinite(n) ? n : min) + delta);
    if (field === 'cookMinutes') setCookMinutes(String(next));
    else setBaseServings(String(next));
  };

  const servings = Number(String(baseServings).replace(',', '.')) || 1;
  const cookMins = Number(String(cookMinutes).replace(',', '.')) || 0;

  const categoryOptions = useMemo(
    () => [{ value: '', label: 'Без категории' }, ...categories.map(c => ({ value: String(c.id), label: c.name }))],
    [categories],
  );
  const categoryLabel = categoryOptions.find(o => o.value === categoryId)?.label
    ?? (category.trim() || 'Без категории');

  const chooseCategory = (value: string) => {
    setCategoryId(value);
    const found = categories.find(c => String(c.id) === value);
    setCategory(found?.name ?? '');
    setCategoryOpen(false);
  };

  const stepsCount = instructions.split('\n').map(s => s.trim()).filter(Boolean).length;

  const summary = useMemo(() => {
    const n = rows.length;
    return {
      positions: `${n} ${pluralize(n, ['позиция', 'позиции', 'позиций'])}`,
      minutes: `${cookMins} мин`,
      servings: `${servings} ${servingsWord(servings)}`,
    };
  }, [rows.length, cookMins, servings]);

  const handleSave = async () => {
    const meaningful = rows.filter(r => r.ingredientId || r.query.trim() || r.amount.trim());
    const rowErrors: string[] = [];
    meaningful.forEach((r, i) => {
      if (!r.ingredientId) rowErrors.push(`Строка ${i + 1}: выберите продукт из списка`);
      if (parseAmount(r.amount) == null) rowErrors.push(`Строка ${i + 1}: укажите количество больше нуля`);
    });
    const servingsValue = parseAmount(baseServings);
    const cook = cookMinutes.trim() === '' ? 0 : Number(cookMinutes.replace(',', '.'));
    const fieldErrors = validateRecipe({
      name,
      mealType,
      baseServings: servingsValue ?? 0,
      ingredients: meaningful.filter(r => r.ingredientId && parseAmount(r.amount) != null),
    }).map(humanizeFieldError);
    if (cookMinutes.trim() !== '' && (Number.isNaN(cook) || cook < 0)) {
      fieldErrors.push('Время готовки не может быть отрицательным');
    }
    // k1693 (шаг 7): битая ссылка — вежливая ошибка в форме, а не 400 от бэкенда.
    if (isAdmin && imageUrl.trim() && nonHttpUrl(imageUrl)) {
      fieldErrors.push('Ссылка на картинку должна начинаться с http:// или https://');
    }
    const all = [...fieldErrors, ...rowErrors];
    if (all.length > 0) {
      setErrors(all);
      return;
    }
    setErrors([]);
    const payload = {
      name: name.trim(),
      mealType,
      category: category.trim() || undefined,
      categoryId: categoryId ? Number(categoryId) : undefined,
      // k1693 (шаг 7): поле картинки — админское. Не-админу его не отправляем вовсе:
      // `undefined` уходит в JSON как отсутствующее поле = «не трогать».
      // Админ с пустым полем шлёт '' (явная очистка): null бэкенд понимает как
      // «поле не прислано» и картинку оставляет.
      imageUrl: isAdmin ? imageUrl.trim() : undefined,
      cookMinutes: cook,
      baseServings: servingsValue,
      // V41: пустая строка → null («не заполнено»), чтобы UI показал заглушку.
      description: description.trim() ? description : null,
      instructions: instructions.trim() ? instructions : null,
      ingredients: meaningful.map(r => ({
        ingredientId: r.ingredientId as string | number,
        amount: parseAmount(r.amount) as number,
      })),
    };
    try {
      setSaving(true);
      if (recipe) {
        await api.put(`/admin/recipes/${recipe.id}`, payload);
        showSuccess('Рецепт обновлён');
      } else {
        await api.post('/admin/recipes', payload);
        showSuccess('Рецепт создан');
      }
      onSaved();
      onClose();
    } catch (err: unknown) {
      const detail = (err as { error?: { detail?: string; title?: string } })?.error?.detail
        ?? (err as Error)?.message
        ?? 'Не удалось сохранить рецепт';
      showError(detail);
    } finally {
      setSaving(false);
    }
  };

  return {
    // режим
    isEdit: recipe != null,
    title: recipe ? 'Редактирование блюда' : 'Новое блюдо',
    titleMobile: recipe ? 'Редактирование' : 'Новое блюдо',
    // значения
    name, setName,
    mealType, setMealType,
    categoryId, categoryLabel, categoryOpen, setCategoryOpen, chooseCategory, categoryOptions,
    imageUrl, setImageUrl,
    cookMinutes, setCookMinutes,
    baseServings, setBaseServings,
    instructions, setInstructions,
    description, setDescription,
    // состав
    rows, updateRow, removeRow, productById, rowSuggestions,
    productsLoading, products, productCategories,
    search, setSearch, searchOpen, setSearchOpen, searchRef,
    searchSuggestions, freeQuery, addProduct, addCreatedProduct,
    openRow, setOpenRow,
    // сводка
    preview, onlyGrams, stepsCount, summary, servings, cookMins,
    // служебное
    mealTypes: MEAL_TYPES,
    errors, saving, handleSave, bump,
    isAdmin, recipe, onClose,
  };
}

export type RecipeForm = ReturnType<typeof useRecipeForm>;
