/// <reference types="vitest/globals" />
import 'fake-indexeddb/auto';

import { render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ToastProvider } from '../components/ToastProvider';
import { api } from '../api/client';
import { db } from '../db/indexedDb';
import type { LocalProduct } from '../db/schema';

import ProductsPage, { toProductRows } from './ProductsPage';

/**
 * Задача B (канбан k318, родитель k307 «офлайн на всех экранах»).
 *
 * ЦЕЛЬ: экран «Продукты» (/products) открывается БЕЗ СЕТИ на данных из IndexedDB,
 * а не показывает «Не удалось загрузить данные».
 *
 * DO ЭТОЙ ПРАВКИ: loadData делал Promise.all трёх запросов и любой реджект уводил
 * экран в ветку ошибки — при живом локальном каталоге (db.products наполняется
 * src/offline/catalogSync.ts) офлайн был мёртвым.
 */

// showError из тоста ищем реджектом, а не реальным тостом: отсутствие ошибки на
// экране легко получить и потому, что тост не отрендерился.
const showErrorSpy = vi.fn();
vi.mock('../components/ToastProvider', async () => {
  const actual = await vi.importActual<typeof import('../components/ToastProvider')>('../components/ToastProvider');
  return { ...actual, useToast: () => ({ ...actual.useToast(), showError: showErrorSpy }) };
});

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <ToastProvider>
        <ProductsPage />
      </ToastProvider>
    </MemoryRouter>
  );

const localProduct = (id: string, name: string, category: string, emisCode: string | null = null): LocalProduct => ({
  id,
  name,
  unit: 'KG',
  category,
  categoryId: 'cat-' + id,
  packSize: 1,
  roundToPacks: false,
  kcalPer100g: 320,
  pieceWeightG: 50,
  enabled: true,
  emisCode,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  syncStatus: 'synced',
});

beforeEach(async () => {
  vi.clearAllMocks();
  showErrorSpy.mockClear();
  cleanup();
  localStorage.clear();
  await db.products.clear();
  // Сеть «есть», но не отвечает (офлайн): все запросы падают так же, как это
  // делает fetch без сети.
  (api.get as any).mockImplementation((path: string) => Promise.reject(new TypeError('Failed to fetch ' + path)));
});

describe('ProductsPage — офлайн на локальном каталоге (k318)', () => {
  it('api падает, но db.products непуста → строки из IndexedDB, без ошибки и без тоста', async () => {
    await db.products.bulkPut([
      localProduct('10', 'Гречка', 'Крупы', '123'),
      localProduct('11', 'Соль', 'Специи'),
    ]);

    renderPage();

    await screen.findByText('Гречка');
    expect(screen.getByText('Соль')).toBeTruthy();
    expect(screen.queryByText('Не удалось загрузить данные')).toBeNull();
    expect(showErrorSpy).not.toHaveBeenCalled();
    // Заголовок живёт в обычной (не ошибочной) ветке, со счётчиком продуктов.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('Продукты');
    expect(screen.getByTestId('products-page-head').textContent).toContain('2');
  });

  it('категории офлайн — из уникальных category локальных строк', async () => {
    await db.products.bulkPut([
      localProduct('10', 'Гречка', 'Крупы'),
      localProduct('11', 'Рис', 'Крупы'),
      localProduct('12', 'Соль', 'Специи'),
    ]);

    renderPage();
    await screen.findByText('Гречка');

    const { getByRole } = screen;
    getByRole('combobox', { name: 'Фильтр по категориям' });
    // 3 продукта и 2 уникальные категории в подзаголовке hero.
    await waitFor(() => {
      expect(screen.getByTestId('products-page-head').textContent).toMatch(/3[^0-9]*·[^0-9]*2/);
    });
  });

  it('api падает и db.products пуста → прежняя ошибка (регресс)', async () => {
    renderPage();

    await screen.findByText('Не удалось загрузить данные');
    await waitFor(() => expect(showErrorSpy).toHaveBeenCalledWith('Ошибка загрузки данных'));
    expect(screen.queryByText('Гречка')).toBeNull();
  });
});

describe('toProductRows — чистый маппинг ответа в строки таблицы', () => {
  it('Spring Page: content, вложенная категория, строка из числа и bindingStatus из emisCode', () => {
    const rows = toProductRows({
      content: [
        {
          id: 10,
          name: 'Гречка',
          unit: 'KG',
          categoryName: 'Крупы',
          categoryId: 3,
          emisCode: 'A-1',
          usageRecipes: 2,
        },
        { id: 11, name: 'Соль', unit: 'KG', category: { id: 4, name: 'Специи' } },
      ],
      totalElements: 2,
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      id: '10',
      name: 'Гречка',
      unit: 'KG',
      category: 'Крупы',
      categoryName: 'Крупы',
      categoryId: '3',
      emisCode: 'A-1',
      bindingStatus: 'BOUND',
      usageRecipes: 2,
    });
    // bindingStatus не пришёл, emisCode нет → UNBOUND; usageRecipes по умолчанию 0.
    expect(rows[1]).toMatchObject({
      id: '11',
      category: 'Специи',
      categoryName: 'Специи',
      categoryId: '4',
      bindingStatus: 'UNBOUND',
      usageRecipes: 0,
    });
  });

  it('массив (mock): маппинг тот же; неизвестные поля ответа не тащатся дальше', () => {
    const rows = toProductRows([
      { id: 'a', name: 'Тушёнка', unit: 'PCS', categoryName: 'Мясо', bindingStatus: 'BOUND', usageRecipes: 5, priceSyncStatus: 'SYNCED' },
    ] as any);

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'a', name: 'Тушёнка', category: 'Мясо', bindingStatus: 'BOUND', usageRecipes: 5 });
  });

  it('пустой ответ и undefined → пустой массив', () => {
    expect(toProductRows({ content: [] })).toEqual([]);
    expect(toProductRows(undefined as any)).toEqual([]);
  });
});
