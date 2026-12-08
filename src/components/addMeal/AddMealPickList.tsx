import type { Recipe } from '../../types';

/** k1203: список радио-строк 56px с подсветкой — .picklist из trip-web.html. */
export default function AddMealPickList({ recipes, selectedId, searching, onPick }: {
  recipes: Recipe[];
  selectedId: string;
  searching: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <div className="picklist" role="listbox" aria-label="Блюда каталога">
      {recipes.length === 0 && <div className="pick-empty">{searching ? 'Ищем…' : 'Блюдо не найдено'}</div>}
      {recipes.map((r) => {
        const active = r.id === selectedId;
        const hint = `${(r.category ?? '').toLowerCase()}${r.cookMinutes != null ? ` · ${r.cookMinutes} мин` : ''}`;
        return (
          <button key={r.id} type="button" role="option" aria-selected={active}
            className={`pick-row${active ? ' is-active' : ''}`} data-testid={`add-meal-option-${r.id}`}
            onClick={() => onPick(r.id)}>
            <span className="pick-radio" aria-hidden />
            <span className="pick-info">
              <span className="pick-name">{r.name}</span>
              <span className="pick-hint">{hint}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
