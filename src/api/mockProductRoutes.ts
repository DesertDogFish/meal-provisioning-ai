/**
 * Роуты каталога: категории и продукты (admin/products ≡ admin/ingredients).
 * Вынесено из `mockCatalog.ts` (k757) без изменения поведения.
 */
import type { Ingredient, IngredientPrice, ProductCategory } from '../types';

import { nextMockId, products, categories, recipes, prices, normalize, UNIT_LABELS } from './mockState';
import { emisByCode, priceSyncStatusOf } from './mockEmis';
import type { ApiError } from './problemDetailParser';
import type { CatalogProductResponse, CatalogRequestData, CatalogRequestBody, CatalogRouteResult, CatalogServer } from './mockCatalogTypes';
import { findUsedIn, isGlobalProduct, mockError } from './mockCatalogHelpers';

  // Категории

export function handleCategoriesImpl(method: string, _path: string): ProductCategory[] {
  if (method === 'GET') {
    return categories.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  throw { status: 405, message: 'Method not allowed' };
}

  // Продукты (алиас routes: /admin/products ≡ /admin/ingredients — CONTRACT-P1)

export function handleProductsImpl(
  srv: CatalogServer,
  method: string,
  path: string,
  rawBody?: CatalogRequestData,
): CatalogRouteResult {
  const body = rawBody as CatalogRequestBody | undefined;
  // Проверяем fail из query string
  const url = new URL(`http://localhost${path}`);
  const failMode = url.searchParams.get('fail');
  if (failMode === 'products') {
    throw mockError({ status: 500, title: 'Mock server error', message: 'Mock server error' });
  }

  const parts = path.split('?')[0].split('/').filter(Boolean);
  const collectionIdx = parts[0] === 'admin' ? 1 : 0;
  const isCollection = parts[collectionIdx] === 'products' || parts[collectionIdx] === 'ingredients';
  const idSegment = isCollection ? parts[collectionIdx + 1] : parts[collectionIdx];
  const subResource = isCollection ? parts[collectionIdx + 2] : parts[collectionIdx + 1];

  // GET .../check-name
  if (idSegment === 'check-name') {
    const name = url.searchParams.get('name') || '';
    const unit = url.searchParams.get('unit') || '';

    const normalizedName = normalize(name);
    const existing = products.find(p =>
      isGlobalProduct(p) && normalize(p.name) === normalizedName && p.unit === unit
    );

    if (existing) {
      return { duplicate: true, existingId: existing.id, existingName: existing.name, sameUnit: true };
    }

    const softDuplicate = products.find(p => isGlobalProduct(p) && normalize(p.name) === normalizedName && p.unit !== unit);
    if (softDuplicate) {
      return { duplicate: true, existingId: softDuplicate.id, existingName: softDuplicate.name, sameUnit: false };
    }

    return { duplicate: false };
  }

  // POST .../:id/prices — CONTRACT-P1: DUPLICATE_PRICE_DATE
  if (method === 'POST' && subResource === 'prices' && idSegment) {
    const ingredient = products.find(p => p.id === idSegment);
    if (!ingredient) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found', detail: `Product ${idSegment} not found` });
    }
    // CONTRACT-P1: в теле IngredientPriceRequest pricePerUnit и effectiveFrom обязательны
    const { pricePerUnit, effectiveFrom } = body as Pick<CatalogRequestBody, 'pricePerUnit' | 'effectiveFrom'>;
    if (pricePerUnit == null || !effectiveFrom) {
      throw mockError({ status: 400, title: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', detail: 'pricePerUnit and effectiveFrom are required' });
    }
    const dup = prices.find(
      pr => pr.ingredientId === idSegment && pr.effectiveFrom === effectiveFrom
    );
    if (dup) {
      throw mockError({
        status: 409, title: 'DUPLICATE_PRICE_DATE', message: 'DUPLICATE_PRICE_DATE',
        detail: `Price for ${effectiveFrom} already exists`,
      });
    }
    const entry: IngredientPrice = {
      id: nextMockId('p'),
      ingredientId: idSegment,
      pricePerUnit,
      currency: body?.currency || 'RUB',
      effectiveFrom,
    };
    prices.push(entry);
    return entry;
  }

  // GET коллекции — CONTRACT-P1: единая форма PageResponse (как backend PageResponse.of)
  if (method === 'GET' && isCollection && !idSegment) {
    const page = Number(url.searchParams.get('page') ?? 0);
    const size = Number(url.searchParams.get('size') ?? 100);
    const content = products.filter(isGlobalProduct).map(p => ({
      ...p,
      unitLabel: UNIT_LABELS[p.unit] || p.unit,
      categoryName: p.category,
      imageUrl: p.imageUrl ?? null,
      usageRecipes: recipes.filter(r => r.ingredients.some(i => i.ingredientId === p.id)).length,
      currentPrice: srv.currentPriceOf(p),
      emisCode: p.emisCode ?? null,
      emisName: emisByCode(p.emisCode)?.name ?? null,
      priceSyncStatus: priceSyncStatusOf(p.emisCode),
      // KB-8 (паритет с ProductService.emisSharedWithOthers): сколько ЕЩЁ глобальных
      // продуктов привязано к той же позиции ЕМИСС — значок «привязка уже используется».
      emisSharedCount: p.emisCode
        ? products.filter(o => isGlobalProduct(o) && o.id !== p.id && o.emisCode === p.emisCode).length
        : 0,
      // Привязка к ЕМИСС — «софт»: BOUND означает «источник цены выбран».
      bindingStatus: (p.emisCode ? 'BOUND' : 'UNBOUND') as CatalogProductResponse['bindingStatus']
    }));
    const totalElements = content.length;
    const totalPages = size > 0 ? Math.ceil(totalElements / size) : 0;
    const safePage = Math.max(0, Math.min(page, Math.max(totalPages - 1, 0)));
    const slice = size > 0 ? content.slice(safePage * size, safePage * size + size) : [];
    return {
      content: slice,
      page: safePage,
      size,
      totalElements,
      totalPages,
      first: safePage === 0,
      last: totalPages === 0 || safePage === totalPages - 1,
    };
  }

  // POST коллекции — создание продукта (name/unit обязательны в теле ProductRequest)
  if (method === 'POST' && isCollection && !idSegment) {
    const { name, unit } = body as Pick<CatalogRequestBody, 'name' | 'unit'>;
    if (!name || !unit) {
      throw mockError({ status: 400, title: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', detail: 'name and unit are required' });
    }
    const nameNorm = normalize(name);
    const duplicate = products.find(p => isGlobalProduct(p) && normalize(p.name) === nameNorm && p.unit === unit);

    if (duplicate) {
      throw mockError({ status: 409, title: 'DUPLICATE_PRODUCT', message: 'DUPLICATE_PRODUCT', detail: 'Product with this name and unit already exists' });
    }

    // CR-1: валидация piece_weight_g для PCS/PACK
    if ((unit === 'PCS' || unit === 'PACK') && body?.kcalPer100g && !body.pieceWeightG) {
      throw mockError({ status: 400, title: 'VALIDATION_ERROR', message: 'VALIDATION_ERROR', detail: 'pieceWeightG is required for PCS/PACK when kcalPer100g is set' });
    }

    // Паритет с ProductService.normalizeEmisCode: код обязан быть в локальном
    // справочнике, иначе продукт выглядел бы привязанным, а синк не находил бы цен.
    const emisCode = srv.normalizeEmisCode(body?.emisCode);

    const newProduct: Ingredient = {
      id: nextMockId('ing'),
      name,
      unit,
      unitLabel: UNIT_LABELS[unit],
      category: categories.find(c => c.id === body?.categoryId)?.name || 'Прочее',
      categoryId: body?.categoryId,
      packSize: body?.packSize,
      roundToPacks: body?.roundToPacks,
      kcalPer100g: body?.kcalPer100g,
      pieceWeightG: body?.pieceWeightG,
      emisCode,
      createdAt: new Date().toISOString()
    };

    products.push(newProduct);
    return newProduct;
  }

  // PUT /:id
  if (method === 'PUT' && idSegment) {
    const index = products.findIndex(p => p.id === idSegment);

    if (index === -1) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found' });
    }

    const current = products[index];
    // CONTRACT-P1: переименование/смена unit занятого продукта -> PRODUCT_IN_USE
    const renaming =
      (body?.name !== undefined && normalize(body.name) !== normalize(current.name)) ||
      (body?.unit !== undefined && body.unit !== current.unit);
    if (renaming) {
      const usedIn = findUsedIn(idSegment);
      if (usedIn.length > 0) {
        throw mockError({
          status: 409, title: 'PRODUCT_IN_USE', message: 'PRODUCT_IN_USE',
          detail: 'Product is referenced by recipes/trips',
          usedIn: usedIn as unknown as ApiError['usedIn'],
        });
      }
    }

    products[index] = {
      ...current,
      name: body?.name ?? current.name,
      unit: body?.unit ?? current.unit,
      unitLabel: UNIT_LABELS[body?.unit ?? current.unit],
      category: categories.find(c => c.id === body?.categoryId)?.name || current.category,
      packSize: body?.packSize,
      roundToPacks: body?.roundToPacks,
      kcalPer100g: body?.kcalPer100g,
      pieceWeightG: body?.pieceWeightG,
      // Пустая строка/null = отвязать (цену снова ведёт человек)
      emisCode: body?.emisCode === undefined ? current.emisCode : srv.normalizeEmisCode(body.emisCode)
    };

    return products[index];
  }

  // DELETE /:id — CONTRACT-P1: PRODUCT_IN_USE (+usedIn)
  if (method === 'DELETE' && idSegment) {
    const index = products.findIndex(p => p.id === idSegment);

    if (index === -1) {
      throw mockError({ status: 404, title: 'Not found', message: 'Not found' });
    }

    const usedIn = findUsedIn(idSegment);
    if (usedIn.length > 0) {
      throw mockError({
        status: 409, title: 'PRODUCT_IN_USE', message: 'PRODUCT_IN_USE',
        detail: 'Product is referenced by recipes/trips',
        usedIn: usedIn as unknown as ApiError['usedIn'],
      });
    }

    products.splice(index, 1);
    return null;
  }

  throw mockError({ status: 404, title: 'Not found', message: 'Not found' });
}
