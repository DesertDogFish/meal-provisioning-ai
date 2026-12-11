import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import type { MealType } from '../../types';
import type { Trip } from '../../types/tripDetail';
import { daysCountLabel, mealTypeLabels, mealsCountLabel } from '../../utils/text';
import BottomSheet from '../BottomSheet';

import { MEALS_BATCH_LIMIT } from './sendRecipesToMeal';

export interface TargetChoice {
  trip: Trip;
  dayId: string;
  dayDate: string;
  dayIndex: number;
  mealType: MealType;
}

const MEAL_TYPES: MealType[] = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'];
const STEP_TITLES = ['Выберите поход', 'Выберите день', 'Выберите приём'];

const dayHuman = (date: string): string => {
  const parsed = new Date(date);
  return Number.isNaN(parsed.getTime())
    ? date
    : parsed.toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' });
};

/**
 * k1691 (срез 4, шаг 7): лист «Куда положить?» — поход → день → приём.
 *
 * Основа — RecipeToMenuSheet (k1185: у него есть только поход → день и переход
 * в меню похода), но здесь три шага и никакого перехода: блюда копятся в
 * корзине витрины и уходят пачкой в выбранный день. Оформление —
 * .rm-sheet/.rm-steps/.rm-opt макета (recipes-market.js, sheet === 'target').
 * Фокус внутрь, Esc и возврат фокуса на кнопку корзины даёт BottomSheet.
 *
 * Пустые состояния: походов нет → «Сначала создайте поход» со ссылкой на
 * /trips; в походе нет дней → подсказка, дальше не пускаем. Приёмы — четыре
 * типа, доступны всегда (данных для них не нужно).
 */
export default function RecipeTargetSheet({
  trips, loading, offline, count, submitting, error, onSubmit, onClose, onRetry,
}: {
  /** null — список ещё не пришёл; [] — походов действительно нет. */
  trips: Trip[] | null;
  loading?: boolean;
  /**
   * k1691 (срез 5, шаг 9): список походов не получен и локальной копии нет.
   * Это не «походов нет» — человеку честно говорим про сеть, а не про пустой список.
   */
  offline?: boolean;
  /** Сколько блюд в корзине (для подписи кнопки и лимита). */
  count: number;
  submitting?: boolean;
  /** Ошибка сервера: пачка атомарна, поэтому причину показываем, а лист не закрываем. */
  error?: string | null;
  onSubmit: (choice: TargetChoice) => void;
  onClose: () => void;
  /** ↑ props: повторить загрузку походов из офлайн-состояния листа. */
  onRetry?: () => void;
}) {
  const [tripId, setTripId] = useState<string | null>(null);
  const [dayId, setDayId] = useState<string | null>(null);
  const [mealType, setMealType] = useState<MealType | null>(null);
  const contentRef = useRef<HTMLDivElement>(null);

  const tripsList = useMemo(() => trips ?? [], [trips]);
  const trip = useMemo(() => tripsList.find((t) => String(t.id) === tripId) ?? null, [tripsList, tripId]);
  const days = trip?.days ?? [];
  const dayIdx = days.findIndex((d) => String(d.id) === dayId);
  const day = dayIdx >= 0 ? days[dayIdx] : null;
  // Шаг выводится из пройденных выборов: поход → список дней, день → список приёмов.
  const step = day ? 2 : trip ? 1 : 0;

  const tooMany = count > MEALS_BATCH_LIMIT;
  const canSubmit = Boolean(trip && day && mealType) && count > 0 && !tooMany && !submitting;

  const pickTrip = (next: Trip) => {
    setTripId(String(next.id));
    setDayId(null);
    setMealType(null);
  };

  // Фокус — на первую кнопку нового шага: клавиатура не ищет, где она оказалась.
  // Зависимости ТОЛЬКО шаг и поход: перенос фокуса на шаге дней фокусировал бы
  // выбранный день, и браузерный клик по той же кнопке открылся бы повторно.
  useEffect(() => {
    const root = contentRef.current;
    const first = root?.querySelector<HTMLElement>('.rm-opt') ?? root?.querySelector<HTMLElement>('.rm-primary');
    first?.focus?.({ preventScroll: true });
  }, [step, tripId]);

  const onPickDay = (id: string) => {
    setDayId(String(id));
    setMealType(null);
  };

  const submit = () => {
    if (!canSubmit || !trip || !day || !mealType) return;
    onSubmit({ trip, dayId: String(day.id), dayDate: day.dayDate, dayIndex: dayIdx + 1, mealType });
  };

  return (
    <div ref={contentRef} data-testid="recipe-target-sheet" data-step={step}>
      <BottomSheet title="Куда положить?" onClose={onClose} testId="recipe-target-sheet-dialog">
        <p className="rm-sheet-sub" data-testid="recipe-target-step">
          Шаг {step + 1} из 3 · {STEP_TITLES[step]}{trip ? ` · «${trip.name}»` : ''}
        </p>
        <div className="rm-steps" aria-hidden>
          {[0, 1, 2].map((i) => (
            <span key={i} className={`rm-step${i <= step ? ' is-on' : ''}`} />
          ))}
        </div>

        <div className="rm-options">
          {step === 0 && (
            <>
              {trips == null && !loading && offline && (
                <div className="rm-empty" data-testid="recipe-target-offline" role="alert">
                  <b>Нет сети</b>
                  <p>
                    Список походов не загрузился, а локальной копии ещё нет. Выбранные блюда
                    останутся в корзине — попробуйте, когда сеть вернётся.
                  </p>
                  <button
                    type="button"
                    className="rm-ghost"
                    onClick={onRetry}
                    data-testid="recipe-target-retry"
                  >
                    Повторить
                  </button>
                </div>
              )}
              {trips == null && tripsList.length === 0 && !offline && (
                <p className="rm-empty" role="status">Загрузка походов…</p>
              )}
              {trips != null && !loading && tripsList.length === 0 && !offline && (
                <div className="rm-empty" data-testid="recipe-target-empty-trips" role="status">
                  <b>Сначала создайте поход</b>
                  <p>Блюда кладутся в меню похода — без похода положить их некуда.</p>
                  <Link to="/trips" className="rm-primary" data-testid="recipe-target-create-trip">
                    Создать поход
                  </Link>
                </div>
              )}
              {tripsList.map((t) => {
                const dayCount = t.days?.length ?? 0;
                const mealCount = (t.days ?? []).reduce((sum, d) => sum + (d.meals?.length ?? 0), 0);
                return (
                  <button
                    key={t.id}
                    type="button"
                    className="rm-opt"
                    aria-pressed={String(t.id) === tripId}
                    onClick={() => pickTrip(t)}
                    data-testid={`recipe-target-trip-${t.id}`}
                  >
                    <span>
                      {t.name}
                      <small data-testid={`recipe-target-trip-meta-${t.id}`}>
                        {daysCountLabel(dayCount)} · {mealsCountLabel(mealCount, { short: true })}
                      </small>
                    </span>
                    <span aria-hidden>›</span>
                  </button>
                );
              })}
            </>
          )}

          {step === 1 && trip && (
            <>
              {days.length === 0 && (
                <p className="rm-empty" data-testid="recipe-target-empty-days" role="status">
                  В походе ещё нет дней — даты вне границ похода.
                </p>
              )}
              {days.map((d, i) => (
                <button
                  key={d.id}
                  type="button"
                  className="rm-opt"
                  aria-pressed={String(d.id) === dayId}
                  onClick={() => onPickDay(String(d.id))}
                  data-testid={`recipe-target-day-${d.id}`}
                >
                  <span>
                    {dayHuman(d.dayDate)}
                    <small>
                      день {i + 1} · {mealsCountLabel(d.meals?.length ?? 0, { short: true })}
                    </small>
                  </span>
                  <span aria-hidden>›</span>
                </button>
              ))}
            </>
          )}

          {step === 2 && (
            <>
              {MEAL_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  className="rm-opt"
                  aria-pressed={type === mealType}
                  onClick={() => setMealType(type)}
                  data-testid={`recipe-target-meal-${type}`}
                >
                  <span>{mealTypeLabels[type]}</span>
                  <span aria-hidden>›</span>
                </button>
              ))}
            </>
          )}
        </div>

        {error && (
          <p className="rm-sheet-error" role="alert" data-testid="recipe-target-error">{error}</p>
        )}
        {tooMany && (
          <p className="rm-sheet-error" role="alert" data-testid="recipe-target-limit">
            В один приём кладётся не больше {MEALS_BATCH_LIMIT} блюд — уберите {count - MEALS_BATCH_LIMIT}.
          </p>
        )}

        <div className="rm-sheet-foot">
          {step === 0 ? (
            <button type="button" className="rm-ghost" onClick={onClose} data-testid="recipe-target-cancel">
              Отмена
            </button>
          ) : (
            <button
              type="button"
              className="rm-ghost"
              onClick={() => { setDayId(null); setMealType(null); }}
              data-testid="recipe-target-back"
            >
              Назад
            </button>
          )}
          {count > 0 && (
            <button
              type="button"
              className="rm-primary"
              onClick={submit}
              disabled={!canSubmit || Boolean(submitting)}
              aria-disabled={!canSubmit}
              data-testid="recipe-target-confirm"
            >
              {submitting ? 'Добавляем…' : `Добавить ${count}`}
            </button>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
