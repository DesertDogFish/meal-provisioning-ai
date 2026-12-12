/**
 * k1672 (домашний режим): список закупки по меню недели.
 *
 * Меню даёт только id блюд (planWeeklyMenu), а закупка - это ингредиенты. Здесь
 * агрегация: одинаковые «название + единица» складываются, разные единицы одного
 * продукта остаются отдельными строками (кг и шт не конвертируются без плотности).
 */
export interface ShoppingIngredient {
  name: string;
  amount: number;
  unit: string;
}

export interface ShoppingRecipe {
  id: string;
  ingredients: ShoppingIngredient[];
}

export interface ShoppingLine {
  name: string;
  unit: string;
  amount: number;
}

/** Округление до 3 знаков: убирает 0.30000000000000004, но не теряет граммы. */
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

/**
 * Суммирует ингредиенты блюд из меню. recipeIds - слоты меню (null = пустой слот),
 * recipes - каталог с составом. Порядок строк - первое появление в меню.
 */
export function aggregateShopping(
  recipeIds: (string | null)[],
  recipes: ShoppingRecipe[],
): ShoppingLine[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  const lines = new Map<string, ShoppingLine>();
  for (const id of recipeIds) {
    if (!id) continue;
    const recipe = byId.get(id);
    if (!recipe) continue;
    for (const ing of recipe.ingredients) {
      const name = normName(ing.name);
      const unit = ing.unit.trim();
      if (!name || !unit || !Number.isFinite(ing.amount)) continue;
      const key = name + '|' + unit;
      const line = lines.get(key);
      if (line) line.amount = round3(line.amount + ing.amount);
      else lines.set(key, { name: ing.name.trim(), unit, amount: round3(ing.amount) });
    }
  }
  return [...lines.values()];
}
