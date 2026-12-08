/**
 * Каталог mock-сервера: категории, продукты (admin/products|ingredients), рецепты
 * (admin/recipes|recipes). k757: типы, хелперы и роуты вынесены в отдельные
 * модули; публичный API модуля сохранён реэкспортом.
 */

export { currentPriceOfImpl, findUsedIn, mockError } from './mockCatalogHelpers';
export { handleCategoriesImpl, handleProductsImpl } from './mockProductRoutes';
export { handleRecipesImpl, recipeToResponseImpl } from './mockRecipeRoutes';
export type {
  CatalogPageResponse,
  CatalogProductResponse,
  CatalogRequestBody,
  CatalogRequestData,
  CatalogRouteResult,
  CatalogServer,
  CheckNameResponse,
  CurrentPrice,
  MockError,
  RecipeResponse,
  UsedInResource,
} from './mockCatalogTypes';
