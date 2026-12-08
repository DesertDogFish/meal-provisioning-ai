import { useEffect, useMemo, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';

import { api, getRecipes, humanize } from '../api/client';
import { productsWord } from '../utils/text'; // Release-1.0: «4 продукта», не «4 продуктов»
import type { MealType } from '../types';
import type { Recipe } from '../types';
import { errorDetail } from '../utils/apiError';
import { createLocalMeal, isNetworkError } from '../offline/tripLocalActions';
import { readLocalRecipes } from '../offline/localCatalog';

import RecipeSearchSelect from './RecipeSearchSelect';
import { Button } from './Button';
import Modal from './Modal';
import { useToast } from './ToastProvider';

/**
 * FORM-meal-composition-spec §2.1 — Модалка A «Добавить приём пищи» (быстрая).
 * Ровно ОДНА commit-кнопка; состав здесь НЕ редактируется (для этого — Модалка B).
 * Шорткат «добавить и настроить состав» → после успешного POST открывается B.
 */

export interface AddMealDayContext {
  dayId: string;
  dayDate: string;
  /** 1-based номер дня в походе (контекст шапки: «День 3 · сб, 12 октября») */
  dayIndex?: number;
}

interface Props {
  tripId: string;
  defaultPeople: number;
  day: AddMealDayContext;
  /** Fix-7 (п.7): эффективные люди ДНЯ (peopleOverride дня ?? defaultPeople) —
   * приём пищи наследует их; выбор людей на приём убран (контрол задизейблен). */
  dayPeople?: number;
  /** Дефолт сегмента = тип кнопки, из которой открыта модалка */
  initialMealType?: MealType;
  /** navigation-п.1: deep-link «В меню похода…» — блюдо предвыбрано (из ?recipe=).
   * Тип приёма берётся из mealType блюда; если блюда нет в каталоге (удалено) —
   * модалка открывается пустой с тостом-пояснением, поиск остаётся доступен. */
  initialRecipeId?: string;
  onClose: () => void;
  /** Успешный POST: родитель обновляет данные; openComposition — шорткат → Модалка B */
  onAdded: (meal: { id: string }, opts: { openComposition: boolean }) => void;
}

const MEAL_TYPES: Array<{ value: MealType; label: string }> = [
  { value: 'BREAKFAST', label: 'Завтрак' },
  { value: 'LUNCH', label: 'Обед' },
  { value: 'DINNER', label: 'Ужин' },
  { value: 'SNACK', label: 'Перекус' },
];

const PEOPLE_MIN = 1;
const PEOPLE_MAX = 20;

/** Число с плавающей точкой из ввода пользователя («0,18» → 0.18). */
export function parseAmount(value: string): number | null {
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export default function AddMealModal({
  tripId, defaultPeople, day, dayPeople, initialMealType = 'LUNCH',
  initialRecipeId, onClose, onAdded,
}: Props) {
  const { showError, showInfo } = useToast();
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  // navigation-п.1: предвыбор блюда из deep-link (параметр ?recipe=)
  const [recipeId, setRecipeId] = useState(initialRecipeId ?? '');
  const [query, setQuery] = useState('');
  // C1 (#1): вместо слайдера типа приёма — мультивыбор категорий блюд
  // (паттерн фильтров каталога). Тип приёма остаётся, но уезжает под поиск.
  const [categoryFilter, setCategoryFilter] = useState<Set<string>>(new Set());
  const [results, setResults] = useState<Recipe[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [openB, setOpenB] = useState(false);
  const [catalog, setCatalog] = useState<Recipe[]>([]);
  const [submitting, setSubmitting] = useState(false);

  // Fix-7 (п.7): люди приёма = люди дня (override дня ?? defaultPeople похода).
  // Отдельный выбор убран: контрол ниже показывает значение дня и задизейблен.
  const effectivePeople = dayPeople ?? defaultPeople;

  // Каталог блюд для превью/подсказок (один запрос на открытие модалки)
  useEffect(() => {
    let cancelled = false;
    getRecipes().then((r) => {
      if (cancelled) return;
      setCatalog(r);
      // navigation-п.1: deep-link с блюдом — сегмент типа приёма из mealType блюда;
      // блюдо не найдено (удалено из каталога) — модалка пустая + тост-пояснение
      if (initialRecipeId) {
        const found = r.find((x) => String(x.id) === String(initialRecipeId));
        if (found) setMealType(found.mealType);
        else showError('Блюдо не найдено в каталоге — возможно, оно удалено. Выберите другое.');
      }
    }).catch(async () => {
      // B2 k1009: сервер недоступен — каталог из кэша (402+ блюд), иначе поиск пуст.
      const local = await readLocalRecipes();
      if (cancelled) return;
      if (local.length > 0) setCatalog(local);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Серверный поиск с debounce (как в исходной странице), результаты — сверх каталога
  useEffect(() => {
    const q = query.trim();
    if (!q) { setResults(null); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try { setResults(await getRecipes(q)); } catch {
        // B2: офлайн-поиск по кэшу — имя и состав (как онлайн-поиск по ингредиентам).
        const base = catalog.length > 0 ? catalog : await readLocalRecipes();
        const needle = q.toLowerCase();
        const found = base.filter((r) => r.name.toLowerCase().includes(needle)
          || (r.ingredients ?? []).some((ri) => (ri.ingredient?.name ?? '').toLowerCase().includes(needle)));
        if (catalog.length === 0 && base.length > 0) setCatalog(base);
        setResults(found);
      }
      finally { setSearching(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [query, catalog]);

  const pool = useMemo(() => {
    const base = results != null ? [...results, ...catalog.filter(r => !results.some(sr => sr.id === r.id))] : catalog;
    // C1 (#1): выбранные категории — ИЛИ между собой (мультивыбор «ищу в любой
    // из них»), пустой набор = без фильтра. Блюда без категории остаются
    // видны только при пустом фильтре, чтобы их нельзя было потерять насовсем.
    if (categoryFilter.size === 0) return base;
    return base.filter(r => r.category != null && categoryFilter.has(r.category));
  }, [results, catalog, categoryFilter]);

  // C1: доступные категории — из каталога, по алфавиту, без пустых
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of catalog) if (r.category && r.category.trim()) set.add(r.category);
    return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
  }, [catalog]);

  const toggleCategory = (c: string) => {
    setCategoryFilter(prev => {
      const next = new Set(prev);
      if (next.has(c)) next.delete(c); else next.add(c);
      return next;
    });
  };

  const selected = useMemo(
    () => pool.find(r => r.id === recipeId) ?? catalog.find(r => r.id === recipeId),
    [pool, catalog, recipeId],
  );

  // KB-29 (UX-осмотр 31.10, п.13): deep-link «В меню похода…» открывает модалку
  // с предвыбранным блюдом, а каталог блюд догружается АСИНХРОННО. Пока каталога
  // нет, в слоте превью одна строка подсказки; когда блюдо нашлось — карточка
  // h-32. Лист вырастал на ~110px уже после открытия, центрированная модалка
  // «съезжала» на ~30–50px, и координатный клик по «Добавить» приходился мимо
  // кнопки (pointerdown и pointerup на разных элементах → click не синтезируется).
  // Резервируем высоту слота на время догрузки: после — её держит сама карточка.
  const previewReserved = Boolean(selected) || (Boolean(initialRecipeId) && catalog.length === 0);

  const submit = async () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    try {
      // Fix-7 (п.7): peopleOverride приёма больше не отправляется — приём
      // наследует людей дня (изменить число людей можно в настройках дня)
      const meal = await api.post<{ id: string }>(`/trips/${tripId}/days/${day.dayId}/meals`, {
        mealType,
        recipeId: selected.id,
      });
      onAdded(meal, { openComposition: openB });
    } catch (err) {
      // k941: без сети — сразу локально (временный id) и в очередь синка.
      if (isNetworkError(err) && selected) {
        const local = await createLocalMeal({ tripId, dayId: day.dayId, mealType, recipe: selected });
        showInfo('Нет сети: приём добавлен локально и уйдёт при синхронизации');
        onAdded(local, { openComposition: false });
        return;
      }
      // §2.1: 409/400 показываются пользователю (ProblemDetail-семантика через тост)
      showError(errorDetail(err) ?? 'Не удалось добавить приём пищи');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal onClose={onClose}>
      <div
        className="modal-sheet rounded-2xl shadow-xl w-full max-w-lg p-6 my-8"
        style={{ background: 'var(--surface)', border: '1px solid var(--border)' }}
        role="dialog"
        aria-label="Добавить приём пищи"
      >
        {/* Шапка + контекст дня (§2.1, проблема №6 макета); U21: крестик закрытия */}
        <div className="modal-head flex items-start justify-between gap-3">
          {/* Решение владельца 04.12.2026: название похода и полная дата в заголовке —
              шум, человек уже в походе и уже выбрал день. Остаётся номер дня. */}
          <h2 className="text-xl font-bold" style={{ color: 'var(--text)' }}>
            {day.dayIndex != null ? `Добавить приём пищи · День ${day.dayIndex}` : 'Добавить приём пищи'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-2 rounded-lg transition-colors shrink-0"
            style={{ color: 'var(--muted)' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* C1 (#1): порядок как просил владелец — СНАЧАЛА поиск блюда,
            затем мультивыбор категорий (вместо слайдера «Тип приёма»),
            и только ВНИЗУ под всем — тип приёма. */}
        {/* Блюдо: комбобокс с поиском */}
        <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>Блюдо</label>
        <RecipeSearchSelect
              inlineList
          value={recipeId}
          onChange={(v) => setRecipeId(v)}
          options={pool.map((r) => {
            const n = r.ingredients?.length ?? 0;
            return {
              value: r.id,
              label: r.name,
              hint: `${MEAL_TYPES.find(t => t.value === r.mealType)?.label ?? ''}${r.cookMinutes ? ` • готовка ${r.cookMinutes} мин` : ''}${n > 0 ? ` • ${n} ${productsWord(n)}` : ''}${(r.ingredients ?? []).some((ri) => ri.ingredient?.name) ? ` • ${(r.ingredients ?? []).map((ri) => ri.ingredient?.name).filter(Boolean).slice(0, 3).join(', ')}` : ''}`,
            };
          })}
          searchPlaceholder="Блюдо или продукт…"
          placeholder="Начните вводить название блюда…"
          emptyText={searching ? 'Ищем…' : 'Блюдо не найдено'}
          ariaLabel="Поиск блюда"
          autoFocus
          onQueryChange={setQuery}
        />

        {/* C1 (#1): категория поиска — мультивыбор pill-кнопками (как фильтры
            каталога). Пустой набор = не фильтруем. Блюда без категории при
            активном фильтре скрыты (иначе фильтр «врёт» пользователю). */}
        {categories.length > 0 && (
          <div className="mt-3" data-testid="add-meal-categories">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-sm font-medium" style={{ color: 'var(--muted)' }}>Категория</span>
              {categoryFilter.size > 0 && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter(new Set())}
                  className="text-xs px-2 py-1 rounded-md shrink-0"
                  style={{ color: 'var(--text-2)', background: 'var(--elev)' }}
                  data-testid="add-meal-categories-reset"
                >
                  Сбросить
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((c) => {
                const active = categoryFilter.has(c);
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleCategory(c)}
                    className={`px-2.5 py-1 rounded-full text-xs font-medium transition-colors ${active ? 'active' : ''}`}
                    data-testid={`add-meal-category-${c}`}
                    style={{
                      background: active ? 'var(--wave-400)' : 'var(--elev)',
                      color: active ? 'var(--on-fire)' : 'var(--text-2)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Превью-карточка выбранного блюда (проблема №7 макета).
            Fix-8 (п.4): место под превью зарезервировано ВСЕГДА (фиксированная
            высота, длинный состав скроллится внутри) — выбор блюда не меняет
            размер модалки: экран не «едет» ни при клике по поиску, ни при выборе. */}
        <div
          className={`mt-3 rounded-lg overflow-y-auto${previewReserved ? ' meal-preview-slot--reserved' : ''}`}
          style={{ background: 'var(--elev)', border: '1px solid var(--border)' }}
          data-testid="meal-preview-slot"
        >
          {selected ? (
          <div
            className="p-3 h-32 overflow-y-auto"
            data-testid="meal-preview"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-sm" style={{ color: 'var(--text)' }}>{selected.name}</span>
              <span className="text-xs uppercase tracking-wide" style={{ color: 'var(--muted)' }}>
                {selected.category ? `${selected.category} · ` : ''}
                {selected.cookMinutes != null ? `готовка ${selected.cookMinutes} мин` : ''}
              </span>
            </div>
            <p className="text-xs mt-1" style={{ color: 'var(--muted)' }}>
              {selected.caloriesPerServing != null
                ? <>
                    {Math.round(selected.caloriesPerServing)} ккал/порция
                    {' · '}на {effectivePeople} чел: {Math.round(selected.caloriesPerServing * effectivePeople)} ккал
                  </>
                : 'ккал не указаны'}
            </p>
            {(selected.ingredients ?? []).length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {selected.ingredients.slice(0, 4).map((ri, i) => (
                  <span key={i} className="text-xs px-2 py-0.5 rounded" style={{ background: 'var(--surface)', color: 'var(--muted)', border: '1px solid var(--border)' }}>
                    {ri.ingredient?.name ?? 'продукт'}
                    {ri.ingredient ? ` · ${humanize(ri.amount, ri.ingredient.unit)}` : ''}
                  </span>
                ))}
                {selected.ingredients.length > 4 && (
                  <span className="text-xs" style={{ color: 'var(--muted)' }}>
                    {/* Release-1.0: плюрализация — «+3 продукта», а не голое «+3» */}
                    +{selected.ingredients.length - 4} {productsWord(selected.ingredients.length - 4)}
                  </span>
                )}
              </div>
            )}
          </div>
          ) : (
            /* Plan plans/2026-10-30-mobile-workflow-ux.md (подзадача 8): до выбора
               блюда — компактная подсказка в ОДНУ строку (превью-заглушка на пол-
               модалки съедала первый экран на телефоне); фиксированная высота
               слота остаётся у превью выбранного блюда (Fix-8 п.4: экран не «едет»). */
            <p className="preview-hint" data-testid="meal-preview-hint">
              Калорийность и состав появятся после выбора блюда.
            </p>
          )}
        </div>

        {/* Fix-7 (п.7): выбор людей для приёма УБРАН — контрол оставлен для
            наглядности, но задизейблен и показывает значение ДНЯ (люди дня
            меняются в настройках дня). Подпись — просто «Количество человек». */}
        <div className="mt-4 flex items-center justify-between gap-3">
          <label className="text-sm font-medium" style={{ color: 'var(--muted)' }}>
            Количество человек
          </label>
          <div className="flex items-center gap-2" data-testid="people-stepper" title="Приём пищи наследует количество людей дня — изменить можно в настройках дня">
            <Button
              variant="ghost" size="sm"
              aria-label="Меньше людей"
              disabled
            >
              <Minus size={14} />
            </Button>
            <input
              type="number"
              min={PEOPLE_MIN}
              max={PEOPLE_MAX}
              aria-label="Количество человек"
              value={effectivePeople}
              disabled
              readOnly
              className="w-16 px-2 py-1.5 rounded-lg text-center outline-none"
              style={{ background: 'var(--elev)', border: '1px solid var(--border)', color: 'var(--muted)', opacity: 0.7 }}
            />
            <Button
              variant="ghost" size="sm"
              aria-label="Больше людей"
              disabled
            >
              <Plus size={14} />
            </Button>
          </div>
        </div>

        {/* C1 (#1): «тип приёма» переехал сюда — вниз под поиск и категории.
            Слайдер сохранён как сегментный контрол (он задаёт mealType при
            сохранении), но больше не занимает первый экран. */}
        <div className="mt-4">
          <label className="block text-sm font-medium mb-1" style={{ color: 'var(--muted)' }}>Тип приёма</label>
          <div className="seg" role="group" aria-label="Тип приёма">
            {MEAL_TYPES.map((t) => {
              const active = mealType === t.value;
              return (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMealType(t.value)}
                  className={`seg-btn flex-1 ${active ? 'active' : ''}`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Одна commit-кнопка + шорткат → Модалка B.
            UX-осмотр 31.10 (п.7): шорткат стоял отдельным рядом ПОД футером и на
            мобильном зарезался правым краем модалки. Теперь он — часть футера
            (слева), ряд переносится (flex-wrap), край модалки ничего не режет. */}
        <div className="modal-foot flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mt-6">
          <label className="flex items-center gap-1 text-sm cursor-pointer" style={{ color: 'var(--muted)' }}>
            <span className="check-hit">
              <input
                type="checkbox"
                checked={openB}
                onChange={(e) => setOpenB(e.target.checked)}
                aria-label="Добавить и настроить состав"
                style={{ accentColor: 'var(--w2)' }}
              />
            </span>
            Добавить и настроить состав
          </label>
          <span className="flex items-center gap-3">
            <Button variant="ghost" onClick={onClose} aria-label="Отмена">Отмена</Button>
            <Button variant="primary" onClick={submit} disabled={!selected || submitting} aria-label="Добавить">
              {submitting ? 'Добавляем…' : 'Добавить'}
            </Button>
          </span>
        </div>
      </div>
    </Modal>
  );
}
