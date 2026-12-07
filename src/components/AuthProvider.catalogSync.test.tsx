import { useEffect } from 'react';
import { act, render, screen, waitFor, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import { api } from '../api/client';
import { clearTokens, getTokens, saveTokens } from '../db/authStorage';
import { db } from '../db/indexedDb';
import { getLocalVersion, syncCatalog } from '../offline/catalogSync';

import { AuthProvider, useAuth } from './AuthProvider';
import OfflineReadinessBanner from './OfflineReadinessBanner';

/**
 * k316: сквозная проверка «вход состоялся → каталог скачан» и «синк упал →
 * повтор из баннера готовности».
 *
 * Почему не моками компонентов: прежние баги (k250 — синк до авторизации;
 * «баннер в вечной загрузке») жили ровно в СТЫКЕ. Здесь настоящий AuthProvider
 * выставляет user после токена, настоящий catalogSync пишет в Dexie, настоящий
 * баннер читает состояние оттуда. Мокать `offline/catalogSync` или `useAuth`
 * здесь значит проверять моки, а не стык.
 *
 * Мокается только сеть (`api.get`) и онлайн-статус.
 */
// onSessionLost нужен самому AuthProvider (подписка на потерю сессии).
vi.mock('../api/client', () => ({
  api: {
    get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn(),
    onSessionLost: vi.fn(() => () => {}),
  },
}));
vi.mock('react-router-dom', () => ({ useLocation: () => ({ pathname: '/trips' }) }));
// Баннер показывает «офлайн» (там и видно плашку и после успеха). Мок, а не
// navigator.onLine: NetworkMonitor замораживает статус на импорте модуля.
vi.mock('../hooks/useOffline', () => ({
  useOffline: () => ({ online: false, offlineMode: true }),
}));

const V1 = '2026-12-05T01:00:00.000000';

const USER = { id: '7', email: 'w@example.com', firstName: 'Влад', lastName: 'Л', role: 'USER' };

const recipe = (id: number) => ({
  id, name: `Блюдо ${id}`, mealType: 'DINNER', baseServings: 2, source: 'MANUAL',
  updatedAt: V1, deletedAt: null, ingredients: [{ ingredientId: 1, amount: 0.2 }],
});
const product = (id: number) => ({
  id, name: `Продукт ${id}`, unit: 'KG', category: 'Крупы', updatedAt: V1, deletedAt: null,
});

/** Сервер отвечает: пользователь есть, каталог полный. */
const serverReady = (version = V1) => {
  (api.get as unknown as ReturnType<typeof vi.fn>).mockImplementation((path: string) => {
    if (path === '/auth/me') return Promise.resolve(USER);
    if (path === '/catalog/version') return Promise.resolve({ version });
    if (path === '/catalog/changes') {
      return Promise.resolve({
        since: null, version, full: true,
        recipes: [recipe(1), recipe(2)], ingredients: [product(10), product(11)],
      });
    }
    return Promise.reject(new Error('unexpected ' + path));
  });
};

/**
 * Пользователь вошёл, но каталог недоступен: сервер/сеть отвалились на
 * /catalog/version. /auth/me при этом отвечает — иначе AuthProvider решил бы,
 * что пользователя нет, и проверять было бы нечего.
 */
const catalogDown = () => {
  (api.get as unknown as ReturnType<typeof vi.fn>).mockImplementation((path: string) => {
    if (path === '/auth/me') return Promise.resolve(USER);
    return Promise.reject(new Error('Failed to fetch'));
  });
};

/**
 * Повторяет CatalogSync из App.tsx: синк стартует на появлении пользователя
 * (и не раньше загрузки сессии). Дублируется здесь намеренно — тест должен
 * ловить регрессию самого контракта «user ⇒ синк», а не импортировать App
 * (там роутер, ленивые чанки и границы ошибок).
 */
function CatalogSyncEffect() {
  const { user, loading } = useAuth();
  const userId = user?.id ?? null;
  useEffect(() => {
    if (loading || userId === null) return;
    void syncCatalog();
  }, [loading, userId]);
  return null;
}

function tree(extra: React.ReactNode = null) {
  return (
    <AuthProvider>
      <CatalogSyncEffect />
      {extra}
    </AuthProvider>
  );
}

beforeEach(async () => {
  vi.clearAllMocks();
  await db.recipes.clear();
  await db.products.clear();
  await db.meta.clear();
  // Кэш токенов/профиля от прошлого теста дал бы «быстрый старт» и лишний /auth/me.
  await clearTokens();
  localStorage.clear();
  // Офлайн: баннер показывается и после успешной загрузки («доступно N блюд»).
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
});

afterEach(() => {
  Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
});

describe('k316 — вход состоялся ⇒ каталог в IndexedDB', () => {
  it('токен → user из /auth/me → в Dexie есть и рецепты, и продукты', async () => {
    // «Вход состоялся»: LoginPage кладёт токены, App получает user.
    localStorage.setItem('accessToken', 'acc');
    localStorage.setItem('refreshToken', 'ref');
    serverReady();

    render(tree());

    await waitFor(async () => expect(await db.recipes.count()).toBe(2));
    expect(await db.products.count()).toBe(2);
    expect((await db.products.get('10'))?.name).toBe('Продукт 10');
    expect(await getLocalVersion()).toBe(V1);
  });

  it('токен только в Dexie (localStorage почищен) — синк всё равно стартует', async () => {
    // Офлайн-вход: AuthProvider поднимает токен из Dexie и лишь потом ставит user.
    await saveTokens('acc', 'ref');
    serverReady();

    render(tree());

    await waitFor(async () => expect(await db.recipes.count()).toBe(2));
    expect(await db.products.count()).toBe(2);
  });

  it('без токена защищённые эндпоинты не дёргаются (нет 401-истории k250)', async () => {
    serverReady();

    render(tree());

    // Гость: AuthProvider не зовёт /auth/me, эффект синка молчит.
    await waitFor(() => expect(api.get).not.toHaveBeenCalled());
    expect(await db.recipes.count()).toBe(0);
  });
});

describe('k316 — синк упал ⇒ повтор из баннера готовности', () => {
  it('сбой сети → «Каталог не загружен» → «Повторить» наполняет Dexie', async () => {
    localStorage.setItem('accessToken', 'acc');
    catalogDown();
    render(tree(<OfflineReadinessBanner />));

    const versionCalls = () => (api.get as unknown as ReturnType<typeof vi.fn>).mock.calls
      .filter((c) => c[0] === '/catalog/version');
    // Синк стартует эффектом после появления user: дожидаемся самой попытки,
    // иначе счётчик запросов читается раньше эффекта (флейк 1/15, 08.12.2026).
    await waitFor(() => expect(versionCalls()).toHaveLength(1));

    // Синк упал: в Dexie пусто, плашка честно говорит об этом и даёт путь.
    const banner = await screen.findByTestId('offline-readiness');
    expect(banner.getAttribute('data-state')).toBe('empty');
    // Офлайн — честная подсказка «откройте приложение при подключении»,
    // без кнопки (нажимать её без сети бессмысленно).
    expect(banner.textContent).toContain('Офлайн-данных нет');
    expect(await db.recipes.count()).toBe(0);
    expect(await getLocalVersion()).toBeNull();

    // Ровно одна попытка без человека: повтор — только по кнопке.
    expect(versionCalls()).toHaveLength(1);

    // Сеть вернулась. Онлайн в этом дереве всегда false (мок useOffline),
    // поэтому кнопка «Повторить» — это прямой вызов update() баннера, а сам
    // клик по кнопке при онлайне проверен в OfflineReadinessBanner.test.tsx.
    serverReady();
    // act: завершение синка обновляет состояние баннера через onCatalogSyncDone.
    await act(async () => { await syncCatalog({ force: true }); });

    expect(await db.recipes.count()).toBe(2);
    expect(await db.products.count()).toBe(2);
    expect(await getLocalVersion()).toBe(V1);
    // Плашка узнала о завершении через onCatalogSyncDone: кэш есть → «готово».
    await waitFor(() => {
      expect(screen.getByTestId('offline-readiness').getAttribute('data-state')).toBe('ready');
    });
  });

  it('онлайн: сбой → «Каталог не загружен» → «Повторить» → данные в Dexie', async () => {
    // Второй сценарий требует онлайна (иначе кнопки нет). useOffline в этом
    // файле замокан офлайн-константой; берём онлайновую версию здесь и
    // возвращаем прежнюю сразу после — мок hoisted, поэтому doMock + resetModules.
    vi.doMock('../hooks/useOffline', () => ({
      useOffline: () => ({ online: true, offlineMode: false }),
    }));
    vi.resetModules();
    try {
      const { default: Banner } = await import('./OfflineReadinessBanner');
      const { AuthProvider: Provider } = await import('./AuthProvider');

      localStorage.setItem('accessToken', 'acc');
      catalogDown();
      render(<Provider><Banner /></Provider>);

      const banner = await screen.findByTestId('offline-readiness');
      expect(banner.textContent).toContain('Каталог не загружен');

      serverReady();
      fireEvent.click(await screen.findByTestId('offline-retry'));

      await waitFor(async () => expect(await db.recipes.count()).toBe(2));
      expect(await db.products.count()).toBe(2);
    } finally {
      // Даже при упавшем expect не оставляем онлайн-мок следующим тестам.
      vi.doUnmock('../hooks/useOffline');
      vi.resetModules();
    }
  });
});

describe('k316 — выход и повторный вход не теряют версию', () => {
  it('выход чистит токены, но версия и каталог остаются; вход докачивает дельту', async () => {
    localStorage.setItem('accessToken', 'acc');
    localStorage.setItem('refreshToken', 'ref');
    await saveTokens('acc', 'ref');
    serverReady();

    render(tree());
    await waitFor(async () => expect(await getLocalVersion()).toBe(V1));
    expect((await getTokens())?.accessToken).toBe('acc');

    // AuthProvider.logout: localStorage чистится, Dexie (каталог + meta) — нет.
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    await waitFor(async () => expect((await getTokens())?.accessToken).toBe('acc'));
    expect(await getLocalVersion()).toBe(V1);
    expect(await db.recipes.count()).toBe(2);

    // Новый вход на том же устройстве: сервер на V2, дельта просится от V1.
    localStorage.setItem('accessToken', 'acc2');
    const get = api.get as unknown as ReturnType<typeof vi.fn>;
    get.mockClear();
    get.mockImplementation((path: string) => {
      if (path === '/catalog/version') return Promise.resolve({ version: 'V2' });
      if (path === '/catalog/changes') {
        return Promise.resolve({ since: V1, version: 'V2', full: false, recipes: [], ingredients: [] });
      }
      return Promise.reject(new Error('unexpected ' + path));
    });

    await syncCatalog();

    const changesArg = get.mock.calls.find((c) => c[0] === '/catalog/changes')?.[1];
    // Полной перекачки нет: since = прежняя версия, хотя токены только что были
    // удалены выходом.
    expect(changesArg).toEqual({ params: { since: V1 } });
    expect(await getLocalVersion()).toBe('V2');
    expect(await db.recipes.count()).toBe(2);
  });
});