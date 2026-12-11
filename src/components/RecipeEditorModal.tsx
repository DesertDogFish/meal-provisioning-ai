import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';

import { api } from '../api/client';
import { validateRecipe } from '../utils/validation';
import { humanizeFieldError } from '../utils/validationMessages';
import type { MealType, RecipeCategory } from '../types';

import FreeProductCreate, { useProductCategories, normalizeProductName } from './FreeProductCreate';
import { Button } from './Button';
import Modal from './Modal';
import { useToast } from './ToastProvider';
import AmountInput from './AmountInput';
import { nonHttpUrl } from '../utils/mediaUrl';

import { RecipeThumbnail } from './RecipeThumbnail';
import {
  EditorProduct, EditableRecipe, Row, MEAL_TYPES, rowAmountValue, parseAmount,
} from './recipeEditorHelpers';
let rowSeq = 1;
interface Props {
  recipe: EditableRecipe | null; // null = создание
  categories: RecipeCategory[];
  isAdmin?: boolean;
  onClose: () => void;
  onSaved: () => void;
}
export type { EditorProduct, EditableRecipe } from './recipeEditorHelpers';
export default function RecipeEditorModal({ recipe, categories, isAdmin = false, onClose, onSaved }: Props) {
  const { showError, showSuccess } = useToast();
  const [products, setProducts] = useState<EditorProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const productCategories = useProductCategories(isAdmin);
  const [name, setName] = useState(recipe?.name ?? '');
  const [mealType, setMealType] = useState<MealType>(recipe?.mealType ?? 'LUNCH');
  const [category, setCategory] = useState(recipe?.categoryName ?? recipe?.category ?? '');
  const [categoryId, setCategoryId] = useState(recipe?.categoryId != null ? String(recipe.categoryId) : '');
  const [imageUrl, setImageUrl] = useState(recipe?.imageUrl ?? '');
  const [cookMinutes, setCookMinutes] = useState<string>(
    recipe?.cookMinutes != null ? String(recipe.cookMinutes) : '0'
  );
  const [baseServings, setBaseServings] = useState<string>(
    recipe?.baseServings != null ? String(recipe.baseServings) : '1'
  );
  // V41 (recipe-instructions-ui, подзадача 6): текст рецепта ОДНИМ блоком,
  // без разбивки на шаги — решение владельца. Переводы строк значимы.
  const [instructions, setInstructions] = useState(recipe?.instructions ?? '');
  const [description, setDescription] = useState(recipe?.description ?? '');
  const [rows, setRows] = useState<Row[]>(() =>
    (recipe?.ingredients ?? []).map(ri => ({
      key: rowSeq++,
      ingredientId: ri.ingredientId,
      query: ri.ingredient?.name ?? (ri as { ingredientName?: string }).ingredientName ?? '',
      amount: String(ri.amount),
    }))
  );
  const [openPicker, setOpenPicker] = useState<number | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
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
  }, []);
  const productById = useMemo(() => {
    const m = new Map<string, EditorProduct>();
    products.forEach(p => m.set(String(p.id), p));
    return m;
  }, [products]);
  const preview = useMemo(() => {
    const servings = Number(baseServings.replace(',', '.')) || 1;
    let grams = 0;
    let kcal = 0;
    for (const row of rows) {
      if (!row.ingredientId) continue;
      const p = productById.get(String(row.ingredientId));
      const amount = parseAmount(row.amount);
      if (!p || amount == null) continue;
      const g = p.unit === 'PCS' || p.unit === 'PACK'
        ? amount * (p.pieceWeightG ?? 0)
        : amount * 1000;
      grams += g;
      kcal += (p.kcalPer100g ?? 0) * (g / 100);
    }
    return { kcalPerServing: Math.round(kcal / servings), gramsPerServing: Math.round(grams / servings) };
  }, [rows, baseServings, productById]);
  const suggestionsFor = (row: Row): EditorProduct[] => {
    if (row.ingredientId) return [];
    const q = row.query.trim().toLowerCase();
    if (!q) return [];
    const taken = new Set(rows.filter(r => r.ingredientId).map(r => r.ingredientId));
    return products
      .filter(p => p.name.toLowerCase().includes(q) && !taken.has(String(p.id)))
      .slice(0, 7);
  };
  const updateRow = (key: number, patch: Partial<Row>) =>
    setRows(prev => prev.map(r => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = () => setRows(prev => [...prev, { key: rowSeq++, ingredientId: null, query: '', amount: '' }]);
  const removeRow = (key: number) => setRows(prev => prev.filter(r => r.key !== key));
  const handleSave = async () => {
    const meaningful = rows.filter(r => r.ingredientId || r.query.trim() || r.amount.trim());
    const rowErrors: string[] = [];
    meaningful.forEach((r, i) => {
      if (!r.ingredientId) rowErrors.push(`Строка ${i + 1}: выберите продукт из списка`);
      if (parseAmount(r.amount) == null) rowErrors.push(`Строка ${i + 1}: укажите количество больше нуля`);
    });
    const servings = parseAmount(baseServings);
    const cook = cookMinutes.trim() === '' ? 0 : Number(cookMinutes.replace(',', '.'));
    const fieldErrors = validateRecipe({
      name,
      mealType,
      baseServings: servings ?? 0,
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
      baseServings: servings,
      // V41: пустая строка → null («не заполнено»), чтобы UI показал заглушку,
      // а не пустой блок. Переводы строк сохраняются как есть.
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
  const inputStyle = { background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--text)' };
  return (
    <Modal onClose={onClose}>
      <div
        className="modal-sheet rounded-2xl shadow-xl w-full max-w-2xl p-6"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        role="dialog"
        aria-modal="true"
        aria-label={recipe ? 'Редактирование блюда' : 'Новое блюдо'}
      >
        <div className="modal-head flex items-start justify-between mb-4">
          <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>
            {recipe ? 'Редактирование блюда' : 'Новое блюдо'}
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose} aria-label="Закрыть" className="px-2 py-1 rounded-lg">
            <X size={18} />
          </Button>
        </div>
        <div className="space-y-3">
          <div>
            <label className="block text-sm mb-1" style={{ color: 'var(--muted)' }} htmlFor="recipe-name">
              Название
            </label>
            <input
              id="recipe-name"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="Например: Уха из рыбных консервов"
              className="w-full px-3 py-2.5 rounded-lg outline-none"
              style={inputStyle}
            />
          </div>
          {/**
            * k1693 (ADR 17, шаг 7): ссылка на картинку — ТОЛЬКО админу. Бэкенд не
            * просто прячет поле: не-админу PUT/POST с imageUrl отвечает 403, поэтому
            * поле не рендерим и не отправляем (payload.imageUrl тогда не задан).
            */}
          {isAdmin && (
            <div data-testid="recipe-image-admin">
              <label className="block text-sm mb-1" style={{ color: 'var(--muted)' }} htmlFor="recipe-image-url">
                Ссылка на картинку (только админ)
              </label>
              <input
                id="recipe-image-url"
                aria-label="Ссылка на картинку"
                type="url"
                value={imageUrl}
                onChange={e => setImageUrl(e.target.value)}
                placeholder="https://example.com/photo.jpg"
                aria-describedby="recipe-image-hint"
                className="w-full px-3 py-2.5 rounded-lg outline-none"
                style={inputStyle}
              />
              <p id="recipe-image-hint" className="text-xs mt-1" style={{ color: 'var(--muted)' }} data-testid="recipe-image-hint">
                http или https, не больше 5 МБ; JPEG, PNG, WebP или GIF (SVG нельзя).
                Картинка скачается и сохранится в базе; тот же адрес повторно не скачивается,
                пустое поле убирает картинку.
              </p>
              {recipe?.sourceUrl ? (
                <a href={recipe.sourceUrl} target="_blank" rel="noreferrer" className="text-xs underline" style={{ color: 'var(--w1)' }} data-testid="recipe-editor-source">
                  Источник: {recipe.sourceName || recipe.sourceUrl}
                </a>
              ) : null}
              <div className="mt-2">
                {imageUrl.trim() === (recipe?.imageUrl ?? '').trim() ? (
                  // Поле не трогали — показываем то, что реально лежит в БД.
                  <RecipeThumbnail imageAssetId={recipe?.imageAssetId} name={name} size={72} />
                ) : (
                  <RecipeThumbnail imageUrl={nonHttpUrl(imageUrl) ? null : imageUrl} name={name} size={72} />
                )}
              </div>
            </div>
          )}
          {!isAdmin && recipe?.imageAssetId ? (
            <div className="mt-2">
              <RecipeThumbnail imageAssetId={recipe.imageAssetId} name={name} size={72} />
            </div>
          ) : null}
          <div>
            <span className="block text-sm mb-1" style={{ color: 'var(--muted)' }}>Тип приёма</span>
            {/* Fix-7 (п.3): выбор «или-или» — сегментированный контрол (.seg),
                а не четыре разрозненные кнопки: визуально единая группа */}
            <div className="seg" role="group" aria-label="Тип приёма">
              {MEAL_TYPES.map(mt => (
                <button
                  key={mt.value}
                  type="button"
                  className={`seg-btn ${mealType === mt.value ? 'active' : ''}`}
                  aria-pressed={mealType === mt.value}
                  onClick={() => setMealType(mt.value)}
                >
                  {mt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-sm mb-1" style={{ color: 'var(--muted)' }} htmlFor="recipe-category">
                Категория
              </label>
              <select
                id="recipe-category"
                value={categoryId}
                onChange={e => {
                  const next = e.target.value;
                  setCategoryId(next);
                  const found = categories.find(c => String(c.id) === next);
                  setCategory(found?.name ?? '');
                }}
                className="w-full px-3 py-2.5 rounded-lg outline-none"
                style={inputStyle}
              >
                <option value="">Без категории</option>
                {categories.map(c => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-sm mb-1" style={{ color: 'var(--muted)' }} htmlFor="recipe-cook">
                Готовка, мин (0 = без огня)
              </label>
              <input
                id="recipe-cook"
                type="number"
                min={0}
                value={cookMinutes}
                onChange={e => setCookMinutes(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg outline-none"
                style={inputStyle}
              />
            </div>
            <div>
              <label className="block text-sm mb-1" style={{ color: 'var(--muted)' }} htmlFor="recipe-servings">
                Порций в рецепте (base)
              </label>
              <input
                id="recipe-servings"
                type="number"
                min={1}
                value={baseServings}
                onChange={e => setBaseServings(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg outline-none"
                style={inputStyle}
              />
            </div>
          </div>
          {/* V41 (recipe-instructions-ui, п.6): описание и текст рецепта одним блоком.
              Многострочное поле — потому что переводы строк и есть структура рецепта;
              отдельной таблицы шагов сознательно нет (решение владельца 03.12.2026). */}
          <div>
            <label className="block text-sm mb-1" style={{ color: 'var(--muted)' }} htmlFor="recipe-description">
              Описание (необязательно)
            </label>
            <input
              id="recipe-description"
              type="text"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Короткая заметка о блюде"
              maxLength={2000}
              className="w-full px-3 py-2.5 rounded-lg outline-none"
              style={inputStyle}
              data-testid="recipe-description-input"
            />
          </div>
          <div>
            <label className="block text-sm mb-1" style={{ color: 'var(--muted)' }} htmlFor="recipe-instructions">
              Рецепт (необязательно)
            </label>
            <textarea
              id="recipe-instructions"
              value={instructions}
              onChange={e => setInstructions(e.target.value)}
              placeholder={'1. Подготовить продукты\n2. …\n3. …'}
              /* k328 (05.12.2026): 8 строк раздували форму до ~700px и гнали
                 «Отмена/Создать блюдо» за экран телефона. Держим 5 строк —
                 лист модалки (.modal-sheet) укладывается в экран, клавиатура
                 не закрывает кнопки (их поднимает --modal-vvh у <Modal>).
                 Растянуть при необходимости можно вниз (resize: vertical). */
              rows={5}
              maxLength={20000}
              className="w-full px-3 py-2.5 rounded-lg outline-none"
              style={{ ...inputStyle, fontFamily: 'inherit', lineHeight: 1.5, resize: 'vertical' }}
              data-testid="recipe-instructions-input"
            />
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
              Пишите как удобно: каждый шаг с новой строки — в режиме «Готовим» они пронумеруются сами.
            </p>
          </div>
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                Состав (количество на {baseServings || 1} порц.)
              </span>
              {/* Fix-7 (п.2): «+ ингредиент» торчал текстовой pill-кнопкой —
                  теперь компактная иконочная, вровень со строкой заголовка */}
              <Button type="button" variant="primary" size="sm" iconOnly onClick={addRow}
                      aria-label="Добавить ингредиент" title="Добавить ингредиент"
                      icon={<Plus size={16} />} />
            </div>
            {productsLoading && (
              <p className="text-sm py-2" style={{ color: 'var(--muted)' }}>Загрузка продуктов…</p>
            )}
            <div className="space-y-2">
              {rows.map(row => {
                const product = row.ingredientId ? productById.get(String(row.ingredientId)) : undefined;
                const suggestions = openPicker === row.key ? suggestionsFor(row) : [];
                const nq = normalizeProductName(row.query);
                const freeRow = !row.ingredientId && nq.length >= 2
                  && !products.some(p => normalizeProductName(p.name).includes(nq));
                // k414: обёртка строки — сама сетка; кнопка «Удалить строку» растёт
                // вниз внутри неё (была 36×31 px — меньше тач-таргета 44×44).
                return (
                  <div key={row.key} className="relative grid grid-cols-[1fr_auto_36px] gap-2 items-stretch">
                    <div className="relative">
                      <input
                        type="text"
                        aria-label="Продукт"
                        value={product ? product.name : row.query}
                        onChange={e => updateRow(row.key, { query: e.target.value, ingredientId: null })}
                        onFocus={() => setOpenPicker(row.key)}
                        onBlur={() => setTimeout(() => setOpenPicker(null), 150)}
                        placeholder="Найти продукт…"
                        className="w-full px-3 py-2 rounded-lg outline-none text-sm"
                        style={inputStyle}
                      />
                      {suggestions.length > 0 && (
                        <ul
                          className="absolute z-10 mt-1 w-full overflow-y-auto text-sm"
                          style={{ background: 'var(--elev)', border: '1px solid var(--border)', borderRadius: 'var(--r-input, 8px)', maxHeight: 224 }}
                        >
                          {suggestions.map(p => (
                            <li key={p.id}>
                              <button
                                type="button"
                                className="w-full text-left px-3 py-2 hover:opacity-80"
                                style={{ color: 'var(--text)' }}
                                onMouseDown={() => {
                                  updateRow(row.key, { ingredientId: String(p.id), query: p.name });
                                  setOpenPicker(null);
                                }}
                              >
                                {p.name}
                                <span className="ml-2 text-xs" style={{ color: 'var(--muted)' }}>
                                  {p.kcalPer100g != null ? `${Math.round(p.kcalPer100g)} ккал/100${p.unit === 'L' ? 'мл' : 'г'}` : ''}
                                </span>
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {/* U31 (список 26.10): количество в г/мл с переключателем «г↔кг» —
                        без «0,015 кг»; наружу по-прежнему базовые единицы (контракт T0) */}
                    <AmountInput
                      size="sm"
                      value={rowAmountValue(row.amount)}
                      unit={product?.unit ?? 'PCS'}
                      onChange={v => updateRow(row.key, { amount: String(v) })}
                      ariaLabel="Количество"
                    />
                    {/* Fix-5 (п.14): иконка-действие без обводки — не «кнопка-кирпич».
                        k414: было 36×31 px (иконка 15px + p-2) — меньше тач-таргета
                        44×44. Колонка 36px не меняется, кнопка растёт вниз в строку
                        (input 44px) и остаётся выровненной с ним по верхнему краю. */}
                    <button
                      type="button"
                      aria-label="Удалить строку"
                      title="Удалить строку"
                      onClick={() => removeRow(row.key)}
                      className="p-2 self-start mt-1 min-h-11 flex items-center justify-center transition-colors"
                      style={{ color: 'var(--muted)', borderRadius: 'var(--r-input, 8px)' }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = 'var(--danger)'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = 'var(--muted)'; }}
                    >
                      <Trash2 size={15} />
                    </button>
                    {freeRow && (
                      <div className="col-span-3">
                        <FreeProductCreate
                          query={row.query.trim()}
                          isAdmin={isAdmin}
                          categories={productCategories}
                          testId="recipe-create-product"
                          onCreated={(np) => {
                            setProducts(prev => prev.some(x => String(x.id) === np.id)
                              ? prev
                              : [...prev, { id: np.id, name: np.name, unit: np.unit, kcalPer100g: null, pieceWeightG: null }]);
                            updateRow(row.key, { ingredientId: np.id, query: np.name });
                            setOpenPicker(null);
                          }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-xs mt-2" style={{ color: 'var(--muted)' }}>
              ≈ {preview.kcalPerServing} ккал/порция · {preview.gramsPerServing} г/порция (расчёт из продуктов, CR-1)
            </p>
          </div>
          {errors.length > 0 && (
            <ul className="text-sm space-y-1 rounded-lg px-3 py-2" style={{ background: 'color-mix(in srgb, var(--danger) 12%, transparent)', color: 'var(--danger)' }}>
              {errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="modal-foot flex justify-end gap-3 mt-6">
          <Button variant="ghost" onClick={onClose}>Отмена</Button>
          <Button variant="primary" onClick={handleSave} loading={saving}>
            {saving ? 'Сохранение…' : recipe ? 'Сохранить изменения' : 'Создать блюдо'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}