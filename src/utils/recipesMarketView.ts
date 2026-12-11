/**
 * k1736 (S3): режимы витрины «Блюда» — плитки / рейка / список.
 *
 * Макет — база (правило владельца): provisions/design-lab/recipes-market-web.html
 * (переключатель .rm-switch в шапке: «плитки / рейка / список») и
 * m-recipes-market.html (иконный .rm-top-switch в мобильной шапке).
 * Разметка макета задаёт СМЫСЛ режима:
 *   tiles — каталог категорий плитками (.rm-tiles), выбор категории открывает её сетку;
 *   rail  — категории рейкой слева (.rm-layout/.rm-rail) + карточки блюд справа;
 *   list  — все блюда плотными карточками, без выбора категории («Все блюда · N»).
 *
 * Состояние живёт в URL (?view=), как категория и поиск: ссылка на режим
 * воспроизводима, «назад» браузера возвращает прежний вид. Второй источник
 * правды (localStorage) для того же факта не заводим.
 */

export type MarketView = 'tiles' | 'rail' | 'list';

export const MARKET_VIEWS: readonly MarketView[] = ['tiles', 'rail', 'list'];

/** Подписи десктопного .rm-switch макета (recipes-market.js: viewSwitchHtml). */
export const MARKET_VIEW_LABELS: Record<MarketView, string> = {
  tiles: 'плитки',
  rail: 'рейка',
  list: 'список',
};

/** Значение ?view= → режим; мусор и отсутствие параметра — «плитки» (вид по умолчанию). */
export function parseMarketView(raw: string | null | undefined): MarketView {
  return raw === 'rail' || raw === 'list' ? raw : 'tiles';
}

/**
 * Рисуется ли отдельный экран категории. В «списке» категория не делит каталог
 * (макет: body[data-rm-concept=list] показывает «Все блюда · N»), поэтому экран общий.
 */
export function isCategoryView(view: MarketView): boolean {
  return view !== 'list';
}

/**
 * Патч параметров при переключении режима (поведение макета recipes-market.js:
 * смена концепции меняет вид и сбрасывает выбранную категорию).
 * «Плитки» — значение по умолчанию: параметра в адресе нет, а не view=tiles.
 */
export function viewPatch(view: MarketView): { view: string | null; category: string | null } {
  return { view: view === 'tiles' ? null : view, category: null };
}

/**
 * k1736 (S3, часть 2): сегмент-фильтр категорий под поиском.
 *
 * Макет — база: m-recipes.html рисует `<div class="seg" id="cats">` под поиском:
 * «Все» + категории строчными, активная — aria-selected="true", клик фильтрует
 * список (renderCats/render). В приложении тот же сегмент живёт на вебе и на
 * телефоне: на телефоне к нему ведёт ссылка-иконка «Категории» из m-recipes-market.
 *
 * Смысл выбора — прежний: категория это не «фильтр поверх каталога», а экран
 * (?category=<slug>), поэтому чипы — ссылки, как плитки и рейка, и адрес
 * воспроизводим. Сегмент меняет только то, каким адресом приходит категория.
 */
export type CategorySegmentItem = { slug: string; label: string; count: number };

/**
 * Значение сегмента — режим отображения категорий при ЛЮБОМ виде, кроме «списка»:
 * переключение режима категорию сбрасывает (viewPatch), но сегмент остаётся и
 * показывает «Все», не выдавая текущий режим за дефолтный.
 */
export function categorySegmentView(view: MarketView): MarketView {
  return view === 'list' ? 'tiles' : view;
}

/** Адрес элемента сегмента: «Все» — тот же режим без категории, чип — с категорией. */
export function categorySegmentHref(view: MarketView, slug?: string | null): string {
  const base = '/recipes?view=' + categorySegmentView(view);
  return slug ? base + '&category=' + encodeURIComponent(slug) : base;
}

/**
 * Виден ли сегмент на экране. Корень в «плитках» и «списке» уже показывает все
 * категории плитками/сеткой — второй такой же навигации над ними не нужно
 * (правило владельца: только контролы макета и без дублей). В рейке категории
 * уже есть рейкой; сегмент нужен там, где категория выбрана, и в «списке».
 */
export function showCategorySegment(view: MarketView, hasCategory: boolean): boolean {
  if (!hasCategory) return view === 'list';
  return true;
}
