import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus } from 'lucide-react';

import RecipeToMenuSheet from '../components/recipes/RecipeToMenuSheet';
import RecipeDetailsModal from '../components/recipes/RecipeDetailsModal';
import RecipeEditorModal from '../components/RecipeEditorModal';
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
  // k2116: офлайн-баннер над страницей (как на экранах похода).
  const { online } = useOffline();
  /**
   * k1736 (S2): подпись витрины («N категорий · M блюд») — часть шапки, как в макете
   * (.rm-sub под h1). Витрина отдаёт её сюда; пока витрина не смонтирована, шапка
   * показывает статусные подписи (загрузка/ошибка) сама.
   */
  const [marketSub, setMarketSub] = useState<ReactNode | null>(null);
  /**
   * k1736 (S3): переключатель вида «плитки / рейка / список».
   *
   * Шапка — единственный владелец этого контрола (макет: .rm-switch живёт в
   * .rm-head-side рядом с «Новое блюдо»; на телефоне .rm-top-switch стоит в
   * .topbar до «＋»). Поэтому режим читается из URL здесь же, через
   * useSearchParams: клик по кнопке меняет адрес, и шапка перерисовывается
   * синхронно. Срез витрины никуда узел не передаёт (родитель не перерисовывался
   * от его setState, и кнопка в шапке держала старую aria-pressed) — публикуемый
   * здесь режим в URL и есть общий контракт: витрина читает тот же ?view=.
   */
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

  /**
   * k1736 (S3): возврат в витрину из детали блюда.
   *
   * ?view= занят id блюда (k1691/k1693: useRecipesPage резолвит его и вычищает),
   * поэтому режим и категория витрины едут в ?return=<адрес витрины>. Здесь адрес
   * разбирается и раскладывается обратно в параметры витрины: «назад» из детали
   * возвращает тот же режим и категорию, а не умолчание «плитки».
   * Параметр режем один раз (replace), чтобы адрес не тащил его дальше.
   */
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

  // Ошибка без данных: шапка + повторить; офлайн-кэш (если он нашёлся в хуке) сюда не попадает.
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
          /* k1736 (S3, часть 2): ссылка-иконка сетки 2×2 «Категории» — как в
             m-recipes.html (m-recipes-market такой ссылки не имеет). В приложении
             шапка одна на оба макета, поэтому ссылка стоит в слоте действий
             правым блоком перед переключателем вида; слева — меню и заголовок
             (правило владельца: контролы макета, первопричины не двигаем). */
          right={(
            <>
              <RecipesCategoriesLink />
              {mobileViewSwitch}
              {/* k1736 S1: в макете (m-recipes.html:19) «Новое блюдо» — ИКОНКА
                  .icon-btn.primary 36×36 с плюсом, а не текстовая кнопка: текстовая
                  съедала 127px слота действий и оставляла заголовку 21px из 390
                  (h1 обрезался ellipsis). Зона нажатия добирается ::after
                  (inset -4 → 44×44), как в mobile-app.css:87 у макета. */}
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
      {vm.confirmDialog}
    </div>
  );
}
