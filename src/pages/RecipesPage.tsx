import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Link2, Plus } from 'lucide-react';

import RecipeToMenuSheet from '../components/recipes/RecipeToMenuSheet';
import RecipeDetailsModal from '../components/recipes/RecipeDetailsModal';
import RecipeEditorModal from '../components/RecipeEditorModal';
import RecipeUrlImportModal from '../components/RecipeUrlImportModal';
import Modal from '../components/Modal';
import PageHero from '../components/PageHero';
import PageLoader from '../components/PageLoader';
import MarketViewSwitch from '../components/recipes/MarketViewSwitch';
import RecipesCategoriesLink from '../components/recipes/RecipesCategoriesLink';
import { Button } from '../components/Button';
import { useIsMobile } from '../components/FilterSheet';
import { RETURN_PARAM, parseMarketView, viewPatch, type MarketView } from '../utils/recipesMarketView';
import { resolveScreenState } from '../components/ScreenState';
import { ScreenStateView } from '../components/ScreenStateViews';
import { useOffline } from '../hooks/useOffline';

import RecipesMarketplaceView from './RecipesMarketplaceView';
import { useRecipesPage } from './useRecipesPage';

/**
 * k1185: тонкий контейнер «Блюд» — хуки + презентация + модалки.
 * k1691 (срез 3): витрина «категории → сетка блюд» — общий вид для веба и мобильного;
 * состояния (загрузка/пусто/ошибка/данные) живут внутри витрины.
 * Мобильная шапка — PageHero, как у «Походов»: веб-разметка .page-head на узком экране
 * не рассчитана и переносилась в три строки.
 */
export default function RecipesPage() {
  const vm = useRecipesPage();
  const isMobile = useIsMobile();
  const { loading, error, loadRecipes } = vm;
  const { online } = useOffline();
  const [marketSub, setMarketSub] = useState<ReactNode | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const view = parseMarketView(searchParams.get('view'));
  const onView = useCallback(
    (next: MarketView) => {
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(viewPatch(next))) {
          if (value === null || value === '') params.delete(key);
          else params.set(key, value);
        }
        return params;
      }, { replace: true });
    },
    [setSearchParams],
  );
  const viewSwitch = <MarketViewSwitch view={view} onChange={onView} />;
  const mobileViewSwitch = <MarketViewSwitch view={view} onChange={onView} variant="mobile" />;

  useEffect(() => {
    const back = searchParams.get(RETURN_PARAM);
    if (!back) return;
    const parsed = new URLSearchParams(back.split('?')[1] ?? '');
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.delete(RETURN_PARAM);
      const nextView = parsed.get('view');
      if (nextView === 'rail' || nextView === 'list') params.set('view', nextView);
      else params.delete('view');
      for (const key of ['category', 'q', 'sort'] as const) {
        const value = parsed.get(key);
        if (value) params.set(key, value);
        else params.delete(key);
      }
      return params;
    }, { replace: true });
  }, [searchParams, setSearchParams]);

  if (loading && vm.recipes.length === 0) {
    return (
      <div className="space-y-6">
        {isMobile
          ? <PageHero title="Блюда" subtitle="Загрузка каталога…" testId="recipes-page-head-skeleton" />
          : (
            <div className="page-head" data-testid="recipes-page-head">
              <div><h1>Блюда</h1><div className="head-sub">Загрузка каталога…</div></div>
            </div>
          )}
        <PageLoader />
      </div>
    );
  }

  const errorMessage = <span style={{ color: 'var(--fire)' }} data-testid="recipes-error">{error}</span>;
  if (resolveScreenState({ error, empty: vm.recipes.length === 0 }) === 'error') {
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
      <ScreenStateView offline={!online} />
      {isMobile ? (
        <PageHero
          title="Блюда"
          subtitle={isMobile ? undefined : marketSub ?? undefined}
          right={(
            <>
              <RecipesCategoriesLink />
              {mobileViewSwitch}
              {vm.isAdmin && (
                <Button
                  variant="soft"
                  iconOnly
                  onClick={() => setImportOpen(true)}
                  aria-label="Импорт по ссылке"
                  title="Импорт по ссылке"
                  icon={<Link2 size={18} aria-hidden />}
                  data-testid="recipe-import-open"
                />
              )}
              <button
                type="button"
                className="rm-new-btn"
                onClick={vm.openCreate}
                aria-label="Новое блюдо"
                title="Новое блюдо"
                data-testid="recipes-new"
              >
                <Plus size={18} aria-hidden />
              </button>
            </>
          )}
          testId="recipes-page-head"
        />
      ) : (
        <div className="page-head" data-testid="recipes-page-head">
          <div><h1>Блюда</h1>{marketSub && <div className="head-sub">{marketSub}</div>}</div>
          <div className="head-actions">
            {viewSwitch}
            {vm.isAdmin && (
              <Button
                variant="soft"
                iconOnly
                onClick={() => setImportOpen(true)}
                aria-label="Импорт по ссылке"
                title="Импорт по ссылке"
                icon={<Link2 size={18} aria-hidden />}
                data-testid="recipe-import-open"
              />
            )}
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
        headerView
        mobile={isMobile}
        onCreate={vm.openCreate}
        onToggleFavorite={vm.toggleFavorite}
      />
      {vm.selected && (
        <RecipeDetailsModal recipe={selected} isAdmin={vm.isAdmin}
          onClose={() => vm.setSelectedRecipe(null)} onEdit={vm.openEdit} onDelete={vm.handleDelete}
          onToggleFavorite={vm.toggleFavorite} />
      )}
      {vm.menuSheet && (
        <RecipeToMenuSheet recipe={menuRecipe} trips={menuTrips} trip={menuTrip}
          onPickTrip={vm.setMenuTrip} onClose={() => { vm.setMenuSheet(null); vm.setMenuTrip(null); }} />
      )}
      {vm.editorOpen && (
        <RecipeEditorModal recipe={editRecipe} categories={vm.categories} isAdmin={vm.isAdmin}
          onClose={() => vm.setEditorOpen(false)} onSaved={() => { vm.loadRecipes(); }} />
      )}
      {importOpen && (
        <Modal onClose={() => setImportOpen(false)}>
          <RecipeUrlImportModal onClose={() => setImportOpen(false)} />
        </Modal>
      )}
      {vm.confirmDialog}
    </div>
  );
}
