/**
 * k1692/k1734: ключ схлопывания категорий блюд - ОДНО определение на три слоя:
 * здесь, в {@code RecipeCategoryService.normalizeKey} и в схеме БД
 * ({@code UNIQUE (lower(btrim(name)))}).
 *
 * Живёт в utils, а не в api/recipeCategories: ключ нужен и mock-данным
 * (src/data/mockRecipeCategories.ts), и mock-роутам - иначе data/mock -> api
 * замыкает цикл импортов (dep-budget k2841).
 *
 * Граница ключа (как в Java и БД): срезаются только обычные пробелы U+0020 - не табы и
 * не NBSP. {@code String.prototype.trim()} здесь НЕ годится: он срезает шире, чем
 * {@code btrim()} в PostgreSQL, и клиент склеил бы «\u00A0A» с «A».
 * Сравнение регистра - {@code toLowerCase()}: он же сворачивает кириллицу на любой локали.
 */
export function recipeCategoryKey(name: string): string {
  return name.replace(/^ +/, '').replace(/ +$/, '').toLowerCase();
}
