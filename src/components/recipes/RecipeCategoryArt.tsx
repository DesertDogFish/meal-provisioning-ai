/**
 * k1691 (срез 3): иллюстрации витрины блюд — дословно из макета
 * provisions/design-lab/recipes-market.js (ART) и палитра плиток из recipes-market.css.
 * Только currentColor + токены --warning/--success/--accent: hex нет, обе темы получают
 * свои значения сами.
 */

/** Набор иллюстраций макета: используется и плитками категорий, и карточками блюд. */
export type RecipeArtKind = 'bowl' | 'soup' | 'main' | 'baking' | 'snacks' | 'drinks' | 'sandwich';

const ART: Record<RecipeArtKind, string> = {
  bowl: '<path d="M12 26h56c0 15-12 25-28 25S12 41 12 26Z" fill="currentColor" opacity=".28"/><path d="M18 27c5-10 13-14 22-14s17 4 22 14" fill="none" stroke="currentColor" stroke-width="3" opacity=".55"/><path d="M10 54h60" stroke="currentColor" stroke-width="3" opacity=".35"/>',
  soup: '<path d="M18 24h44v22a8 8 0 0 1-8 8H26a8 8 0 0 1-8-8V24Z" fill="currentColor" opacity=".28"/><path d="M14 24h52" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="M30 18c0-4 4-5 4-9M40 18c0-4 4-5 4-9M50 18c0-4 4-5 4-9" stroke="currentColor" stroke-width="2" fill="none" opacity=".5"/>',
  main: '<circle cx="40" cy="34" r="22" fill="currentColor" opacity=".25"/><circle cx="40" cy="34" r="14" fill="none" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="M20 12v8M60 12v8" stroke="currentColor" stroke-width="3" opacity=".45"/>',
  baking: '<path d="M18 22h44a8 8 0 0 1 8 8v18a6 6 0 0 1-6 6H16a6 6 0 0 1-6-6V30a8 8 0 0 1 8-8Z" fill="currentColor" opacity=".26"/><path d="m24 30 8 6 8-6 8 6 8-6" fill="none" stroke="currentColor" stroke-width="3" opacity=".5"/>',
  snacks: '<circle cx="26" cy="38" r="12" fill="currentColor" opacity=".27"/><circle cx="48" cy="34" r="11" fill="currentColor" opacity=".35"/><circle cx="60" cy="46" r="8" fill="currentColor" opacity=".25"/>',
  drinks: '<path d="M22 18h36l-5 34a6 6 0 0 1-6 5H33a6 6 0 0 1-6-5L22 18Z" fill="currentColor" opacity=".26"/><path d="M20 18h40" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="M32 12c0-3 4-4 4-7M46 12c0-3 4-4 4-7" stroke="currentColor" stroke-width="2" fill="none" opacity=".45"/>',
  sandwich: '<path d="m14 38 18-20a8 8 0 0 1 12 0l18 20a6 6 0 0 1-8 9H22a6 6 0 0 1-8-9Z" fill="currentColor" opacity=".25"/><path d="M22 43h36" stroke="currentColor" stroke-width="3" opacity=".5"/><path d="m26 33 6-7 6 7 6-7 6 7" stroke="currentColor" stroke-width="2" fill="none" opacity=".45"/>',
};

export type RecipeCatTone = 'warning' | 'success' | 'accent';

/**
 * Палитра плиток макета (recipes-market.css .rm-cat[data-cat=…]): значение — CSS-переменная,
 * которая ставится тоном плитки. Неизвестная категория получает --accent и общую иллюстрацию.
 */
const SLUG_TONES: Record<string, RecipeCatTone> = {
  kashi: 'warning',
  soups: 'success',
  main: 'accent',
  baking: 'warning',
  snacks: 'success',
  drinks: 'success',
  sandwiches: 'warning',
};

const SLUG_ART: Record<string, RecipeArtKind> = {
  kashi: 'bowl',
  soups: 'soup',
  main: 'main',
  baking: 'baking',
  snacks: 'snacks',
  drinks: 'drinks',
  sandwiches: 'sandwich',
};

/**
 * Слаг категории для data-testid recipe-category-{slug}.
 * Макет использует латинские слаги; в данных колонка slug может быть пустой, а имя —
 * кириллицей, поэтому слаги макета узнаём по названию, остальное транслитерируем.
 */
const NAME_SLUGS: Record<string, string> = {
  'каши': 'kashi',
  'супы': 'soups',
  'второе': 'main',
  'выпечка': 'baking',
  'перекусы': 'snacks',
  'напитки': 'drinks',
  'бутерброды': 'sandwiches',
};

const TRANSLIT: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y',
  к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f',
  х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
};

/** Слаг для data-testid: слаги макета → транслит → числовой id как последняя опора. */
export function categorySlug(category: { id: number | string; name: string }): string {
  const byName = NAME_SLUGS[category.name.trim().toLowerCase()];
  if (byName) return byName;
  const translit = category.name
    .trim()
    .toLowerCase()
    .split('')
    .map((ch) => (ch in TRANSLIT ? TRANSLIT[ch] : ch))
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return translit || `cat-${category.id}`;
}

/** Тон иллюстрации категории (--cat макета). */
export function categoryTone(category: { id: number | string; name: string }): RecipeCatTone {
  return SLUG_TONES[categorySlug(category)] ?? 'accent';
}

/** Иллюстрация категории; у неизвестной — общая «миска». */
export function categoryArt(category: { id: number | string; name: string }): RecipeArtKind {
  return SLUG_ART[categorySlug(category)] ?? 'bowl';
}

/**
 * Иллюстрация-фолбэк: картинки нет (imageUrl null) или она не загрузилась —
 * рисуем SVG макета, а не битую картинку.
 */
export function RecipeCategoryArt({ kind, className }: { kind: RecipeArtKind; className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 80 60"
      fill="none"
      aria-hidden="true"
      focusable="false"
      data-art={kind}
      dangerouslySetInnerHTML={{ __html: ART[kind] }}
    />
  );
}

export default RecipeCategoryArt;