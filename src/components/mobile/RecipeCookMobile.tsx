import { useState } from 'react';
import { ChevronLeft, Check, Minus, Plus } from 'lucide-react';

import type { Recipe } from '../../types';

export interface CookStep { text: string; numbered: boolean }

export interface RecipeCookMobileProps {
  recipe: Recipe;
  steps: CookStep[];
  people: number;
  scale: number;
  fontScale: number;
  onServings: (delta: number) => void;
  onBack: () => void;
  wakeLocked?: boolean;
}

/** k1235: мобильная «Готовка» по m-cook.html. */
export default function RecipeCookMobile({ recipe, steps, people, scale, fontScale, onServings, onBack }: RecipeCookMobileProps) {
  const [done, setDone] = useState<Set<number>>(new Set());
  const total = steps.length;
  const progress = total ? Math.round((done.size / total) * 100) : 0;
  const toggle = (i: number) => setDone(prev => {
    const next = new Set(prev);
    if (next.has(i)) next.delete(i); else next.add(i);
    return next;
  });
  return (
    <div className="m-trip m-cook" data-testid="m-cook">
      <div className="m-topbar">
        <button type="button" className="ico" aria-label="Назад" onClick={onBack}><ChevronLeft size={20} /></button>
        <h1>{recipe.name}</h1>
        <span className="cook-progress-label">{progress}%</span>
      </div>

      <div className="cook-progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: progress + '%' }} />
      </div>

      <div className="cook-meta">
        <span>{recipe.cookMinutes ? recipe.cookMinutes + ' мин' : 'без готовки'}</span>
        <span className="cook-stepper">
          <button type="button" aria-label="Меньше порций" onClick={() => onServings(-1)}><Minus size={14} /></button>
          <b>{people}</b>
          <button type="button" aria-label="Больше порций" onClick={() => onServings(1)}><Plus size={14} /></button>
        </span>
      </div>

      {total > 0 ? (
        <div className="cook-steps" data-testid="cook-steps">
          {steps.map((step, i) => (
            <div className={'cook-step' + (done.has(i) ? ' done' : '')} key={i}>
              <span className="cook-step-num">{i + 1}</span>
              <span className="cook-step-text" style={{ fontSize: (1.02 * fontScale).toFixed(2) + 'rem' }}>{step.text}</span>
              <label className="cook-step-check">
                <input type="checkbox" checked={done.has(i)} onChange={() => toggle(i)} aria-label={'Готово: шаг ' + (i + 1)} />
                <span aria-hidden><Check size={16} /></span>
              </label>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty" style={{ padding: 24 }}>
          Рецепт не заполнен — добавьте текст в каталоге блюд.
          <button type="button" className="btn btn-soft btn-sm" onClick={onBack}>К списку блюд</button>
        </div>
      )}

      {recipe.ingredients?.length ? (
        <div className="cook-ings">
          <div className="cook-ings-title">Состав на {people}</div>
          {recipe.ingredients.map((ri, i) => (
            <div className="cook-ing" key={i}>
              <span>{ri.ingredient?.name ?? '#' + ri.ingredientId}</span>
              <b>{Math.round((ri.amount ?? 0) * scale * 1000) / 1000} {ri.ingredient?.unit ?? ''}</b>
            </div>
          ))}
        </div>
      ) : null}

      <div className="cook-foot">
        <button type="button" className="cook-btn" onClick={onBack}>Назад</button>
        <button type="button" className="cook-btn primary" onClick={() => { const first = steps.findIndex((_, i) => !done.has(i)); if (first >= 0) toggle(first); }}>Далее</button>
      </div>
    </div>
  );
}
