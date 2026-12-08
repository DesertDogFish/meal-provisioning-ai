/**
 * CONTRACT-K784: `GET /recipes?page=&size=` — пагинация каталога рецептов.
 *
 * Backend-половина контракта (k753): `RecipeController.getRecipesPage` →
 * `PageResponse.of` (content/page/size/totalElements/totalPages/first/last), `size`
 * по умолчанию 50, cap 100, `page < 0` → 0, порядок `name, id`; без параметра
 * `page` — прежний массив. Живой backend-контракт держит
 * `backend/src/test/java/com/provision/integration/RecipesPaginationIntegrationTest.java`.
 * Здесь — mock-половина с ТЕМИ ЖЕ инвариантами (единого harness «mock ↔ запущенный
 * backend» в репозитории нет; contract-сьюты сравнивают mock с формой backend'а).
 */
import { describe, it, expect } from 'vitest';

import type { RecipeResponse, RecipesPageResponse } from './mockCatalogTypes';
import { compareRecipesByNameThenId } from './mockRecipeRoutes';
import { mockServer } from './mockServer';

const PAGE_KEYS = [
  'content', 'page', 'size', 'totalElements', 'totalPages', 'first', 'last',
] as const;

const page = (query: string) =>
  mockServer.handleRequest<RecipesPageResponse>('GET', `/recipes?${query}`, null);
const catalog = () => mockServer.handleRequest<RecipeResponse[]>('GET', '/recipes', null);

const ids = (body: RecipesPageResponse) => body.content.map(r => String(r.id));

describe('CONTRACT-K784: GET /recipes?page= — форма PageResponse', () => {
  it('страница отдаёт content/page/size/totalElements/totalPages/first/last', () => {
    const body = page('page=0&size=5');
    for (const key of PAGE_KEYS) {
      expect(body, `ключ ${key}`).toHaveProperty(key);
    }
    expect(body.content.length).toBe(5);
    expect(body.page).toBe(0);
    expect(body.size).toBe(5);
    expect(body.first).toBe(true);
    expect(body.last).toBe(false);
  });

  it('порядок name,id и totalElements = размер каталога', () => {
    const all = catalog();
    const body = page('page=0&size=50');

    expect(body.totalElements).toBe(all.length);
    expect(body.totalPages).toBe(Math.ceil(all.length / 50));
    for (let i = 1; i < body.content.length; i++) {
      expect(compareRecipesByNameThenId(body.content[i - 1], body.content[i]))
        .toBeLessThanOrEqual(0);
    }
  });

  it('последняя страница короче полной, last=true, страницы не пересекаются', () => {
    const first = page('page=0&size=5');
    const lastPage = first.totalPages - 1;
    const last = page(`page=${lastPage}&size=5`);

    expect(last.first).toBe(false);
    expect(last.last).toBe(true);
    expect(last.content.length).toBe(first.totalElements - lastPage * 5);
    const firstIds = new Set(ids(first));
    expect(ids(last).some(id => firstIds.has(id))).toBe(false);
  });

  it('size=1000000 зажимается до cap 100 (как RecipeService.MAX_PAGE_SIZE)', () => {
    const capped = page('page=0&size=1000000');
    expect(capped.size).toBe(100);
    expect(capped.content.length).toBe(Math.min(100, capped.totalElements));
  });

  it('page=-1 зажимается до 0, а не 400/500', () => {
    const negative = page('page=-1&size=3');
    expect(negative.page).toBe(0);
    expect(ids(negative)).toEqual(ids(page('page=0&size=3')));
  });

  it('страница за концом пуста, но totalElements сохраняется и last=true', () => {
    const body = page('page=9999&size=5');
    expect(body.content).toEqual([]);
    expect(body.first).toBe(false);
    expect(body.last).toBe(true);
    expect(body.totalElements).toBe(catalog().length);
  });

  it('search и пагинация работают вместе', () => {
    const all = catalog();
    const found = page('page=0&size=5&search=' + encodeURIComponent(all[0].name.slice(0, 4)));
    expect(found.totalElements).toBeGreaterThan(0);
    expect(found.totalElements).toBeLessThanOrEqual(all.length);
    expect(found.content.length).toBeLessThanOrEqual(5);
  });

  it('без параметра page — прежний массив (легаси-контракт фронта)', () => {
    const body = catalog();
    expect(Array.isArray(body)).toBe(true);
    expect(body.length).toBeGreaterThan(0);
  });
});
