import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';

import type { RecipeCategory } from '../../types';
import { categoriesWord, dishesWord } from '../../utils/text';
import { showCategorySegment, type MarketView } from '../../utils/recipesMarketView';

import DishGrid from './DishGrid';
import FavoriteFilterButton from './FavoriteFilterButton';
import type { DishCardModel } from './DishCard';
import { RecipeCategoryArt, categoryArt, categorySlug } from './RecipeCategoryArt';
import RecipeCategorySegment from './RecipeCategorySegment';
import RecipeCategoryTile from './RecipeCategoryTile';

/**
 * k1691 (срез 3, шаг 4): экран категорий витрины («Блюда») по recipes-market.css:
 * hero «Блюда» + подпись «N категорий · M блюд», поиск, плитки категорий.
 * Контролы — только макета: переключатель концепций в продукт не идёт, поэтому его нет.
 *
 * Поиск на витрине ищет блюда и показывает совпадения сеткой прямо здесь — чтобы не
 * заставлять угадывать категорию (общий поиск обоих экранов).
 */
export default function RecipeCategoriesScreen({
  categories, query, onQuery, matches, totalDishes, loading, error, onRetry, onHome,
  isSelected, onToggle, selecting, headSub, view = 'tiles', onCreate, toolbar = false, onCategory, onReset,
  activeSlug = null, favOnly = false, onToggleFav, favoriteCount, onToggleFavorite,
}: {
  categories: RecipeCategory[];
  query: string;
  onQuery: (value: string) => void;
  /** Блюда, найденные поиском по каталогу. */
  matches: DishCardModel[];
  /** Число глобальных блюд для подписи; по умолчанию — сумма счётчиков категорий. */
  totalDishes?: number;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onHome?: () => void;
  /** k1691 (срез 4): выбор блюд — то же состояние, что в категории (корзина общая). */
  isSelected?: (id: string) => boolean;
  onToggle?: (id: string) => void;
  selecting?: boolean;
  /**
   * k1736 (S2): подпись «N категорий · M блюд» рисует шапка страницы (в макете
   * .rm-sub стоит под h1 в .rm-head). Без колбэка (тесты, изолированный рендер)
   * подпись остаётся в экране — тот же узел .rm-sub и тот же data-testid.
   */
  headSub?: (sub: ReactNode | null) => void;
  /**
   * k1736 (S3): режим витрины. «плитки» — каталог категорий (умолчание);
   * «список» — общий каталог блюд («Все блюда · N», макет body[data-rm-concept=list]).
   * «рейка» сюда не доходит: её рисует RecipeCategoryScreen (категории рейкой).
   */
  view?: 'tiles' | 'list';
  /** Пустой каталог: кнопка «Создать блюдо» (макет: «…создайте блюдо кнопкой…»). */
  onCreate?: () => void;
  /**
   * k1736 (S3): веб-тулбар макета recipes-web.html:37-44 — «Категория: все ⌄»,
   * «Сбросить» и поиск с плейсхолдером «Найти блюдо по названию…» в ОДНОЙ строке.
   * Не задан (тесты, мобильный вид) — экран рисует прежний одиночный .rm-search.
   */
  toolbar?: boolean;
  /** Выбор категории из дропдауна: уходит в адрес (?category=slug), slug=null — «все». */
  onCategory?: (slug: string | null) => void;
  /** «Сбросить» макета: чистит и поиск, и категорию. */
  onReset?: () => void;
  /** Текущая категория (слаг из адреса) — подпись «Категория: <имя>» и галочка в списке. */
  activeSlug?: string | null;
  /** k2926: включён фильтр «только любимые» — экран показывает любимые вместо категорий. */
  favOnly?: boolean;
  onToggleFav?: () => void;
  /** k2926: сколько любимых блюд (подпись «Любимые · N» и счётчик на сердце). */
  favoriteCount?: number;
  /** k2926: сердце на карточках блюд. */
  onToggleFavorite?: (id: string) => void;
}) {
  const dishes = totalDishes ?? categories.reduce((sum, c) => sum + (c.dishCount ?? 0), 0);
  const summary = `${categories.length} ${categoriesWord(categories.length)} · ${dishes} ${dishesWord(dishes)}`;
  const searching = query.trim().length > 0;
  const favoritesMode = favOnly;
  const asList = view === 'list';
  const subText = loading ? 'Загрузка категорий…' : summary;
  /**
   * k1736 (S3, часть 2): сегмент-фильтр категорий (`.seg#cats` m-recipes.html).
   * Здесь категория не выбрана: в «плитках» все категории уже плитками — сегмент
   * был бы их дублем; в «списке» (общий каталог блюд) сегмент — единственный
   * фильтр, поэтому он есть. Пока идёт поиск, категории не делим: поиск ищет по
   * всему каталогу, и переключатель категории под строкой «Найдено: N» врал бы.
   */
  const segment = !searching && !favoritesMode
    && showCategorySegment(view, false)
    && !loading && !error && categories.length > 0;

  /** k1736 (S3): открыт ли дропдаун «Категория» веб-тулбара макета. */
  const [ddOpen, setDdOpen] = useState(false);
  const ddRef = useRef<HTMLDivElement>(null);
  /** Закрытие по щелчку мимо — как closeDD() в макете recipes-web.html. */
  useEffect(() => {
    if (!ddOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (ddRef.current && !ddRef.current.contains(e.target as Node)) setDdOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [ddOpen]);

  /**
   * Подпись отдаётся наверх (в шапку страницы) только ПОСЛЕ монтирования: пока
   * колбэка нет, строка живёт в экране. Иначе первый же рендер с headSub уносил
   * её из DOM и тесты страницы (RecipesMarketplaceView.test, useRecipesPage.offline)
   * искали .rm-sub по тестовому id — его не было ни в одном дереве до эффекта.
   * Один узел за раз: строка либо здесь, либо в шапке.
   */
  const [lifted, setLifted] = useState(false);
  useEffect(() => {
    if (!headSub) return;
    setLifted(true);
    headSub(<span className="rm-sub" data-testid="recipe-categories-summary">{subText}</span>);
  }, [headSub, subText]);
  const hasHeadSub = lifted && headSub != null;

  /** k1736 (S3): «Категория: все / <имя>» — как подпись .dd-btn макета (:39). */
  const activeCategory = activeSlug
    ? categories.find((c) => categorySlug(c) === activeSlug) ?? null
    : null;
  const activeLabel = activeCategory ? activeCategory.name.toLowerCase() : 'все';

  return (
    <section className="rm-screen" data-testid="recipe-categories" data-state={loading ? 'loading' : 'ready'}>
      {!hasHeadSub && (
        <p className="rm-sub" data-testid="recipe-categories-summary">
          {subText}
        </p>
      )}

      {/* k1736 (S3): веб-тулбар макета recipes-web.html:37-44 — «Категория: все ⌄»,
          «Сбросить» и поиск в ОДНОЙ строке (.toolbar). Порядок и подписи — как в макете.
          Без `toolbar` (мобильный вид, изолированный рендер тестов) остаётся прежний
          одиночный .rm-search: строку .toolbar макета рисует только веб. */}
      <div className={toolbar ? 'rm-toolbar' : 'rm-search'}>
        {toolbar && (
          <div className="dd" ref={ddRef}>
            <button
              type="button"
              className="dd-btn"
              aria-expanded={ddOpen}
              aria-haspopup="listbox"
              data-testid="recipes-category-dd"
              onClick={() => setDdOpen((v) => !v)}
            >
              <span data-testid="recipes-category-label">Категория: {activeLabel}</span>
              <ChevronDown size={12} aria-hidden />
            </button>
            {ddOpen && (
              <div className="dd-menu" role="listbox" aria-label="Категория">
                <button
                  type="button"
                  className="dd-item"
                  role="option"
                  aria-selected={activeSlug == null}
                  data-testid="recipes-category-all"
                  onClick={() => { setDdOpen(false); onCategory?.(null); }}
                >
                  <span>все</span>
                  <span className="dd-count">{dishes}</span>
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className="dd-item"
                    role="option"
                    aria-selected={activeSlug === categorySlug(c)}
                    data-testid={'recipes-category-' + c.id}
                    onClick={() => { setDdOpen(false); onCategory?.(categorySlug(c)); }}
                  >
                    <span>{c.name.toLowerCase()}</span>
                    <span className="dd-count">{c.dishCount ?? 0}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {toolbar && (
          <button
            type="button"
            className="btn btn-ghost btn-sm rm-reset"
            data-testid="recipes-reset"
            onClick={() => { onQuery(''); onReset?.(); }}
          >
            Сбросить
          </button>
        )}
        <div className={toolbar ? 'search-wrap' : 'rm-search'}>
          <Search size={toolbar ? 16 : 18} aria-hidden />
          <input
            className={toolbar ? 'search' : 'rm-search-input'}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            placeholder={toolbar ? 'Найти блюдо по названию…' : 'Найти блюдо…'}
            /* aria-label стабилен: это a11y-контракт (тесты и скринридер), не
               визуальный паритет — в макете подписи нет вовсе. */
            aria-label="Найти блюдо"
            data-testid="dish-search"
          />
          {searching && (
            <button type="button" className="search-clear" onClick={() => onQuery('')} aria-label="Очистить поиск">
              <X size={16} aria-hidden />
            </button>
          )}
          {onToggleFav && (
            <FavoriteFilterButton active={favoritesMode} count={favoriteCount} onToggle={onToggleFav} />
          )}
        </div>
      </div>

      {segment && (
        <RecipeCategorySegment
          categories={categories}
          activeSlug={null}
          view={view}
          totalDishes={dishes}
        />
      )}

      {searching || asList || favoritesMode ? (
        <>
          <div className="rm-label">
            {searching
              ? 'Найдено: ' + matches.length
              : favoritesMode ? 'Любимые · ' + (favoriteCount ?? matches.length) : 'Все блюда · ' + dishes}
          </div>
          <DishGrid
            dishes={matches}
            loading={loading}
            error={error}
            onRetry={onRetry}
            skeletonCount={4}
            isSelected={isSelected}
            onToggle={onToggle}
            selecting={selecting}
            /* k1736 (S4): пусто от ПОИСКА — подсказка макета + CTA создания.
               Пусто в списке (asList без поиска) — прежняя нейтральная подпись. */
            emptySearch={searching && !favoritesMode}
            emptyFavorites={favoritesMode && !searching}
            onToggleFavorite={onToggleFavorite}
            onResetSearch={favoritesMode ? () => { onQuery(''); onToggleFav?.(); } : undefined}
            onCreate={onCreate}
            /* k1736 (S2): режим «список» — компактные строки в одну колонку. */
            variant={asList ? 'list' : 'grid'}
          />
          {onHome && searching && (
            <button type="button" className="rm-back" onClick={onHome} data-testid="recipe-categories-back">
              ‹ Ко всем категориям
            </button>
          )}
        </>
      ) : (
        <>
          <div className="rm-label">Категории</div>
          {loading ? (
            <div className="rm-tiles" data-testid="recipe-categories-loading" aria-busy="true">
              <span className="rm-sr-only" role="status">Загрузка категорий…</span>
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} className="rm-cat is-skeleton" aria-hidden="true">
                  <span className="rm-cat-art" />
                  <span className="rm-skel-line is-title" />
                  <span className="rm-skel-line" />
                </div>
              ))}
            </div>
          ) : error ? (
            <div className="rm-grid-state" data-testid="recipe-categories-error" data-state="error" role="alert">
              <b>Не удалось загрузить каталог</b>
              <span className="rm-state-text">{error}</span>
              {onRetry && (
                <button type="button" className="rm-primary" onClick={onRetry}>Повторить</button>
              )}
            </div>
          ) : categories.length === 0 ? (
            <div className="rm-grid-state" data-testid="recipe-categories-empty" data-state="empty" role="status">
              <RecipeCategoryArt kind={categoryArt({ id: 'all', name: '' })} className="rm-state-art" />
              <b>Категорий пока нет</b>
              <span className="rm-state-text">Как только появятся категории блюд, они окажутся здесь.</span>
              {onCreate && (
                <button type="button" className="rm-primary" onClick={onCreate}>Создать блюдо</button>
              )}
            </div>
          ) : (
            <div className="rm-tiles">
              {categories.map((category) => (
                <RecipeCategoryTile key={category.id} category={category} />
              ))}
            </div>
          )}
        </>
      )}
    </section>
  );
}