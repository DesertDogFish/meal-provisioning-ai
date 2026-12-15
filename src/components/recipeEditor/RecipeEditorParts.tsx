import { useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Search, Trash2 } from 'lucide-react';

import { mediaUrl, nonHttpUrl } from '../../utils/mediaUrl';
import { pluralize } from '../../utils/pluralize';
import AmountInput from '../AmountInput';
import FreeProductCreate from '../FreeProductCreate';
import RecipeThumbnail from '../RecipeThumbnail';

import type { RecipeForm } from './useRecipeForm';

/**
 * k2479: общие поля редактора блюда.
 *
 * Разметка одна на веб и мобильный (классы `.re-*` из макета), а оформление
 * разведено по двум файлам: recipe-editor-web.css скоупит `#recipe-editor`,
 * recipe-editor-mobile.css — `[data-recipe-editor]`. Поэтому здесь нет ни
 * одного media query и ни инлайн-стилей: всё решает скоуп-родитель.
 */

export function FieldLabel({ htmlFor, children, required }: {
  htmlFor?: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="re-label" htmlFor={htmlFor}>
      {children}
      {required && <span className="req" aria-hidden="true">*</span>}
    </label>
  );
}

export function Stepper({ form, field, id, label, aria }: {
  form: RecipeForm;
  field: 'cookMinutes' | 'baseServings';
  id: string;
  label: string;
  aria: string;
}) {
  const value = field === 'cookMinutes' ? form.cookMinutes : form.baseServings;
  const setValue = field === 'cookMinutes' ? form.setCookMinutes : form.setBaseServings;
  return (
    <div className="re-stepper">
      <button type="button" className="re-stepper-btn" aria-label={`Меньше ${aria}`} onClick={() => form.bump(field, -1)}>−</button>
      <input
        id={id}
        aria-label={label}
        type="number"
        inputMode="numeric"
        min={field === 'cookMinutes' ? 0 : 1}
        className="re-stepper-input"
        value={value}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="button" className="re-stepper-btn" aria-label={`Больше ${aria}`} onClick={() => form.bump(field, 1)}>+</button>
    </div>
  );
}

export function MealTypeSeg({ form }: { form: RecipeForm }) {
  return (
    <div className="seg seg--scroll" role="group" aria-label="Тип приёма">
      {form.mealTypes.map((mt) => (
        <button
          key={mt.value}
          type="button"
          className={`seg-btn ${form.mealType === mt.value ? 'active' : ''}`}
          aria-pressed={form.mealType === mt.value}
          onClick={() => form.setMealType(mt.value)}
        >
          {mt.label}
        </button>
      ))}
    </div>
  );
}

export function CategoryDropdown({ form }: { form: RecipeForm }) {
  return (
    <div className="dd">
      <button
        className="dd-btn"
        type="button"
        aria-haspopup="listbox"
        aria-expanded={form.categoryOpen}
        aria-label="Категория"
        onClick={() => form.setCategoryOpen(!form.categoryOpen)}
      >
        <span>{form.categoryLabel}</span>
        <ChevronDown size={12} aria-hidden />
      </button>
      {form.categoryOpen && (
        <div className="dd-menu" role="listbox" aria-label="Категории блюда">
          {form.categoryOptions.map((o) => (
            <button
              key={o.value}
              type="button"
              role="option"
              aria-selected={o.value === form.categoryId}
              className="dd-item"
              onClick={() => form.chooseCategory(o.value)}
            >
              {o.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ImageField({ form }: { form: RecipeForm }) {
  const [zoom, setZoom] = useState(false);
  const pointerRef = useRef<'mouse' | 'touch'>('mouse');
  const src = mediaUrl(form.recipe?.imageAssetId) ?? (form.imageUrl.trim() && !nonHttpUrl(form.imageUrl) ? form.imageUrl.trim() : null);
  const showZoom = zoom && !!src;
  return (
    <div className="re-sec">
      <FieldLabel htmlFor="recipe-image-url">Картинка</FieldLabel>
      <div className="re-img">
        <button
          type="button"
          className="re-img-tile"
          aria-label={src ? 'Увеличить картинку' : 'Картинка блюда'}
          onPointerDown={(e) => { pointerRef.current = e.pointerType === 'mouse' ? 'mouse' : 'touch'; }}
          onMouseEnter={() => { if (pointerRef.current === 'mouse') setZoom(true); }}
          onMouseLeave={() => { if (pointerRef.current === 'mouse') setZoom(false); }}
          onFocus={() => { if (pointerRef.current === 'mouse') setZoom(true); }}
          onBlur={() => setZoom(false)}
          onClick={() => { if (pointerRef.current !== 'mouse') setZoom((v) => !v); }}
        >
          {form.imageUrl.trim() === (form.recipe?.imageUrl ?? '').trim() ? (
            <RecipeThumbnail imageAssetId={form.recipe?.imageAssetId} name={form.name} size={64} />
          ) : (
            <RecipeThumbnail imageUrl={nonHttpUrl(form.imageUrl) ? null : form.imageUrl} name={form.name} size={64} />
          )}
        </button>
        <div className="re-sec re-sec--tight">
          {form.isAdmin ? (
            <div data-testid="recipe-image-admin">
              <input
                id="recipe-image-url"
                aria-label="Ссылка на картинку"
                type="url"
                className="inp"
                value={form.imageUrl}
                onChange={(e) => form.setImageUrl(e.target.value)}
                placeholder="https://example.com/photo.jpg"
                aria-describedby="recipe-image-hint"
              />
              <p id="recipe-image-hint" className="re-hint" data-testid="recipe-image-hint">
                http или https, не больше 5 МБ; JPEG, PNG, WebP или GIF (SVG нельзя).
                Пустое поле убирает картинку.
              </p>
              {form.recipe?.sourceUrl ? (
                <a
                  href={form.recipe.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="re-source"
                  data-testid="recipe-editor-source"
                >
                  Источник: {form.recipe.sourceName || form.recipe.sourceUrl}
                </a>
              ) : null}
            </div>
          ) : (
            <p className="re-hint">Картинку меняет администратор.</p>
          )}
        </div>
      </div>
      {showZoom && (
        <div className="re-img-zoom is-on" style={{ backgroundImage: `url("${src}")` }} aria-hidden="true" />
      )}
    </div>
  );
}

export function IngredientSearch({ form }: { form: RecipeForm }) {
  const q = form.search.trim();
  return (
    <div className="re-new">
      <div className="re-pick">
        <Search className="re-mag" size={13} aria-hidden />
        <input
          ref={form.searchRef}
          className="re-pick-input"
          aria-label="Найти и добавить продукт"
          role="combobox"
          aria-controls="recipe-editor-search-list"
          aria-expanded={form.searchOpen}
          aria-autocomplete="list"
          placeholder="Добавить продукт — начните печатать название"
          value={form.search}
          onChange={(e) => {
            form.setSearch(e.target.value);
            form.setSearchOpen(true);
          }}
          onFocus={() => form.setSearchOpen(true)}
          onBlur={() => setTimeout(() => form.setSearchOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              form.setSearchOpen(false);
              e.currentTarget.blur();
            }
          }}
        />
      </div>
      {form.searchOpen && (
        <div className="re-sug" id="recipe-editor-search-list" role="listbox" aria-label="Подходящие продукты">
          <div className="re-sug-head">{q ? 'Совпадения' : 'Частые продукты'}</div>
          {form.searchSuggestions.map((p) => (
            <button
              key={p.id}
              type="button"
              role="option"
              aria-selected={false}
              className="re-sug-item"
              onMouseDown={(e) => {
                e.preventDefault();
                form.addProduct(p);
              }}
            >
              <span>{p.name}</span>
              <small>
                {p.kcalPer100g != null ? `${Math.round(p.kcalPer100g)} ккал/100${p.unit === 'L' ? 'мл' : 'г'}` : ''}
              </small>
            </button>
          ))}
          {form.freeQuery && (
            <FreeProductCreate
              query={form.freeQuery}
              isAdmin={form.isAdmin}
              categories={form.productCategories}
              testId="recipe-create-product"
              onCreated={form.addCreatedProduct}
            />
          )}
          <div className="re-sug-foot">
            {!form.searchSuggestions.length && !form.freeQuery
              ? 'Ничего не нашлось — измените запрос'
              : q ? 'Печатайте дальше — список сузится' : 'Начните печатать название'}
          </div>
        </div>
      )}
    </div>
  );
}

export function IngredientRows({ form }: { form: RecipeForm }) {
  return (
    <div className="re-rows">
      {form.rows.map((row) => {
        const product = row.ingredientId ? form.productById.get(String(row.ingredientId)) : undefined;
        const suggestions = form.openRow === row.key ? form.rowSuggestions(row) : [];
        return (
          <div key={row.key} className="re-row">
            <div className="re-pick">
              <Search className="re-mag" size={13} aria-hidden />
              <input
                type="text"
                className="re-pick-input"
                aria-label="Продукт"
                aria-haspopup="listbox"
                value={product ? product.name : row.query}
                onChange={(e) => form.updateRow(row.key, { query: e.target.value, ingredientId: null })}
                onFocus={() => form.setOpenRow(row.key)}
                onBlur={() => setTimeout(() => form.setOpenRow(null), 150)}
                placeholder="Найти продукт…"
              />
              {suggestions.length > 0 && (
                <div className="re-sug re-sug--row" role="listbox" aria-label="Продукты для строки">
                  {suggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="re-sug-item"
                      onMouseDown={(e) => {
                        e.preventDefault();
                        form.updateRow(row.key, { ingredientId: String(p.id), query: p.name });
                        form.setOpenRow(null);
                      }}
                    >
                      <span>{p.name}</span>
                      <small>
                        {p.kcalPer100g != null ? `${Math.round(p.kcalPer100g)} ккал/100${p.unit === 'L' ? 'мл' : 'г'}` : ''}
                      </small>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="re-amt">
              <AmountInput
                size="sm"
                value={row.amount.trim() === '' ? null : Number(row.amount.replace(',', '.'))}
                unit={product?.unit ?? 'PCS'}
                onChange={(v) => form.updateRow(row.key, { amount: String(v) })}
                ariaLabel="Количество"
              />
            </div>
            <button
              type="button"
              className="re-del"
              aria-label="Удалить строку"
              title="Удалить строку"
              onClick={() => form.removeRow(row.key)}
            >
              <Trash2 size={15} aria-hidden />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function StepsField({ form }: { form: RecipeForm }) {
  return (
    <div className="re-sec re-steps">
      <label className="re-label" htmlFor="recipe-instructions">
        Рецепт
        <span className="re-count">{form.stepsCount} {pluralize(form.stepsCount, ['шаг', 'шага', 'шагов'])}</span>
      </label>
      <textarea
        id="recipe-instructions"
        className="re-steps-input"
        aria-label="Рецепт"
        value={form.instructions}
        onChange={(e) => form.setInstructions(e.target.value)}
        placeholder={'1. Подготовить продукты\n2. …\n3. …'}
        maxLength={20000}
        spellCheck={false}
        data-testid="recipe-instructions-input"
      />
      <p className="re-hint">Каждый шаг с новой строки — в режиме «Готовим» они пронумеруются сами.</p>
    </div>
  );
}

export function ErrorsList({ form }: { form: RecipeForm }) {
  if (form.errors.length === 0) return null;
  return (
    <ul className="re-errors" role="alert">
      {form.errors.map((e, i) => <li key={i}>{e}</li>)}
    </ul>
  );
}

export function Summary({ form }: { form: RecipeForm }) {
  return (
    <div className="re-sum">
      <span><b>{form.rows.length}</b> {pluralize(form.rows.length, ['позиция', 'позиции', 'позиций'])}</span>
      <span><b>{form.cookMins}</b> мин</span>
      <span><b>{form.servings}</b> {pluralize(form.servings, ['порция', 'порции', 'порций'])}</span>
    </div>
  );
}

/** Левая колонка веба / верх мобильного: «что это за блюдо». */
export function InfoFields({ form }: { form: RecipeForm }) {
  return (
    <>
      <div className="re-sec">
        <FieldLabel htmlFor="recipe-name" required>Название</FieldLabel>
        <input
          id="recipe-name"
          aria-label="Название"
          className="inp"
          type="text"
          value={form.name}
          onChange={(e) => form.setName(e.target.value)}
          placeholder="Например: Уха из рыбных консервов"
        />
        <p className="re-hint">Так блюдо будет видно в каталоге и в меню похода.</p>
      </div>

      <div className="re-sec">
        <span className="re-label">Тип приёма</span>
        <MealTypeSeg form={form} />
      </div>

      <div className="re-sec">
        <span className="re-label" id="re-cat-label">Категория</span>
        <CategoryDropdown form={form} />
      </div>

      <div className="re-grid">
        <div className="re-sec">
          <FieldLabel htmlFor="recipe-cook">Готовка, мин</FieldLabel>
          <Stepper form={form} field="cookMinutes" id="recipe-cook" label="Готовка, мин" aria="минут" />
        </div>
        <div className="re-sec">
          <FieldLabel htmlFor="recipe-servings">Порций</FieldLabel>
          <Stepper form={form} field="baseServings" id="recipe-servings" label="Порций" aria="порций" />
        </div>
      </div>
      <p className="re-hint">0 минут = блюдо без огня. Порции — база, от неё считается состав.</p>

      <div className="re-sec">
        <FieldLabel htmlFor="recipe-description">Описание</FieldLabel>
        <input
          id="recipe-description"
          className="inp"
          aria-label="Описание"
          type="text"
          value={form.description}
          onChange={(e) => form.setDescription(e.target.value)}
          placeholder="Короткая заметка о блюде"
          maxLength={2000}
          data-testid="recipe-description-input"
        />
      </div>

      <ImageField form={form} />
    </>
  );
}

/** Правая колонка веба / низ мобильного: «из чего и как». */
export function ContentFields({ form }: { form: RecipeForm }) {
  return (
    <>
      <div className="re-sec">
        <div className="re-ing-head">
          <span className="re-label">Состав</span>
          <span className="re-count" aria-label={`${form.rows.length} позиций`}>{form.rows.length}</span>
          <span className="re-sub">на {form.servings} {pluralize(form.servings, ['порцию', 'порции', 'порций'])}</span>
        </div>
        {form.productsLoading && <p className="re-hint">Загрузка продуктов…</p>}
        <IngredientSearch form={form} />
        <p className="re-hint re-kcal">
          {form.onlyGrams
            ? `≈ ${form.preview.gramsPerServing} г/порция — расчёт из продуктов`
            : `≈ ${form.preview.kcalPerServing} ккал/порция · ${form.preview.gramsPerServing} г/порция — расчёт из продуктов`}
        </p>
        <IngredientRows form={form} />
      </div>

      <StepsField form={form} />
      <ErrorsList form={form} />
    </>
  );
}
