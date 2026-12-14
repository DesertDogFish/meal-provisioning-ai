import { useEffect, useMemo, useRef, useState } from 'react';
import { Heart } from 'lucide-react';

import { searchRecipes } from '../hooks/useRecipesApi';
import { addTripMeal } from '../hooks/useMealsApi';
import { createLocalMeal, isNetworkError } from '../offline/tripLocalActions';
import { readLocalRecipes } from '../offline/localCatalog';
import type { MealType, Recipe } from '../types';
import { errorDetail } from '../utils/apiError';

import BottomSheet from './BottomSheet';
import { useIsMobile } from './FilterSheet';
import Modal from './Modal';
import { useToast } from './ToastProvider';
import '../styles/add-meal-modal.css';
import '../styles/recipe-favorites.css';
import '../styles/trip-day-forms-web.css';
import '../styles/trip-day-forms-mobile.css';

/**
 * k1203: модалка «Добавить блюдо». Разметка — точная копия #ov-meal
 * (provisions/design-lab/trip2.html:345–357): .modal-head/.modal-body/
 * .pick-list/.m-type-row/.modal-foot. Данные и коммит остаются здесь.
 *
 * k2934: геометрия больше не размазана по @media-развилкам чужих файлов.
 * Корень получает data-trip-day-forms="web|mobile", ветку рисует свой файл:
 * tdf-* для веба (trip-web.html #ov-meal), tdfm-* для мобильного (trip2.html).
 */

export interface AddMealDayContext {
  dayId: string;
  dayDate: string;
  dayIndex?: number;
}

interface Props {
  tripId: string;
  defaultPeople: number;
  day: AddMealDayContext;
  dayPeople?: number;
  initialMealType?: MealType;
  initialRecipeId?: string;
  onClose: () => void;
  onAdded: (meal: { id: string }, opts: { openComposition: boolean }) => void;
}

const MEAL_TYPES: Array<{ value: MealType; label: string }> = [
  { value: 'BREAKFAST', label: 'Завтрак' },
  { value: 'LUNCH', label: 'Обед' },
  { value: 'DINNER', label: 'Ужин' },
  { value: 'SNACK', label: 'Перекус' },
];

/** Порция выдачи списка: кнопка «Показать ещё» (k2934, спецификация §3). */
const PAGE = 20;

/**
 * k1676 (подзадача 4): приём по времени суток, когда переход не задал тип.
 * Пороги бытовые: до 11 — завтрак, до 16 — обед, до 22 — ужин, позже — перекус.
 */
export function mealTypeByTime(date: Date = new Date()): MealType {
  const h = date.getHours();
  if (h < 11) return 'BREAKFAST';
  if (h < 16) return 'LUNCH';
  if (h < 22) return 'DINNER';
  return 'SNACK';
}

/** Число с плавающей точкой из ввода пользователя («0,18» → 0.18). */
export function parseAmount(value: string): number | null {
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export default function AddMealModal({
  tripId, defaultPeople, day, dayPeople, initialMealType = mealTypeByTime(), initialRecipeId, onClose, onAdded,
}: Props) {
  const { showError, showInfo } = useToast();
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [recipeId, setRecipeId] = useState(initialRecipeId ?? '');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [catOpen, setCatOpen] = useState(false);
  /** k1676 (подзадача 4): на телефоне категории — шторка-оверлей (#ov-cats), не дропдаун. */
  const [catSheet, setCatSheet] = useState(false);
  const [catQuery, setCatQuery] = useState('');
  const isMobile = useIsMobile();
  /** Ветка стилей: веб (tdf-*) или мобильный шелл (tdfm-*). */
  const p = isMobile ? 'tdfm' : 'tdf';
  const [favOnly, setFavOnly] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const [results, setResults] = useState<Recipe[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [catalog, setCatalog] = useState<Recipe[]>([]);
  const [submitting, setSubmitting] = useState(false);
  /** Ошибка отправки показывается под списком: модалка и выбор остаются на месте. */
  const [submitError, setSubmitError] = useState<string | null>(null);
  const ddRef = useRef<HTMLDivElement>(null);

  const people = dayPeople ?? defaultPeople;

  useEffect(() => {
    let cancelled = false;
    searchRecipes().then((r) => {
      if (cancelled) return;
      setCatalog(r);
      if (initialRecipeId) {
        const found = r.find((x) => String(x.id) === String(initialRecipeId));
        if (found) setMealType(found.mealType);
        else showError('Блюдо не найдено в каталоге — возможно, оно удалено. Выберите другое.');
      }
    }).catch(async () => {
      const local = await readLocalRecipes();
      if (!cancelled && local.length > 0) setCatalog(local);
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) { setResults(null); setSearching(false); return; }
    setSearching(true);
    const t = setTimeout(async () => {
      try { setResults(await searchRecipes(q)); } catch {
        const base = catalog.length > 0 ? catalog : await readLocalRecipes();
        const needle = q.toLowerCase();
        const found = base.filter((r) => r.name.toLowerCase().includes(needle)
          || (r.ingredients ?? []).some((ri) => (ri.ingredient?.name ?? '').toLowerCase().includes(needle)));
        if (catalog.length === 0 && base.length > 0) setCatalog(base);
        setResults(found);
      } finally { setSearching(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [query, catalog]);

  useEffect(() => {
    if (!catOpen) return;
    const onDoc = (e: MouseEvent) => { if (ddRef.current && !ddRef.current.contains(e.target as Node)) setCatOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCatOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onDoc); document.removeEventListener('keydown', onKey); };
  }, [catOpen]);

  const pool = useMemo(() => {
    const base = results != null ? [...results, ...catalog.filter((r) => !results.some((sr) => sr.id === r.id))] : catalog;
    // k2926: «только любимые» наконец фильтрует выдачу (раньше кнопка была заглушкой).
    // Отметка приходит в Recipe из каталога/локального кэша, а не из useState.
    const byFavorite = favOnly ? base.filter((r) => r.favorite === true) : base;
    if (!category) return byFavorite;
    return byFavorite.filter((r) => r.category === category);
  }, [results, catalog, category, favOnly]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const r of catalog) if (r.category && r.category.trim()) set.add(r.category);
    return [...set].sort((a, b) => a.localeCompare(b, 'ru'));
  }, [catalog]);

  const selected = useMemo(
    () => pool.find((r) => r.id === recipeId) ?? catalog.find((r) => r.id === recipeId),
    [pool, catalog, recipeId],
  );

  const submit = async () => {
    if (!selected || submitting) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const meal = await addTripMeal<{ id: string }>(tripId, day.dayId, { mealType, recipeId: selected.id });
      onAdded(meal, { openComposition: false });
    } catch (err) {
      if (isNetworkError(err) && selected) {
        const local = await createLocalMeal({ tripId, dayId: day.dayId, mealType, recipe: selected });
        showInfo('Нет сети: приём добавлен локально и уйдёт при синхронизации');
        onAdded(local, { openComposition: false });
        return;
      }
      // Не тост: ошибка живёт под списком, модалка и выбранное блюдо не теряются.
      setSubmitError(errorDetail(err) ?? 'Не удалось добавить приём пищи');
    } finally {
      setSubmitting(false);
    }
  };

  const mealLabel = MEAL_TYPES.find((t) => t.value === mealType)?.label ?? 'Обед';
  // Как в макете: «День 1 · Обед · на 4 человек».
  const dayLabel = `День ${day.dayIndex ?? 1} · ${mealLabel} · на ${people} человек`;
  const visible = pool.slice(0, shown);
  const counter = pool.length ? (pool.length + (pool.length === catalog.length ? ' блюд' : ` из ${catalog.length}`)) : '';

  return (
    <Modal onClose={onClose}>
      <div
        className={`modal add-meal-modal ${p}-modal ${p}-modal--meal`}
        data-trip-day-forms={isMobile ? 'mobile' : 'web'}
        role="dialog" aria-modal="true" aria-label="Добавить блюдо"
      >
        <div className={`modal-head ${p}-head`}>
          <div>
            <div className={`modal-title ${p}-title`} id="m-title">Добавить блюдо</div>
            <div className={`m-sub modal-sub ${p}-sub`} id="m-sub">{dayLabel}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="btn btn-icon btn-sm btn-ghost">✕</button>
        </div>

        <div className={`modal-body ${p}-body`}>
          <div className="search-wrap">
            <input className={`inp ${p}-search`} id="m-rec" data-testid="add-meal-search" value={query}
              onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }}
              placeholder="Найти блюдо в каталоге…" aria-label="Найти блюдо" autoFocus />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
            </svg>
          </div>

          <div className={`cat-row ${p}-cat-row`}>
            <div className={`cat-left ${p}-cat-left`}>
              <div className="dd" ref={ddRef} data-open={catOpen ? 'true' : 'false'}>
                <button type="button" className={`cat-trigger ${p}-cat-trigger`} id="m-cat-btn" aria-label="Все категории"
                  aria-expanded={catOpen || catSheet}
                  onClick={() => (isMobile ? setCatSheet(true) : setCatOpen((v) => !v))}>
                  <span id="m-cat-name">{category || 'Все категории'}</span>
                  {/* Макет trip2.html #m-cat-cnt есть; на вебе (trip-web.html) его нет — прячет CSS. */}
                  <span className="cat-cnt" id="m-cat-cnt">{category ? '' : String(categories.length)}</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                <div className={`dd-menu ${p}-dd-menu`} hidden={!catOpen} role="listbox" aria-label="Категории блюд">
                  {['', ...categories].map((c) => (
                    <button key={c || 'all'} type="button" role="option" className="dd-item"
                      aria-selected={(category || '') === c}
                      onClick={() => { setCategory(c); setShown(PAGE); setCatOpen(false); }}>
                      {c || 'Все категории'}
                    </button>
                  ))}
                </div>
              </div>
              {/* k2926: звезда → сердце (личное избранное, не оценка). */}
              <button type="button" className={`fav-toggle ${p}-fav${favOnly ? ' is-on' : ''}`} id="m-fav" aria-pressed={favOnly}
                aria-label="Только любимые" onClick={() => setFavOnly((v) => !v)}>
                <Heart size={16} aria-hidden fill={favOnly ? 'currentColor' : 'none'} />
              </button>
            </div>
            <span className="list-counter" id="m-count">{counter}</span>
          </div>

          <div className={`pick-list ${p}-list`} id="m-list" role="listbox" aria-label="Блюда каталога">
            {visible.length === 0 && (
              <div className={`pick-empty ${p}-empty`}>
                <div>{searching ? 'Ищем…' : favOnly ? 'Нет любимых блюд' : 'Ничего не найдено'}</div>
                {!searching && (
                  <div className={`${p}-empty-hint`}>
                    {favOnly ? 'Отметьте блюдо сердцем в каталоге' : 'Измените категорию или запрос'}
                  </div>
                )}
              </div>
            )}
            {visible.map((r) => {
              const active = r.id === recipeId;
              const hint = `${(r.category ?? '').toLowerCase()}${r.cookMinutes != null ? ` · ${r.cookMinutes} мин` : ' · без готовки'}`;
              return (
                <div key={r.id} role="option" tabIndex={0} aria-selected={active}
                  data-testid={`add-meal-option-${r.id}`} className={`pick ${p}-row`}
                  onClick={() => setRecipeId(r.id)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setRecipeId(r.id); } }}>
                  <span className={`pick-mark ${p}-mark`} aria-hidden />
                  <span className={`pick-body ${p}-row-body`}>
                    <span className={`pick-name ${p}-name`}>{r.name}</span>
                    <span className={`pick-meta ${p}-meta`}>{hint}</span>
                    {active && <button type="button" className="pick-info">Состав и рецепт</button>}
                  </span>
                </div>
              );
            })}
          </div>
          {submitError && <div className={`${p}-error`} role="alert">{submitError}</div>}

          <div className={`list-more ${p}-more`} id="m-more" hidden={pool.length <= shown}>
            {pool.length > shown && (
              <button type="button" className={`${p}-more-btn`} id="m-showmore" onClick={() => setShown((n) => n + PAGE)}>
                Показать ещё {pool.length - shown}
              </button>
            )}
          </div>

          <div className={`m-type-row ${p}-type-row`}>
            <span className="m-type-label">Приём</span>
            <div className={`seg seg-sm ${p}-seg`} id="m-type">
              {MEAL_TYPES.map((t) => (
                <button key={t.value} type="button" data-mt={t.label} className={`${p}-seg-btn`}
                  aria-selected={mealType === t.value} aria-pressed={mealType === t.value}
                  onClick={() => setMealType(t.value)}>{t.label}</button>
              ))}
            </div>
          </div>
        </div>

        {isMobile && catSheet && (
          <BottomSheet title="Категории" onClose={() => setCatSheet(false)} testId="add-meal-categories">
            <div className="search-wrap" style={{ marginBottom: 8 }}>
              <input
                className="inp"
                value={catQuery}
                onChange={(e) => setCatQuery(e.target.value)}
                placeholder="Найти категорию…"
                aria-label="Найти категорию"
                autoComplete="off"
              />
            </div>
            <div className="pick-list" role="listbox" aria-label="Категории блюд">
              {['', ...categories.filter((c) => c.toLowerCase().includes(catQuery.trim().toLowerCase()))].map((c) => (
                <button
                  key={c || 'all'}
                  type="button"
                  role="option"
                  aria-selected={(category || '') === c}
                  className="dd-item"
                  onClick={() => { setCategory(c); setShown(PAGE); setCatSheet(false); setCatQuery(''); }}
                >
                  {c || 'Все категории'}
                </button>
              ))}
            </div>
            <div className="modal-foot">
              <button type="button" className="btn btn-soft" onClick={() => setCatSheet(false)}>Готово</button>
            </div>
          </BottomSheet>
        )}

        <div className={`modal-foot ${p}-foot`}>
          <button type="button" className={`btn btn-soft ${p}-cancel`} onClick={onClose} aria-label="Отмена">Отмена</button>
          <button type="button" className={`btn btn-primary ${p}-add`} id="m-add" onClick={() => void submit()}
            disabled={!selected || submitting} aria-label="Добавить">
            {submitting ? 'Добавляем…' : 'Добавить'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
