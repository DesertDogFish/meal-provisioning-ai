import { useState, type ReactNode } from 'react';

import RecipeToMenuSheet from '../components/recipes/RecipeToMenuSheet';
import RecipeDetailsModal from '../components/recipes/RecipeDetailsModal';
import RecipeEditorModal from '../components/RecipeEditorModal';
import PageHero from '../components/PageHero';
import PageLoader from '../components/PageLoader';
import { Button } from '../components/Button';
import { useIsMobile } from '../components/FilterSheet';

import RecipesMarketplaceView from './RecipesMarketplaceView';
import { useRecipesPage } from './useRecipesPage';

/**
 * k1185: тонкий контейнер «Блюд» — хуки + презентация + модалки.
 * k1691 (срез 3): витрина «категории → сетка блюд» — общий вид для веба и мобильного;
 * состояния (загрузка/пусто/ошибка/данные) живут внутри витрины.
 * Мобильная шапка — PageHero, как у «Походов»: веб-разметка .page-head на узком экране
 * не рассчитана и переносилась в три строки.
 */
export type RecipesPageVm = ReturnType<typeof useRecipesPage>;

export default function RecipesPage() {
  const vm = useRecipesPage();
  const isMobile = useIsMobile();
  const { loading, error, loadRecipes } = vm;
  /**
   * k1736 (S2): подпись витрины («N категорий · M блюд») — часть шапки, как в макете
   * (.rm-sub под h1). Витрина отдаёт её сюда; пока витрина не смонтирована, шапка
   * показывает статусные подписи (загрузка/ошибка) сама.
   */
  const [marketSub, setMarketSub] = useState<ReactNode | null>(null);

  if (loading && vm.recipes.length === 0) {
    return (
      <div className="space-y-6">
        {isMobile
          ? <PageHero title="Блюда" subtitle="Загрузка каталога…" testId="recipes-page-head" />
          : (
            <div className="page-head" data-testid="recipes-page-head">
              <div><h1>Блюда</h1><div className="head-sub">Загрузка каталога…</div></div>
            </div>
          )}
        <PageLoader />
      </div>
    );
  }

  // Ошибка без данных: шапка + повторить; офлайн-кэш (если он нашёлся в хуке) сюда не попадает.
  const errorMessage = <span style={{ color: 'var(--fire)' }} data-testid="recipes-error">{error}</span>;
  if (error && vm.recipes.length === 0) {
    return (
      <div className="space-y-6">
        {isMobile ? (
          <PageHero
            title="Блюда"
            subtitle={errorMessage}
            right={<Button variant="ghost" onClick={loadRecipes}>Повторить</Button>}
            testId="recipes-page-head"
          />
        ) : (
          <div className="page-head" data-testid="recipes-page-head">
            <div><h1>Блюда</h1><div className="head-sub">{errorMessage}</div></div>
            <div className="head-actions"><Button variant="ghost" onClick={loadRecipes}>Повторить</Button></div>
          </div>
        )}
      </div>
    );
  }

  const selected = vm.selected as unknown as Parameters<typeof RecipeDetailsModal>[0]['recipe'];
  const menuRecipe = vm.menuSheet as unknown as Parameters<typeof RecipeToMenuSheet>[0]['recipe'];
  const menuTrips = vm.menuTrips as unknown as Parameters<typeof RecipeToMenuSheet>[0]['trips'];
  const menuTrip = vm.menuTrip as unknown as Parameters<typeof RecipeToMenuSheet>[0]['trip'];
  const editRecipe = vm.editingRecipe as unknown as Parameters<typeof RecipeEditorModal>[0]['recipe'];

  return (
    <div className="space-y-6">
      {isMobile ? (
        <PageHero
          title="Блюда"
          subtitle={marketSub ?? undefined}
          right={<Button variant="primary" onClick={vm.openCreate}>Новое блюдо</Button>}
          testId="recipes-page-head"
        />
      ) : (
        <div className="page-head" data-testid="recipes-page-head">
          <div><h1>Блюда</h1>{marketSub && <div className="head-sub">{marketSub}</div>}</div>
          <div className="head-actions">
            <button type="button" className="btn btn-primary" onClick={vm.openCreate}>Новое блюдо</button>
          </div>
        </div>
      )}
      <RecipesMarketplaceView
        recipes={vm.recipes}
        categories={vm.categories}
        loading={loading}
        error={error}
        onRetry={loadRecipes}
        headSub={setMarketSub}
      />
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
