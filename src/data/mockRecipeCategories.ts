import type { RecipeCategory } from '../types';

/** k837: справочник категорий блюд (паритет backend GET /recipe-categories). */
export const mockRecipeCategories: RecipeCategory[] = [
  { id: 1, name: 'КАШИ' },
  { id: 2, name: 'СУПЫ' },
  { id: 3, name: 'ВТОРОЕ' },
  { id: 4, name: 'ВЫПЕЧКА' },
  { id: 5, name: 'ПЕРЕКУСЫ' },
  { id: 6, name: 'НАПИТКИ' },
  { id: 7, name: 'БУТЕРБРОДЫ' },
];
