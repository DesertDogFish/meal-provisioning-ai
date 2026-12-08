import { useState } from 'react';

import type { Recipe } from '../types';
import { humanizeCategory, dishesWord, categoriesWord } from '../utils/text';

import '../styles/recipes-web.css';

export interface RecipesWebViewProps {
  recipes: Recipe[];
  categories: { id: string | number; name: string }[];
  query: string;
  category: string;
  onQuery: (value: string) => void;
  onCategory: (value: string) => void;
  onReset: () => void;
  onOpen: (id: string) => void;
  onCreate: () => void;
}

/**
 * k1185: презентационная страница «Блюда» по provisions/design-lab/recipes-web.html.
 * Никаких модалок и запросов — только разметка макета и колбэки.
 */
export default function RecipesWebView({
  recipes, categories, query, category, onQuery, onCategory, onReset, onOpen, onCreate,
}: RecipesWebViewProps) {
  const [ddOpen, setDdOpen] = useState(false);
  const activeCategory = categories.find((c) => String(c.id) === category);
  const catLabel = activeCategory ? `Категория: ${humanizeCategory(activeCategory.name).toLowerCase()}` : 'Категория: все';

  return (
    <>
      <div className="page-head" data-testid="recipes-page-head">
        <div>
          <h1>Блюда</h1>
          <div className="head-sub">
            {recipes.length} {dishesWord(recipes.length)} · {categories.length} {categoriesWord(categories.length)}
          </div>
        </div>
        <div className="head-actions">
          <button type="button" className="btn btn-primary" onClick={onCreate}>Новое блюдо</button>
        </div>
      </div>

      <div className="toolbar recipes-toolbar">
        <div className="dd" data-open={ddOpen ? 'true' : 'false'}>
          <button
            type="button"
            className="dd-btn"
            aria-expanded={ddOpen}
            onClick={() => setDdOpen((v) => !v)}
          >
            <span>{catLabel}</span>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
              <path d="M6 9l6 6 6-6" />
            </svg>
          </button>
          <div className="dd-menu" hidden={!ddOpen}>
            <button type="button" className="dd-item" aria-selected={category === ''}
              onClick={() => { onCategory(''); setDdOpen(false); }}>
              <span>Категория: все</span>
              <span className="dd-count">{recipes.length}</span>
            </button>
            {categories.map((cat) => (
              <button key={cat.id} type="button" className="dd-item"
                aria-selected={String(cat.id) === category}
                onClick={() => { onCategory(String(cat.id)); setDdOpen(false); }}>
                <span>{humanizeCategory(cat.name).toLowerCase()}</span>
                <span className="dd-count">
                  {recipes.filter((r) => String(r.category) === String(cat.id) || r.category === cat.name).length}
                </span>
              </button>
            ))}
          </div>
        </div>

        <button type="button" className="btn btn-ghost btn-sm" onClick={onReset}>Сбросить</button>

        <div className="search-wrap">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <circle cx="11" cy="11" r="7" />
            <path d="M20 20l-3.5-3.5" />
          </svg>
          <input
            className="search"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder="Найти блюдо по названию…"
            aria-label="Найти блюдо по названию"
          />
        </div>
      </div>

      <div className="section-label">Каталог блюд</div>

      <div className="panel recipes-panel">
        {recipes.length === 0 ? (
          <div className="empty">Ничего не найдено. Создайте блюдо кнопкой справа сверху.</div>
        ) : (
          recipes.map((recipe) => (
            <button
              key={recipe.id}
              type="button"
              className="rowitem"
              data-open={recipe.name}
              onClick={() => onOpen(String(recipe.id))}
            >
              <div>
                <b>{recipe.name}</b>
                <small>
                  {recipe.category ? `${humanizeCategory(String(recipe.category)).toLowerCase()} · ` : ''}
                  {recipe.cookMinutes ? `${recipe.cookMinutes} мин` : 'без готовки'}
                  {' · '}
                  {recipe.ingredients?.length ?? 0} продуктов
                </small>
              </div>
              <span className="badge">{recipe.cookMinutes ? `${recipe.cookMinutes} мин` : '0'}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                <path d="M9 6l6 6-6 6" />
              </svg>
            </button>
          ))
        )}
      </div>
    </>
  );
}
