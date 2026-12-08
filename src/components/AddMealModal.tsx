import { useEffect, useMemo, useState } from 'react';

import { api, getRecipes } from '../api/client';
import { createLocalMeal, isNetworkError } from '../offline/tripLocalActions';
import { readLocalRecipes } from '../offline/localCatalog';
import type { MealType, Recipe } from '../types';
import { errorDetail } from '../utils/apiError';

import { Button } from './Button';
import Modal from './Modal';
import { useToast } from './ToastProvider';
import AddMealCategorySelect from './addMeal/AddMealCategorySelect';
import AddMealPickList from './addMeal/AddMealPickList';
import '../styles/add-meal-modal.css';

/**
 * k1203: модалка «Добавить блюдо» по #ov-meal (trip-web.html).
 * Разметка — в AddMealPickList/AddMealCategorySelect, здесь данные и коммит.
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

/** Число с плавающей точкой из ввода пользователя («0,18» → 0.18). */
export function parseAmount(value: string): number | null {
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export default function AddMealModal({
  tripId, defaultPeople, day, dayPeople, initialMealType = 'LUNCH', initialRecipeId, onClose, onAdded,
}: Props) {
  const { showError, showInfo } = useToast();
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [recipeId, setRecipeId] = useState(initialRecipeId ?? '');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [results, setResults] = useState<Recipe[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [catalog, setCatalog] = useState<Recipe[]>([]);
  const [submitting, setSubmitting] = useState(false);

  void (dayPeople ?? defaultPeople);

  useEffect(() => {
    let cancelled = false;
    getRecipes().then((r) => {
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
      try { setResults(await getRecipes(q)); } catch {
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

  const pool = useMemo(() => {
    const base = results != null ? [...results, ...catalog.filter((r) => !results.some((sr) => sr.id === r.id))] : catalog;
    if (!category) return base;
    return base.filter((r) => r.category === category);
  }, [results, catalog, category]);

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
    setSubmitting(true);
    try {
      const meal = await api.post<{ id: string }>(`/trips/${tripId}/days/${day.dayId}/meals`, { mealType, recipeId: selected.id });
      onAdded(meal, { openComposition: false });
    } catch (err) {
      if (isNetworkError(err) && selected) {
        const local = await createLocalMeal({ tripId, dayId: day.dayId, mealType, recipe: selected });
        showInfo('Нет сети: приём добавлен локально и уйдёт при синхронизации');
        onAdded(local, { openComposition: false });
        return;
      }
      showError(errorDetail(err) ?? 'Не удалось добавить приём пищи');
    } finally {
      setSubmitting(false);
    }
  };

  const dayLabel = `День ${day.dayIndex ?? 1} · ${new Date(day.dayDate).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'short' })}`;

  return (
    <Modal onClose={onClose}>
      <div className="modal add-meal-modal" role="dialog" aria-modal="true" aria-label="Добавить блюдо">
        <div className="modal-head">
          <div>
            <div className="modal-title">Добавить блюдо</div>
            <div className="modal-sub">{dayLabel}</div>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="btn btn-icon btn-sm btn-ghost">✕</button>
        </div>

        <div className="modal-body">
          <div className="m-sec">
            <div className="m-sec-label">Блюдо</div>
            <div className="search-wrap">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
              </svg>
              <input className="search" id="add-meal-search" value={query}
                onChange={(e) => setQuery(e.target.value)} placeholder="Найти блюдо в каталоге…"
                aria-label="Найти блюдо" autoFocus />
            </div>
            <AddMealCategorySelect categories={categories} value={category} onChange={setCategory} />
          </div>

          <AddMealPickList recipes={pool} selectedId={recipeId} searching={searching} onPick={setRecipeId} />

          <div className="m-sec">
            <div className="m-sec-label">В какой приём</div>
            <div className="seg" role="group" aria-label="В какой приём">
              {MEAL_TYPES.map((t) => (
                <button key={t.value} type="button" aria-pressed={mealType === t.value}
                  onClick={() => setMealType(t.value)}
                  className={`seg-btn${mealType === t.value ? ' active' : ''}`}>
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
