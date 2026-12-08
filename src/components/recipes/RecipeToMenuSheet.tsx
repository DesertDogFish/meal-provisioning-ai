import { useNavigate } from 'react-router-dom';

import type { Recipe, Trip } from '../../types';
import BottomSheet from '../BottomSheet';

export interface RecipeToMenuSheetProps {
  recipe: Recipe;
  trips: Trip[] | null;
  trip: Trip | null;
  onPickTrip: (trip: Trip) => void;
  onClose: () => void;
}

/** k1185: «В меню похода…» — выбор похода и дня (перенесено из RecipesPageView). */
export default function RecipeToMenuSheet({ recipe, trips, trip, onPickTrip, onClose }: RecipeToMenuSheetProps) {
  const navigate = useNavigate();
  return (
    <BottomSheet
      title={trip ? `День похода «${trip.name}»` : 'В меню какого похода?'}
      onClose={onClose}
      testId="recipe-to-menu-sheet"
    >
      {!trip && (
        <div role="list">
          {trips == null && <p className="cap" style={{ color: 'var(--muted)' }}>Загрузка походов…</p>}
          {trips != null && trips.length === 0 && (
            <p className="cap" style={{ color: 'var(--muted)' }}>Походов нет — создайте поход, чтобы добавлять блюда в меню.</p>
          )}
          {(trips ?? []).map(t => (
            <button key={t.id} type="button" role="listitem" className="sheet-option" data-testid={`menu-sheet-trip-${t.id}`}
                    onClick={() => onPickTrip(t)}>
              {t.name}
            </button>
          ))}
        </div>
      )}
      {trip && (
        <div role="list">
          {(trip.days ?? []).map((d, i: number) => (
            <button key={d.id} type="button" role="listitem" className="sheet-option" data-testid={`menu-sheet-day-${d.id}`}
                    onClick={() => {
                      const dayId = String(d.id);
                      onClose();
                      navigate(`/trips/${trip.id}?stage=menu&addMeal=${dayId}&recipe=${recipe.id}`);
                    }}>
              {new Date(d.dayDate).toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'long' })}
              <span className="cap" style={{ color: 'var(--text-2)' }}>день {i + 1}</span>
            </button>
          ))}
          {(trip.days ?? []).length === 0 && (
            <p className="cap" style={{ color: 'var(--muted)' }}>В походе ещё нет дней — даты вне границ похода.</p>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
