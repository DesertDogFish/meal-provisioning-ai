import RecipeToMenuSheet from '../components/recipes/RecipeToMenuSheet';
import RecipeDetailsModal from '../components/recipes/RecipeDetailsModal';
import RecipeEditorModal from '../components/RecipeEditorModal';
import PageHero from '../components/PageHero';
import PageLoader from '../components/PageLoader';
import { Button } from '../components/Button';
import { useIsMobile } from '../components/FilterSheet';

import RecipesMobile from './mobile/RecipesMobile';
import RecipesWebView from './RecipesWebView';
import { useRecipesPage } from './useRecipesPage';

/** k1185: тонкий контейнер «Блюд» — хуки + веб/мобильная презентация + модалки. */
export type RecipesPageVm = ReturnType<typeof useRecipesPage>;

export default function RecipesPage() {
  const vm = useRecipesPage();
  const isMobile = useIsMobile();
  const { loading, error, loadRecipes } = vm;

  if (loading) {
    return (
      <div className="space-y-6">
        {isMobile ? <PageHero title="Блюда" /> : (
          <div className="page-head"><div><h1>Блюда</h1><div className="head-sub">Загрузка каталога…</div></div></div>
        )}
        <PageLoader />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-6">
        {isMobile ? (
          <PageHero title="Блюда" subtitle={<span style={{ color: 'var(--fire)' }}>{error}</span>}
            right={<Button variant="ghost" onClick={loadRecipes}>Повторить</Button>} />
        ) : (
          <div className="page-head">
            <div><h1>Блюда</h1><div className="head-sub" style={{ color: 'var(--fire)' }}>{error}</div></div>
            <div className="head-actions"><Button variant="ghost" onClick={loadRecipes}>Повторить</Button></div>
          </div>
        )}
      </div>
    );
  }

  const webRecipes = vm.filtered as unknown as Parameters<typeof RecipesWebView>[0]['recipes'];
  const selected = vm.selected as unknown as Parameters<typeof RecipeDetailsModal>[0]['recipe'];
  const menuRecipe = vm.menuSheet as unknown as Parameters<typeof RecipeToMenuSheet>[0]['recipe'];
  const menuTrips = vm.menuTrips as unknown as Parameters<typeof RecipeToMenuSheet>[0]['trips'];
  const menuTrip = vm.menuTrip as unknown as Parameters<typeof RecipeToMenuSheet>[0]['trip'];
  const editRecipe = vm.editingRecipe as unknown as Parameters<typeof RecipeEditorModal>[0]['recipe'];

  return (
    <div className="space-y-6">
      {isMobile ? <RecipesMobile vm={vm} /> : <RecipesWebView
        recipes={webRecipes}
        categories={vm.categories}
        query={vm.search}
        category={vm.filterCategory}
        onQuery={vm.setSearch}
        onCategory={vm.setFilterCategory}
        onReset={vm.resetFilters}
        onOpen={(id) => vm.setSelectedRecipe(id)}
        onCreate={vm.openCreate}
      />}
      {vm.selected && (
        <RecipeDetailsModal recipe={selected} isAdmin={vm.isAdmin}
          onClose={() => vm.setSelectedRecipe(null)} onEdit={vm.openEdit} onDelete={vm.handleDelete} />
      )}
      {vm.menuSheet && (
        <RecipeToMenuSheet recipe={menuRecipe} trips={menuTrips} trip={menuTrip}
          onPickTrip={vm.setMenuTrip} onClose={() => { vm.setMenuSheet(null); vm.setMenuTrip(null); }} />
      )}
      {vm.editorOpen && (
        <RecipeEditorModal recipe={editRecipe} categories={vm.categories} isAdmin={vm.isAdmin}
          onClose={() => vm.setEditorOpen(false)} onSaved={() => { vm.loadRecipes(); }} />
      )}
      {vm.confirmDialog}
    </div>
  );
}
