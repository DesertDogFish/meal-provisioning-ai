import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';


import { api, getRecipes } from '../api/client';
import type { MealType } from '../types';
import type { Recipe } from '../types';
import { errorDetail } from '../utils/apiError';
import { createLocalMeal, isNetworkError } from '../offline/tripLocalActions';
import { readLocalRecipes } from '../offline/localCatalog';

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
  const [catalog, setCatalog] = useState<Recipe[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [catOpen, setCatOpen] = useState(false);
  const catRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!catOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (catRef.current && !catRef.current.contains(e.target as Node)) setCatOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCatOpen(false); };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [catOpen]);

  // люди приёма = люди дня; в модалке k1139 не показываются
  void (dayPeople ?? defaultPeople);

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
      onAdded(meal, { openComposition: false });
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


  const dayLabel = `День ${day.dayIndex ?? 1} · ${new Date(day.dayDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' })}`;

  return (
    <Modal onClose={onClose}>
      <div className="modal add-meal-modal" role="dialog" aria-label="Добавить блюдо">
        <div className="modal-head">
          <div>
            <div className="modal-title">Добавить блюдо</div>
            <div className="modal-sub">{dayLabel}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="add-meal-close">×</button>
        </div>

        <div className="modal-body add-meal-body">
          <label className="field-label" htmlFor="add-meal-search">Блюдо</label>
          <input
            id="add-meal-search"
            className="search add-meal-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Найти блюдо в каталоге…"
            aria-label="Найти блюдо"
            autoFocus
          />
          <div className="add-meal-dd" ref={catRef}>
            <button
              type="button"
              className="add-meal-cat"
              aria-haspopup="listbox"
              aria-expanded={catOpen}
              aria-label="Все категории"
              onClick={() => setCatOpen((v) => !v)}
            >
              <span>{[...categoryFilter][0] ?? 'Все категории'}</span>
              <ChevronDown size={14} aria-hidden className={catOpen ? 'is-open' : undefined} />
            </button>
            {catOpen && (
              <div className="add-meal-cat-menu" role="listbox" aria-label="Категории блюд">
                {['', ...categories].map((c) => (
                  <button
                    key={c || 'all'}
                    type="button"
                    role="option"
                    aria-selected={([...categoryFilter][0] ?? '') === c}
                    className={`add-meal-cat-option${([...categoryFilter][0] ?? '') === c ? ' is-active' : ''}`}
                    onClick={() => { setCategoryFilter(c ? new Set([c]) : new Set()); setCatOpen(false); }}
                  >{c || 'Все категории'}</button>
                ))}
              </div>
            )}
          </div>

          <div className="add-meal-list" role="listbox" aria-label="Блюда каталога">
            {pool.length === 0 && <div className="add-meal-empty">{searching ? 'Ищем…' : 'Блюдо не найдено'}</div>}
            {pool.map((r) => {
              const active = r.id === recipeId;
              const hint = `${(r.category ?? '').toLowerCase()}${r.cookMinutes != null ? ` · ${r.cookMinutes} мин` : ''}`;
              return (
                <button
                  key={r.id}
                  type="button"
                  role="option"
                  aria-selected={active}
                  className={`add-meal-row${active ? ' is-active' : ''}`}
                  data-testid={`add-meal-option-${r.id}`}
                  onClick={() => setRecipeId(r.id)}
                >
                  <span className="add-meal-radio" aria-hidden />
                  <span className="add-meal-info">
                    <span className="add-meal-name">{r.name}</span>
                    <span className="add-meal-hint">{hint}</span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="add-meal-type">
            <span className="field-label">В какой приём</span>
            <div className="seg" role="group" aria-label="В какой приём">
              {MEAL_TYPES.map((t) => (
                <button
                  key={t.value}
                  type="button"
                  aria-pressed={mealType === t.value}
                  onClick={() => setMealType(t.value)}
                  className={`seg-btn${mealType === t.value ? ' active' : ''}`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="modal-foot">
          <Button variant="soft" onClick={onClose} aria-label="Отмена">Отмена</Button>
          <Button variant="primary" onClick={submit} disabled={!selected || submitting} aria-label="Добавить">
            {submitting ? 'Добавляем…' : 'Добавить'}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
