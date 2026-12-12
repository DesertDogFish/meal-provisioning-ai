import 'fake-indexeddb/auto';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { ToastProvider } from '../components/ToastProvider';
import { AuthProvider } from '../components/AuthProvider';
import { clearTokens } from '../db/authStorage';
import { cacheTrips } from '../offline/tripCache';
import { db } from '../db/indexedDb';
import { api, getRecipes } from '../api/client';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(), onSessionLost: vi.fn(() => () => {}) },
  getRecipes: vi.fn(),
  normalizeRecipe: (r: unknown) => r,
  humanize: (n: number, u: string) => `${n} ${u}`,
  formatMoney: (v: number) => String(v),
  UNIT_LABELS: { KG: 'кг', L: 'л', PCS: 'шт', PACK: 'уп' },
}));

import RecipesPage from './RecipesPage';

/** Мок getRecipes: формат — как в useRecipesPage.offline.test.tsx (модуль замокан целиком). */
const mockGetRecipes = getRecipes as unknown as {
  mockResolvedValue: (v: unknown) => void;
  mockRejectedValue: (e: Error) => void;
};

const recipe = (id: string, name: string, category: string, categoryId: number, cookMinutes: number) => ({
  id, name, mealType: 'DINNER', category, categoryId, categoryName: category,
  cookMinutes, baseServings: 2, source: 'MANUAL',
  ingredients: [{ ingredientId: 'p1', amount: 1 }],
  createdAt: '2026-12-04T01:00:00.000Z', updatedAt: '2026-12-04T01:00:00.000Z', syncStatus: 'synced' as const,
});

const categories = [
  { id: 1, name: 'КАШИ', imageUrl: null, dishCount: 2 },
  { id: 2, name: 'СУПЫ', imageUrl: null, dishCount: 1 },
  { id: 3, name: 'ДЕСЕРТЫ', imageUrl: null, dishCount: 0 },
];
const recipes = [
  recipe('r1', 'Овсянка с сухофруктами', 'КАШИ', 1, 10),
  recipe('r2', 'Манная каша с джемом', 'КАШИ', 1, 12),
  recipe('r3', 'Суп борщ походный', 'СУПЫ', 2, 40),
];

/**
 * Историю кладём на реальный маршрут /recipes (как в App.tsx): без Route страница
 * (прод и тестовая обёртка над ней) сидит на '/' и параметры ищутся не там, где их
 * пишет навигация — React Router 7 строит location от провайдера парамсов маршрута.
 */
const renderPage = (entry = '/recipes', initialEntries?: string[], width: 'desktop' | 'mobile' = 'desktop') => {
  // Ширина — в ветку matchMedia ДО рендера: useIsMobile() читает её при монтировании.
  vi.stubGlobal('matchMedia', mediaMatch((q) => width === 'mobile' && q.includes('max-width')));
  return render(
    <MemoryRouter initialEntries={initialEntries ?? [entry]}>
      <AuthProvider>
        <ToastProvider>
          <RecipesPage />
        </ToastProvider>
      </AuthProvider>
    </MemoryRouter>
  );
};

// happy-dom отдаёт matchMedia с matches=true на любой запрос, и useIsMobile() считал
// каждую страницу телефоном (шапка — PageHero, переключатель вида — в её right вместо
// .head-actions). Стабим «десктоп»: тесты ниже проверяют веб-раскладку и слоты шапки.
const mediaMatch = (matchesFor: (query: string) => boolean) => (query: string) => ({
  matches: matchesFor(query),
  media: query,
  onchange: null,
  addEventListener: () => {},
  removeEventListener: () => {},
  addListener: () => {},
  removeListener: () => {},
  dispatchEvent: () => false,
});

beforeEach(async () => {
  vi.clearAllMocks();
  // Десктоп: max-width-запросы не совпадают, всё остальное — как в браузере (false).
  vi.stubGlobal('matchMedia', mediaMatch(() => false));
  await clearTokens();
  await db.recipes.clear();
  await db.products.clear();
  localStorage.setItem('accessToken', 'mock-access-token-1');
  mockGetRecipes.mockResolvedValue(recipes);
  (api.get as unknown as { mockImplementation: (f: (path: string) => unknown) => void })
    .mockImplementation((path: string) => {
      if (path === '/auth/me') return Promise.resolve({ role: 'USER' });
      if (path === '/recipe-categories') return Promise.resolve(categories);
      if (path === '/trips') return Promise.resolve([]);
      return Promise.resolve({ content: [], totalElements: 0 });
    });
});

/**
 * k1736 (S3): переключатель вида «плитки / рейка / список» и сегмент-фильтр рейки.
 * Поведение макета recipes-market.js: концепция меняет раскладку, категория при смене
 * режима сбрасывается. Состояние — в адресе (?view=), поэтому ссылка воспроизводима.
 */
describe('витрина «Блюда»: режимы плитки / рейка / список', () => {
  it('переключатель вида стоит в шапке, «плитки» нажаты по умолчанию', async () => {
    renderPage();
    await screen.findByTestId('recipe-category-kashi');
    // Кнопки переключателя отдаёт шапке срез витрины (слот), а сама шапка рисует
    // .head-actions рядом с «Новое блюдо» — как .rm-head-side макета.
    expect(screen.getByTestId('recipes-page-head').querySelector('.head-actions [data-testid="market-view-tiles"]')).toBeTruthy();
    expect(screen.getByTestId('market-view-switch')).toBeTruthy();
    expect(screen.getByTestId('market-view-tiles').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('market-view-rail').getAttribute('aria-pressed')).toBe('false');
    expect(screen.queryByTestId('market-category-rail')).toBeNull();
  });

  it('«рейка»: категории лентой/колонкой, выбранная горит, карточки справа', async () => {
    renderPage('/recipes?view=rail&category=kashi');
    await screen.findByTestId('market-rail-layout');
    expect(screen.getByTestId('market-view-rail').getAttribute('aria-pressed')).toBe('true');
    const rail = screen.getByTestId('market-category-rail');
    expect(rail.getAttribute('aria-label')).toBe('Категории блюд');
    expect(screen.getByTestId('market-rail-kashi').getAttribute('aria-current')).toBe('true');
    expect(screen.getByTestId('market-rail-all').getAttribute('data-active')).toBe('false');
    // Рейка — ссылки (как плитки): одна категория — один адрес, ссылка открывается
    // в новой вкладке; режим в адресе сохраняется.
    expect(screen.getByTestId('market-rail-soups').getAttribute('href')).toBe('/recipes?view=rail&category=soups');
    expect(screen.getAllByTestId(/^dish-card-r/)).toHaveLength(2);
  });

  it('«список»: все блюда каталога, категория из адреса не делит экран', async () => {
    renderPage('/recipes?view=list&category=kashi');
    await screen.findByTestId('dish-card-r3');
    expect(screen.getByTestId('market-view-list').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('market-category-rail')).toBeNull();
    expect(screen.queryByTestId('recipe-category-screen-kashi')).toBeNull();
    expect(screen.getAllByTestId(/^dish-card-r/)).toHaveLength(3);
    expect(screen.getByTestId('recipe-categories').textContent).toContain('Все блюда · 3');
  });

  it('смена режима: категория сбрасывается, вид читается из адреса', async () => {
    // Ссылка на рейку без категории — это и есть «смена режима» из адреса:
    // компонент не помнит выбранную категорию, режим и категория живут в URL.
    renderPage('/recipes', ['/', '/recipes?view=rail']);
    await screen.findByTestId('market-category-rail');
    expect(screen.getByTestId('market-view-rail').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId('market-rail-all').getAttribute('data-active')).toBe('true');
    expect(screen.getAllByTestId(/^dish-card-r/)).toHaveLength(3);
  });

  it('переживает переход в блюдо и возврат: режим в адресе, а не в памяти', async () => {
    renderPage('/recipes', ['/', '/recipes?view=rail&category=kashi']);
    await screen.findByTestId('market-category-rail');
    // Деталь блюда — модалка ПОВЕРХ витрины (k1185: .modal-sheet + role=dialog),
    // витрина под ней не размонтируется; ждём именно диалог, а не исчезновение рейки.
    fireEvent.click(screen.getByTestId('dish-card-name-r1'));
    const dialog = await screen.findByRole('dialog');
    expect(dialog.getAttribute('aria-label')).toContain('Овсянка с сухофруктами');
    // Возврат: адрес восстановлен из ?return= — режим «рейка» и категория на месте,
    // а не умолчание «плитки» (раньше ?view= стиралось хуком как id блюда).
    fireEvent.click(screen.getByLabelText('Закрыть'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await screen.findByTestId('market-category-rail');
    await waitFor(() => expect(screen.getByTestId('market-view-rail').getAttribute('aria-pressed')).toBe('true'));
    expect(screen.getByTestId('market-rail-kashi').getAttribute('aria-current')).toBe('true');
  });

  it('возврат в «плитки» убирает ?view из адреса (значение по умолчанию)', async () => {
    renderPage('/recipes?view=list');
    await screen.findByTestId('dish-card-r1');
    // Страница выставляет режим из адреса: «плитки» нажаты, пока ?view=list.
    await waitFor(() => expect(screen.getByTestId('market-view-tiles').getAttribute('aria-pressed')).toBe('false'));
    fireEvent.click(screen.getByTestId('market-view-tiles'));
    await screen.findByTestId('recipe-category-kashi');
    expect(screen.getByTestId('market-view-tiles').getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByTestId('market-category-rail')).toBeNull();
  });
});

/**
 * k1736 (S3, часть 2): сегмент-фильтр категорий (`.seg#cats` m-recipes.html) и
 * ссылка «Категории» в мобильной шапке (m-recipes.html: .icon-btn 2×2).
 * Поведение макета: «Все» + категории, активная — aria-selected="true", выбор
 * фильтрует блюда и не теряет выбранный режим (?view=).
 */
describe('витрина «Блюда»: сегмент категорий', () => {
  it('корень в «плитках»: категории уже плитками — сегмента сверху нет', async () => {
    renderPage();
    await screen.findByTestId('recipe-category-kashi');
    expect(screen.queryByTestId('recipe-category-segment')).toBeNull();
  });

  it('в категории сегмент стоит под поиском: «Все» + категории, активная — выбранная', async () => {
    renderPage('/recipes?category=kashi');
    await screen.findByTestId('recipe-category-segment');
    const segment = screen.getByTestId('recipe-category-segment');
    expect(segment.getAttribute('role')).toBe('tablist');
    expect(segment.getAttribute('aria-label')).toBe('Категории блюд');
    // Порядок макета: поиск, затем сегмент (m-recipes.html: searchbar → .seg#cats).
    const search = screen.getByLabelText('Найти блюдо в категории');
    expect(search.compareDocumentPosition(segment) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(screen.getByTestId('recipe-cat-chip-all').textContent).toBe('Все3');
    expect(screen.getByTestId('recipe-cat-chip-kashi').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('recipe-cat-chip-all').getAttribute('aria-selected')).toBe('false');
    // Адреса: режим сохраняется, «Все» — тот же экран без категории.
    expect(screen.getByTestId('recipe-cat-chip-soups').getAttribute('href')).toBe('/recipes?view=tiles&category=soups');
    expect(screen.getByTestId('recipe-cat-chip-all').getAttribute('href')).toBe('/recipes?view=tiles');
    expect(screen.getAllByTestId(/^dish-card-r/)).toHaveLength(2);
  });

  it('клик по другой категории переключает сетку, режим в адресе остаётся', async () => {
    renderPage('/recipes?view=rail&category=kashi');
    await screen.findByTestId('market-category-rail');
    // В рейке категории уже навигацией — сегмента нет (без дублей).
    expect(screen.queryByTestId('recipe-category-segment')).toBeNull();

    cleanup();
    renderPage('/recipes?category=kashi');
    const chip = await screen.findByTestId('recipe-cat-chip-soups');
    expect(chip.getAttribute('href')).toBe('/recipes?view=tiles&category=soups');
    fireEvent.click(chip);
    await screen.findByTestId('dish-card-r3');
    // Сетка категории (а не «все блюда»): в супах только r3.
    await waitFor(() => expect(screen.queryByTestId('dish-card-r1')).toBeNull());
    expect(screen.getByTestId('recipe-cat-chip-soups').getAttribute('aria-selected')).toBe('true');
  });

  it('в «списке» сегмент — фильтр общего каталога, счётчик «Все» = весь каталог', async () => {
    renderPage('/recipes?view=list');
    await screen.findByTestId('recipe-category-segment');
    expect(screen.getByTestId('recipe-cat-chip-all').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('recipe-cat-chip-kashi').getAttribute('href')).toBe('/recipes?view=tiles&category=kashi');
    expect(screen.getAllByTestId(/^dish-card-r/)).toHaveLength(3);
  });

  it('пока идёт поиск, сегмент скрыт: поиск ищет по всему каталогу', async () => {
    renderPage('/recipes?q=борщ');
    await screen.findByTestId('dish-card-r3');
    expect(screen.queryByTestId('recipe-category-segment')).toBeNull();
  });
});

/**
 * k1736 (S3, часть 2): мобильная шапка. m-recipes.html: .topbar с ссылкой-иконкой
 * сетки 2×2 (aria-label «Категории») и «＋»; m-recipes-market добавляет .rm-top-switch.
 * В приложении шапка одна — ссылка и переключатель стоят рядом, как в .rm-top-switch.
 */
describe('витрина «Блюда»: мобильная шапка — «Категории» и режимы', () => {
  it('ссылка «Категории» ведёт в «Все категории» и есть рядом с переключателем вида', async () => {
    renderPage('/recipes?category=kashi', undefined, 'mobile');
    const head = await screen.findByTestId('recipes-page-head');
    const link = screen.getByTestId('recipes-categories-link');
    expect(head.contains(link)).toBe(true);
    expect(link.getAttribute('aria-label')).toBe('Категории');
    expect(link.getAttribute('href')).toBe('/recipes');
    // Иконный вид макета: в шапке оба контрола рядом (view-switch остаётся иконным).
    expect(head.querySelector('[data-testid="market-view-switch-mobile"]')).toBeTruthy();

    fireEvent.click(link);
    // k1842: полный прогон идёт в несколько воркеров, и рендер после клика по ссылке
    // (навигация React Router) под нагрузкой выходит за дефолтные 1000 мс findBy*.
    // Явный бюджет ждём ТОЛЬКО здесь (в изоляции файл 24/24 зелёный): настоящий
    // регресс элемента по-прежнему упадёт по таймауту, просто позже.
    await screen.findByTestId('recipe-category-kashi', {}, { timeout: 4000 });
    expect(screen.queryByTestId('recipe-category-screen-kashi')).toBeNull();
  });

  it('на телефоне сегмент — лента (.seg--scroll) и фильтрует блюда', async () => {
    renderPage('/recipes?category=kashi', undefined, 'mobile');
    const segment = await screen.findByTestId('recipe-category-segment');
    expect(segment.className).toContain('seg--scroll');
    fireEvent.click(screen.getByTestId('recipe-cat-chip-soups'));
    await screen.findByTestId('dish-card-r3');
    expect(screen.queryByTestId('dish-card-r1')).toBeNull();
  });
});

/** k1691 срез 3: витрина через настоящий хук страницы — категории → категория → карточка. */
describe('витрина «Блюда»: категории → сетка блюд', () => {
  it('главная витрина: плитки категорий со счётчиками и пустая категория', async () => {
    renderPage();
    await screen.findByTestId('recipe-category-kashi');
    expect(screen.getByTestId('recipe-category-kashi').textContent).toContain('Каши');
    expect(screen.getByTestId('recipe-category-count-kashi').textContent).toBe('2 блюда');
    expect(screen.getByTestId('recipe-category-count-deserty').textContent).toBe('Пока пусто');
    expect(screen.getByTestId('recipe-categories-summary').textContent).toBe('3 категории · 3 блюда');
  });

  it('deep-link ?category=kashi открывает сетку категории с карточками', async () => {
    renderPage('/recipes?category=kashi');
    await screen.findByTestId('dish-card-r1');
    expect(screen.getAllByTestId(/^dish-card-r/)).toHaveLength(2);
    expect(screen.queryByTestId('dish-card-r3')).toBeNull();
    expect(screen.getByTestId('dish-card-r1').textContent).toContain('каши · 10 мин · 1 продукт');
  });

  it('поиск на витрине находит блюдо по названию', async () => {
    renderPage();
    await screen.findByTestId('recipe-category-kashi');
    fireEvent.change(screen.getByLabelText('Найти блюдо'), { target: { value: 'борщ' } });
    await screen.findByTestId('dish-card-r3');
    expect(screen.queryByTestId('dish-card-r1')).toBeNull();
  });

  it('сортировка внутри категории переставляет карточки', async () => {
    renderPage('/recipes?category=kashi&sort=name');
    await screen.findByTestId('dish-grid');
    const ids = screen.getAllByTestId(/^dish-card-r/).map((el) => el.getAttribute('data-testid'));
    expect(ids).toEqual(['dish-card-r2', 'dish-card-r1']);
  });

  it('пустая категория: «Пока пусто», а не поломанная сетка', async () => {
    renderPage('/recipes?category=deserty');
    await screen.findByTestId('dish-grid-empty');
    expect(screen.getByTestId('dish-grid-empty').textContent).toContain('Пока пусто');
  });

  it('выбор в двух категориях → панель «Выбрано 2» → лист → отправка :batch', async () => {
    const trips = [{
      id: 't37', userId: 'u1', name: 'AGENT TEST — полигон', startDate: '2026-12-01',
      endDate: '2026-12-02', defaultPeople: 2,
      days: [{ id: 'd112', tripId: 't37', dayDate: '2026-12-01', meals: [] }],
    }];
    (api.get as unknown as { mockImplementation: (f: (path: string) => unknown) => void })
      .mockImplementation((path: string) => {
        if (path === '/auth/me') return Promise.resolve({ role: 'USER' });
        if (path === '/recipe-categories') return Promise.resolve(categories);
        if (path === '/trips') return Promise.resolve(trips);
        return Promise.resolve({ content: [], totalElements: 0 });
      });
    const post = api.post as unknown as { mockResolvedValue: (v: unknown) => void; mock: { calls: unknown[][] } };
    post.mockResolvedValue([{ id: 'm1', recipeId: 'r1' }, { id: 'm2', recipeId: 'r3' }]);

    renderPage('/recipes?category=kashi');
    fireEvent.click(await screen.findByTestId('dish-select-r1'));
    expect(screen.getByTestId('recipe-basket-count').textContent).toBe('Выбрано 1 блюдо');

    // Переход в другую категорию выбор НЕ сбрасывает.
    fireEvent.click(screen.getByTestId('recipe-category-back'));
    fireEvent.click(await screen.findByTestId('recipe-category-soups'));
    fireEvent.click(await screen.findByTestId('dish-select-r3'));
    expect(screen.getByTestId('recipe-basket-count').textContent).toBe('Выбрано 2 блюда');

    fireEvent.click(screen.getByTestId('recipe-basket-go'));
    fireEvent.click(await screen.findByTestId('recipe-target-trip-t37'));
    fireEvent.click(await screen.findByTestId('recipe-target-day-d112'));
    fireEvent.click(await screen.findByTestId('recipe-target-meal-LUNCH'));
    fireEvent.click(screen.getByTestId('recipe-target-confirm'));

    await waitFor(() => expect(post.mock.calls.length).toBe(1));
    const [path, body, options] = post.mock.calls[0] as [string, Record<string, unknown>, { headers: Record<string, string> }];
    expect(path).toBe('/trips/t37/days/d112/meals:batch');
    expect(body).toEqual({ mealType: 'LUNCH', recipeIds: ['r1', 'r3'] });
    expect(options.headers['Idempotency-Key']).toMatch(/^rm-batch-/);

    // Успех: лист закрыт, корзина пуста.
    await waitFor(() => expect(screen.queryByTestId('recipe-target-sheet')).toBeNull());
    expect(screen.getByTestId('recipe-basket').hasAttribute('hidden')).toBe(true);
  });

  it('«Сбросить» очищает выбор и возвращает подсказку в aria-live', async () => {
    renderPage('/recipes?category=kashi');
    fireEvent.click(await screen.findByTestId('dish-select-r2'));
    expect(screen.getByTestId('dish-select-r2').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('recipe-basket-clear'));
    expect(screen.getByTestId('dish-select-r2').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId('recipe-basket').hasAttribute('hidden')).toBe(true);
    expect(screen.getByTestId('recipe-basket-live').textContent).toContain('Выберите');
  });

  it('офлайн: походы из локальной копии, отправка уходит в очередь и выбор очищается', async () => {
    // Копия походов, сделанная в прошлый онлайн-заход.
    cacheTrips([{
      id: 't37', userId: 'u1', name: 'AGENT TEST — полигон', startDate: '2026-12-01',
      endDate: '2026-12-01', defaultPeople: 2,
      days: [{ id: 'd112', tripId: 't37', dayDate: '2026-12-01', meals: [] }],
    }] as never);

    // Сети нет: список походов и отправка падают.
    (api.get as unknown as { mockImplementation: (f: (path: string) => unknown) => void })
      .mockImplementation((path: string) => {
        if (path === '/auth/me') return Promise.resolve({ role: 'USER' });
        if (path === '/recipe-categories') return Promise.resolve(categories);
        if (path === '/trips') return Promise.reject(new TypeError('Failed to fetch'));
        return Promise.resolve({ content: [], totalElements: 0 });
      });
    const post = api.post as unknown as { mockRejectedValue: (v: unknown) => void; mock: { calls: unknown[][] } };
    post.mockRejectedValue(new TypeError('Failed to fetch'));

    renderPage('/recipes?category=kashi');
    fireEvent.click(await screen.findByTestId('dish-select-r1'));
    fireEvent.click(screen.getByTestId('recipe-basket-go'));

    // Лист открылся по копии: поход из кэша, не «Сначала создайте поход».
    fireEvent.click(await screen.findByTestId('recipe-target-trip-t37'));
    expect(screen.queryByTestId('recipe-target-empty-trips')).toBeNull();
    fireEvent.click(await screen.findByTestId('recipe-target-day-d112'));
    fireEvent.click(screen.getByTestId('recipe-target-meal-LUNCH'));
    fireEvent.click(screen.getByTestId('recipe-target-confirm'));

    // Офлайн-ветка: сетевой POST был, но блюдо легло в очередь — успех, а не ошибка.
    await waitFor(() => expect(post.mock.calls.length).toBe(1));
    await waitFor(() => expect(screen.queryByTestId('recipe-target-sheet')).toBeNull());
    expect(screen.queryByTestId('recipe-target-error')).toBeNull();
    expect(screen.getByTestId('recipe-basket').hasAttribute('hidden')).toBe(true);
  });

  it('офлайн без локальной копии: лист говорит «Нет сети», а не «Создайте поход»', async () => {
    localStorage.removeItem('trips-cache-v1');
    (api.get as unknown as { mockImplementation: (f: (path: string) => unknown) => void })
      .mockImplementation((path: string) => {
        if (path === '/auth/me') return Promise.resolve({ role: 'USER' });
        if (path === '/recipe-categories') return Promise.resolve(categories);
        if (path === '/trips') return Promise.reject(new TypeError('Failed to fetch'));
        return Promise.resolve({ content: [], totalElements: 0 });
      });

    renderPage('/recipes?category=kashi');
    fireEvent.click(await screen.findByTestId('dish-select-r1'));
    fireEvent.click(screen.getByTestId('recipe-basket-go'));

    expect(await screen.findByTestId('recipe-target-offline')).toBeTruthy();
    expect(screen.queryByTestId('recipe-target-empty-trips')).toBeNull();
    // Выбор на месте: закрыли лист — блюдо всё ещё в корзине.
    fireEvent.click(screen.getByTestId('recipe-target-cancel'));
    expect(screen.getByTestId('recipe-basket-count').textContent).toBe('Выбрано 1 блюдо');
  });

  it('походов нет — лист честно предлагает создать поход', async () => {
    renderPage('/recipes?category=kashi');
    fireEvent.click(await screen.findByTestId('dish-select-r1'));
    fireEvent.click(screen.getByTestId('recipe-basket-go'));
    expect(await screen.findByTestId('recipe-target-empty-trips')).toBeTruthy();
    expect(screen.getByTestId('recipe-target-create-trip').getAttribute('href')).toBe('/trips');
  });

  it('ошибка каталога без кэша: шапка и «Повторить», повтор перезагружает', async () => {
    mockGetRecipes.mockRejectedValue(new Error('Сеть недоступна'));
    renderPage();
    await screen.findByTestId('recipes-error');
    expect(screen.getByTestId('recipes-error').textContent).toContain('Не удалось загрузить рецепты');
    mockGetRecipes.mockResolvedValue(recipes);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    await waitFor(() => expect(screen.queryByTestId('recipes-error')).toBeNull());
    await screen.findByTestId('recipe-category-kashi');
  });
});