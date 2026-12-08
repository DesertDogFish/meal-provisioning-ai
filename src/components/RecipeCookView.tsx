import { Link } from 'react-router-dom';

import { pluralize } from '../utils/pluralize';
import type { Recipe } from '../types';

import '../styles/recipe-cook-web.css';

export interface CookStep { text: string; numbered: boolean }

export interface RecipeCookViewProps {
  recipe: Recipe;
  steps: CookStep[];
  people: number;
  scale: number;
  fontScale: number;
  onFont: (scale: number) => void;
  onServings: (delta: number) => void;
  onBack: () => void;
  wakeLocked?: boolean;
}

/** k1187: десктопная «Готовка» по recipes-cook-web.html. */
export default function RecipeCookView({ recipe, steps, people, scale, fontScale, onFont, onServings, onBack, wakeLocked }: RecipeCookViewProps) {
  const ings = recipe.ingredients ?? [];
  const grams = ings.reduce((a, ri) => {
    const unit = ri.ingredient?.unit ?? '';
    return /^(г|гр|g)$/i.test(unit) ? a + (ri.amount ?? 0) * scale : a;
  }, 0);
  const kcal = recipe.caloriesPerServing ? Math.round(recipe.caloriesPerServing) : null;
  const category = (recipe as unknown as { categoryName?: string; category?: string }).categoryName
    ?? (recipe as unknown as { category?: string }).category ?? 'Блюда';
  const fontPx = fontScale >= 1.1 ? 17 : fontScale <= 0.95 ? 13 : 15;

  return (
    <div className="cook-page" data-testid="cook-page" style={{ maxWidth: 820, margin: '0 auto', padding: '22px 20px 60px' }}>
      <div className="cook-toolbar">
        <Link to="/recipes" className="btn btn-ghost btn-sm" style={{ minHeight: 44 }} onClick={(e) => { e.preventDefault(); onBack(); }}>
          ← К каталогу
        </Link>
        <div className="cook-tools">
          <span className="cook-tool-label">Шрифт</span>
          <span className="cook-tool-label" data-testid="cook-font-scale">{Math.round(fontScale * 100)}%</span>
          <div className="seg cook-font" role="group" aria-label="Размер шрифта">
            <button type="button" aria-label="Мельче шрифт" aria-pressed={fontScale <= 0.95} onClick={() => onFont(Math.max(0.85, Math.round((fontScale - 0.15) * 100) / 100))}>А−</button>
            <button type="button" aria-label="Обычный шрифт" aria-pressed={fontScale > 0.95 && fontScale < 1.1} onClick={() => onFont(1)}>А</button>
            <button type="button" aria-label="Крупнее шрифт" aria-pressed={fontScale >= 1.1} onClick={() => onFont(Math.min(1.6, Math.round((fontScale + 0.15) * 100) / 100))}>А+</button>
          </div>
          <div className="seg cook-portions" role="group" aria-label="Порции">
            <button type="button" aria-label="Меньше порций" onClick={() => onServings(-1)}>Меньше порций</button>
            <span className="cook-port" data-testid="cook-servings">{people}</span>
            <button type="button" aria-label="Больше порций" onClick={() => onServings(1)}>Больше порций</button>
          </div>
        </div>
      </div>

      <h1 className="cook-title" data-testid="cook-title">{recipe.name}</h1>
      {recipe.description ? <p className="cook-sub" data-testid="cook-description">{recipe.description}</p> : null}
      <div className="head-sub cook-sub">
        {category.toUpperCase()} · {recipe.cookMinutes ?? 0} мин · на {people} {pluralize(people, ['человека', 'человек', 'человек'])}
      </div>

      {wakeLocked ? <div className="cook-tool-label" data-testid="cook-wakelock-on">Экран не погаснет</div> : null}
      <div className="kpis cook-kpis">
        <div className="kpi"><span>Продуктов</span><b>{ings.length}</b></div>
        <div className="kpi"><span>Ккал на приём</span><b>{kcal ?? '—'}</b></div>
        <div className="kpi"><span>Вес</span><b>{grams ? Math.round(grams) + ' г' : '—'}</b></div>
      </div>

      <div className="panel cook-panel">
        <div className="panel-head">
          <div className="panel-title">Состав</div>
          <div className="panel-sub">порции: <span>{people}</span></div>
        </div>
        <div data-testid="cook-ingredients">
          {ings.length === 0 && <div className="kv"><span>Состав не заполнен</span><b>—</b></div>}
          {ings.map((ri, i) => {
            const name = ri.ingredient?.name ?? '#' + ri.ingredientId;
            const unit = ri.ingredient?.unit ?? '';
            const amount = Math.round((ri.amount ?? 0) * scale * 1000) / 1000;
            return <div className="kv" key={i}><span>{name}</span><b>{amount} {unit}</b></div>;
          })}
        </div>
      </div>

      <div className="panel cook-panel">
        <div className="panel-head"><div className="panel-title">Как готовить</div></div>
        {steps.length === 0 ? (
          <div className="rowitem" data-testid="cook-no-instructions">
            <span className="panel-sub">Рецепт не заполнен — добавьте текст в каталоге блюд.</span>
          </div>
        ) : (
          <div data-testid="cook-steps" style={{ fontSize: fontPx }}>
            {steps.map((step, i) => (
              <div className="rowitem cook-step" key={i}>
                {!step.numbered && <span className="badge cook-step-num" data-testid="cook-step-num">{i + 1}</span>}
                <span style={{ fontSize: 'inherit', lineHeight: 1.5 }} data-testid="cook-step-text">{step.text}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
