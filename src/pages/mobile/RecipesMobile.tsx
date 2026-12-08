import { Plus, Search, Utensils } from 'lucide-react';

import type { RecipesPageVm } from '../RecipesPage';
import RecipeListRow from './RecipeListRow';

/** k1233: мобильный каталог «Блюда» по m-recipes.html. */
export default function RecipesMobile({ vm }: { vm: RecipesPageVm }) {
  const { recipes, filtered, categories, search, setSearch, filterCategory, setFilterCategory, openCreate, setSelectedRecipe, loading } = vm;
  return (
    <div className="m-trip m-recipes" data-testid="m-recipes">
      <div className="m-topbar">
        <h1>Блюда</h1>
        <button type="button" className="ico primary" aria-label="Новое блюдо" onClick={openCreate}><Plus size={20} /></button>
      </div>
      <div className="m-searchbar">
        <div className="search-wrap">
          <Search size={16} aria-hidden />
          <input className="search" value={search} onChange={(e) => setSearch(e.target.value)}
                 placeholder="Найти блюдо…" aria-label="Найти блюдо" />
        </div>
      </div>
      <div className="m-cats" role="group" aria-label="Категории блюд">
        <button type="button" className={filterCategory === '' ? 'active' : ''} onClick={() => setFilterCategory('')}>Все</button>
        {categories.map(c => (
          <button key={c.id} type="button" className={filterCategory === String(c.id) ? 'active' : ''}
                  onClick={() => setFilterCategory(String(c.id))}>{c.name.toLowerCase()}</button>
        ))}
      </div>
      <div className="m-recipes-list">
        {loading && <div className="empty">Загрузка каталога…</div>}
        {!loading && filtered.length === 0 && (
          <div className="m-recipes-empty"><Utensils size={40} aria-hidden /><span>Блюда не найдены</span></div>
        )}
        {!loading && filtered.map(r => (
          <RecipeListRow key={r.id} recipe={{ id: r.id, name: r.name, category: r.categoryName ?? r.category, cookMinutes: r.cookMinutes, ingredients: r.ingredients?.length ?? 0 }}
            onOpen={() => setSelectedRecipe(r.id)} />
        ))}
      </div>
      <div className="m-recipes-foot">
        <button type="button" className="new-dish" onClick={openCreate}><Plus size={16} aria-hidden /> Новое блюдо</button>
      </div>
      <span hidden>{recipes.length}</span>
    </div>
  );
}
