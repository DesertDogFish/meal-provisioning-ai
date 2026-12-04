import 'fake-indexeddb/auto';
/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import RecipesPage from './RecipesPage';

import { ToastProvider } from '../components/ToastProvider';
import { AuthProvider } from '../components/AuthProvider'; // cleanup-п.7: роль из контекста
import { clearTokens } from '../db/authStorage';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
  getRecipes: vi.fn(),
  humanize: (n: number, u: string) => `${n} ${u}`,
  formatMoney: (v: number) => String(v),
  UNIT_LABELS: { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' },
}));

import { api, getRecipes } from '../api/client';

const recipeStub = {
  id: 'r1',
  name: 'Уха из рыбных консервов',
  mealType: 'LUNCH',
  category: 'Супы',
  cookMinutes: 25,
  baseServings: 1,
  caloriesPerServing: 400,
  ingredients: [],
};

// U37: страница читает ?edit= через useSearchParams — нужен роутер-контекст
const renderPage = (route = '/recipes') =>
  render(
    <MemoryRouter initialEntries={[route]}>
      <AuthProvider>
        <ToastProvider>
          <RecipesPage />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );

beforeEach(async () => {
  vi.clearAllMocks();
  // Быстрый старт по кэшу профиля: без сброса Dexie-профиль от прошлого теста
  // перебивает мок /auth/me, и роль ADMIN не применяется.
  await clearTokens();
  // cleanup-п.7: AuthProvider грузит /auth/me только при наличии токена
  localStorage.setItem('accessToken', 'mock-access-token-1');
  (getRecipes as any).mockResolvedValue([recipeStub]);
  (api.del as any).mockResolvedValue(null);
  (api.get as any).mockImplementation((path: string) => {
    if (path === '/auth/me') return Promise.resolve({ role: 'ADMIN' });
    if (path === '/trips') return Promise.resolve([]);
    return Promise.resolve({ content: [], totalElements: 0 });
  });
});

describe('RecipesPage — админ-режим каталога', () => {
  it('ADMIN видит кнопку создания и действия на карточке', async () => {
    renderPage();
    expect(await screen.findByRole('button', { name: 'Создать блюдо' })).toBeTruthy();
    await screen.findByText('Уха из рыбных консервов');
    expect(screen.getByLabelText('Редактировать Уха из рыбных консервов')).toBeTruthy();
    expect(screen.getByLabelText('Удалить Уха из рыбных консервов')).toBeTruthy();
  });

  it('USER не видит админ-действий', async () => {
    (api.get as any).mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ role: 'USER' });
      return Promise.resolve([]);
    });
    renderPage();
    await screen.findByText('Уха из рыбных консервов');
    expect(screen.queryByRole('button', { name: 'Создать блюдо' })).toBeNull();
    expect(screen.queryByLabelText('Редактировать Уха из рыбных консервов')).toBeNull();
  });

  it('кнопка создания открывает редактор', async () => {
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Создать блюдо' }));
    expect(await screen.findByLabelText('Название')).toBeTruthy();
  });

  it('удаление: брендовый диалог подтверждения + DELETE (Fix-6 п.7; клиентской проверки использования нет)', async () => {
    renderPage();
    await screen.findByText('Уха из рыбных консервов');
    fireEvent.click(screen.getByLabelText('Удалить Уха из рыбных консервов'));
    // Fix-6 (п.7): window.confirm заменён брендовым alertdialog с последствиями
    const dialog = await screen.findByRole('alertdialog');
    expect(dialog.textContent).toContain('Удалить блюдо «Уха из рыбных консервов»?');
    fireEvent.click(screen.getByRole('button', { name: 'Удалить блюдо' }));
    await waitFor(() => expect(api.del).toHaveBeenCalledWith('/admin/recipes/r1'));
    // U16: список походов клиентом больше не запрашивается — изоляцию гарантирует сервер
    expect(api.get).not.toHaveBeenCalledWith('/trips');
  });

  it('U16: рецепт, используемый в походах, всё равно удаляется — походы живут на снапшотах', async () => {
    renderPage();
    await screen.findByText('Уха из рыбных консервов');
    fireEvent.click(screen.getByLabelText('Удалить Уха из рыбных консервов'));
    // Fix-6 (п.7): подтверждение — в брендовом диалоге
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Удалить блюдо' }));
    await waitFor(() => expect(api.del).toHaveBeenCalledWith('/admin/recipes/r1'));
    expect(screen.queryByText(/используется в походах/)).toBeNull();
  });
});

describe('RecipesPage — ?edit= (U37, список 26.10)', () => {
  it('переход из похода сразу открывает редактор нужного блюда', async () => {
    renderPage('/recipes?edit=r1');
    // редактор открылся сам, без ручного поиска и клика по карандашу
    expect(await screen.findByLabelText('Название')).toBeTruthy();
    expect((screen.getByLabelText('Название') as HTMLInputElement).value).toBe('Уха из рыбных консервов');
  });

  it('edit по trip-scoped id (суффикс ::t) находит базовое блюдо', async () => {
    renderPage('/recipes?edit=r1::ttrip9');
    expect(await screen.findByLabelText('Название')).toBeTruthy();
  });

  it('несуществующий id — редактор не открывается, показана ошибка', async () => {
    renderPage('/recipes?edit=nope');
    await screen.findByText('Уха из рыбных консервов');
    expect(screen.queryByLabelText('Название')).toBeNull();
  });
});

// Fix-8 (п.5) + bugs-recipes-catalog п.3: кнопка карточки больше НЕ текстовая
// pill-кнопка с бренд-градиентом (забирала всё внимание на каждой карточке) —
// иконочная PackagePlus в общем стиле действий (.icon-action, bugs-app-ui п.5);
// nowrap/shrink-0 сохранены, aria-label и testid прежние (e2e navigation.spec).
describe('RecipesPage — кнопка «В меню похода» на карточке (Fix-8 п.5; bugs-recipes-catalog п.3)', () => {
  it('кнопка иконочная: .icon-action + svg, без текста и grad-brand, aria-label/testid прежние', async () => {
    renderPage();
    await screen.findByText('Уха из рыбных консервов');
    const btn = screen.getByTestId('recipe-to-menu-r1');
    expect(btn.className).toContain('whitespace-nowrap');
    expect(btn.className).toContain('shrink-0');
    expect(btn.className).toContain('icon-action');
    expect(btn.textContent?.trim()).toBe('');
    expect(btn.querySelector('svg')).toBeTruthy();
    expect(btn.getAttribute('style') ?? '').not.toContain('grad-brand');
    expect(btn.getAttribute('aria-label')).toBe('Добавить «Уха из рыбных консервов» в меню похода');
  });
});

// bugs-recipes-catalog пп.1–2: счётчики в подзаголовке (паттерн ProductsPage)
// и переименование «Только без огня» → «Без огня».
describe('RecipesPage — bugs-recipes-catalog пп.1–2', () => {
  it('п.1 (rev 03.11.2026, BUG-001): h1 — «Блюда», счётчики «1 блюдо · 1 категория» — подписью под h1', async () => {
    renderPage();
    await screen.findByText('Уха из рыбных консервов');
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent?.trim()).toBe('Блюда');
    // подпись живёт в шапке рядом с заголовком (после переноса кнопки меню — sibling, не внутри блока h1)
    const hero = screen.getByTestId('page-hero');
    expect(hero.textContent).toContain('1 блюдо');
    expect(hero.textContent).toContain('1 категория');
  });

  it('п.2: фильтр подписан «Без огня»; «Только без огня» отсутствует', async () => {
    renderPage();
    await screen.findByText('Уха из рыбных консервов');
    expect(screen.getByTestId('recipes-nofire').textContent?.trim()).toBe('Без огня');
    expect(screen.queryByText('Только без огня')).toBeNull();
  });
});

// navigation-п.1: «В меню похода…» переносит выбранное блюдо в deep-link (?recipe=)
describe('RecipesPage — «В меню похода…» переносит блюдо (navigation-п.1)', () => {
  function LocationProbe() {
    const loc = useLocation();
    return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
  }

  it('после выбора похода/дня navigate ведёт на ?stage=menu&addMeal=<dayId>&recipe=<id>', async () => {
    (api.get as any).mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ role: 'ADMIN' });
      if (path === '/trips') return Promise.resolve([
        { id: 't1', name: 'Алтай', startDate: '2026-07-10', endDate: '2026-07-11', defaultPeople: 2,
          days: [{ id: 'd1', dayDate: '2026-07-10', meals: [] }] },
      ]);
      return Promise.resolve([]);
    });
    render(
      <MemoryRouter initialEntries={['/recipes']}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/recipes" element={<RecipesPage />} />
              <Route path="/trips/:id" element={<LocationProbe />} />
            </Routes>
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );
    await screen.findByText('Уха из рыбных консервов');
    fireEvent.click(screen.getByTestId('recipe-to-menu-r1'));
    fireEvent.click(await screen.findByTestId('menu-sheet-trip-t1'));
    fireEvent.click(await screen.findByTestId('menu-sheet-day-d1'));
    await waitFor(() => {
      const loc = screen.getByTestId('loc').textContent ?? '';
      expect(loc).toContain('/trips/t1');
      expect(loc).toContain('stage=menu');
      expect(loc).toContain('addMeal=d1');
      expect(loc).toContain('recipe=r1');
    });
  });
});

/** Navigation-п.5: /recipes?view=<id> открывает карточку рецепта (deep-link из похода) */
describe('RecipesPage — ?view= (navigation-п.5)', () => {
  it('открывает карточку блюда по id', async () => {
    renderPage('/recipes?view=r1');
    expect(await screen.findByRole('dialog', { name: 'Блюдо: Уха из рыбных консервов' })).toBeTruthy();
  });

  it('неизвестный id — тост «не найдено», карточка не открывается', async () => {
    renderPage('/recipes?view=r-gone');
    expect(await screen.findByText(/не найдено/i)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

/** Navigation-п.6: /recipes?ingredient=<id> — фильтр рецептов по ингредиенту
 * (deep-link из таблицы продуктов «В рецептах: N»), чип с именем и сброс. */
describe('RecipesPage — ?ingredient= (navigation-п.6)', () => {
  const withIngredients = [
    { ...recipeStub, id: 'r1', name: 'Каша', ingredients: [
      { ingredientId: 'i1', amount: 100, ingredient: { id: 'i1', name: 'Гречка', unit: 'KG' } },
    ] },
    { ...recipeStub, id: 'r2', name: 'Суп', ingredients: [
      { ingredientId: 'i2', amount: 50, ingredient: { id: 'i2', name: 'Тушёнка', unit: 'PCS' } },
    ] },
    { ...recipeStub, id: 'r3', name: 'Гарнир', ingredients: [
      { ingredientId: 'i1', amount: 80, ingredient: { id: 'i1', name: 'Гречка', unit: 'KG' } },
      { ingredientId: 'i3', amount: 10, ingredient: { id: 'i3', name: 'Соль', unit: 'KG' } },
    ] },
  ];

  beforeEach(() => {
    (getRecipes as any).mockResolvedValue(withIngredients);
  });

  function LocationProbe() {
    const loc = useLocation();
    return <div data-testid="loc">{`${loc.pathname}${loc.search}`}</div>;
  }

  const renderWithRoutes = (route: string) =>
    render(
      <MemoryRouter initialEntries={[route]}>
        <AuthProvider>
          <ToastProvider>
            <Routes>
              <Route path="/recipes" element={<RecipesPage />} />
            </Routes>
            <LocationProbe />
          </ToastProvider>
        </AuthProvider>
      </MemoryRouter>
    );

  it('фильтрует список по вхождению ингредиента (ровно 2 рецепта с «Гречка»)', async () => {
    renderWithRoutes('/recipes?ingredient=i1');
    await screen.findByText('Каша');
    expect(screen.getByText('Гарнир')).toBeTruthy();
    expect(screen.queryByText('Суп')).toBeNull();
  });

  it('чип «Ингредиент: <название> ✕» виден в строке фильтров', async () => {
    renderWithRoutes('/recipes?ingredient=i1');
    const chip = await screen.findByTestId('recipes-ingredient-chip');
    expect(chip.textContent).toContain('Ингредиент: Гречка');
  });

  it('клик по ✕ чипа снимает фильтр и убирает параметр из URL (shareable)', async () => {
    renderWithRoutes('/recipes?ingredient=i1');
    await screen.findByText('Каша');
    fireEvent.click(screen.getByTestId('recipes-ingredient-chip'));
    await screen.findByText('Суп'); // все три снова видны
    await waitFor(() => {
      expect(screen.getByTestId('loc').textContent).not.toContain('ingredient=');
    });
  });

  it('«Сбросить фильтры» тоже снимает ингредиент-фильтр', async () => {
    renderWithRoutes('/recipes?ingredient=i2');
    await screen.findByText('Суп');
    expect(screen.queryByText('Каша')).toBeNull();
    fireEvent.click(screen.getByTestId('recipes-reset'));
    await screen.findByText('Каша');
    await waitFor(() => {
      expect(screen.getByTestId('loc').textContent).not.toContain('ingredient=');
    });
  });

  it('ингредиент без рецептов — empty-state «Рецепты не найдены»', async () => {
    renderWithRoutes('/recipes?ingredient=i404');
    expect(await screen.findByText('Рецепты не найдены')).toBeTruthy();
  });

  it('?edit= не затирает активный ingredient-фильтр (параметры независимы)', async () => {
    renderWithRoutes('/recipes?ingredient=i1&edit=r1');
    // редактор открылся (edit отработал) …
    expect(await screen.findByLabelText('Название')).toBeTruthy();
    // … а фильтр по ингредиенту остался в URL
    expect(screen.getByTestId('loc').textContent).toContain('ingredient=i1');
  });
});

// BUG-002 (tasks/bugs-page-headers.md п.2): шапка страницы — hero-блок с арт-слоем.
describe('RecipesPage — BUG-002: hero-шапка', () => {
  it('шапка — page-hero: арт-слой aria-hidden, h1 внутри блока', async () => {
    renderPage();
    const hero = await screen.findByTestId('page-hero');
    const art = hero.querySelector('.page-hero__art');
    expect(art).toBeTruthy();
    expect(art?.getAttribute('aria-hidden')).toBe('true');
    expect(hero).toContainElement(screen.getByRole('heading', { level: 1 }));
  });
});
