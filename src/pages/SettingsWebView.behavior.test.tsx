/// <reference types="vitest/globals" />
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type TestUser = {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role?: string;
};

const mocks = vi.hoisted(() => ({
  mobile: false,
  online: true,
  user: null as null | TestUser,
  loading: false,
  profileError: false,
  refresh: vi.fn(),
  logout: vi.fn(),
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
  showSuccess: vi.fn(),
  showError: vi.fn(),
  sync: { syncing: false, pending: 0, lastFailed: 0 },
  forceSync: vi.fn(),
  confirm: vi.fn(),
  productsClear: vi.fn(),
  productsCount: vi.fn(),
  recipesClear: vi.fn(),
  recipesCount: vi.fn(),
}));

vi.mock('../components/FilterSheet', () => ({
  useIsMobile: () => mocks.mobile,
}));

vi.mock('../components/AuthProvider', () => ({
  useAuth: () => ({
    user: mocks.user,
    loading: mocks.loading,
    profileError: mocks.profileError,
    logout: mocks.logout,
    refresh: mocks.refresh,
  }),
}));

vi.mock('../hooks/useOffline', () => ({
  useOffline: () => ({ online: mocks.online, offlineMode: false }),
}));

vi.mock('../api/userProfile', () => ({
  updateProfile: mocks.updateProfile,
  changePassword: mocks.changePassword,
}));

vi.mock('../components/ToastProvider', () => ({
  useToast: () => ({
    showSuccess: mocks.showSuccess,
    showError: mocks.showError,
    showInfo: vi.fn(),
    removeToast: vi.fn(),
  }),
}));

vi.mock('../sync/SyncManager', () => ({
  syncManager: {
    getState: () => mocks.sync,
    subscribe: () => () => {},
    refreshPending: vi.fn(),
    forceSync: mocks.forceSync,
  },
}));

vi.mock('../db/indexedDb', () => ({
  db: {
    products: { clear: mocks.productsClear, count: mocks.productsCount },
    recipes: { clear: mocks.recipesClear, count: mocks.recipesCount },
  },
}));

vi.mock('../components/ConfirmDialog', () => ({
  useConfirm: () => ({ confirm: mocks.confirm, dialog: null }),
}));

import { resetSyncSettings } from '../sync/syncSettings';

import SettingsPage from './SettingsPage';

function renderSettings() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <SettingsPage />
    </MemoryRouter>,
  );
}

function nameField(): HTMLInputElement {
  return screen.getByTestId('settings-name') as HTMLInputElement;
}

function changeName(value: string) {
  const input = nameField();
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

function openPassword() {
  fireEvent.click(screen.getByTestId('settings-change-password'));
}

function fillPassword(values: { current: string; next: string; repeat: string }) {
  fireEvent.change(screen.getByTestId('settings-password-current'), { target: { value: values.current } });
  fireEvent.change(screen.getByTestId('settings-password-next'), { target: { value: values.next } });
  fireEvent.change(screen.getByTestId('settings-password-repeat'), { target: { value: values.repeat } });
}

function submitPassword() {
  const form = screen.getByTestId('settings-password-submit').closest('form');
  if (!form) throw new Error('форма смены пароля не найдена');
  fireEvent.submit(form);
}

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
  resetSyncSettings();

  mocks.mobile = false;
  mocks.online = true;
  mocks.user = { id: 'u1', email: 'ivan@example.com', firstName: 'Иван', lastName: 'Петров', role: 'USER' };
  mocks.loading = false;
  mocks.profileError = false;
  mocks.sync.syncing = false;
  mocks.sync.pending = 0;
  mocks.sync.lastFailed = 0;

  mocks.refresh.mockReset();
  mocks.logout.mockReset();
  mocks.updateProfile.mockReset();
  mocks.updateProfile.mockResolvedValue({ id: 'u1', email: 'ivan@example.com', firstName: 'Иван', lastName: 'Петров', role: 'USER' });
  mocks.changePassword.mockReset();
  mocks.changePassword.mockResolvedValue(undefined);
  mocks.showSuccess.mockReset();
  mocks.showError.mockReset();
  mocks.forceSync.mockReset();
  mocks.forceSync.mockResolvedValue({ sent: 0, failed: 0, skipped: false });
  mocks.confirm.mockReset();
  mocks.confirm.mockResolvedValue(true);
  mocks.productsClear.mockReset();
  mocks.productsClear.mockResolvedValue(undefined);
  mocks.productsCount.mockReset();
  mocks.productsCount.mockResolvedValue(0);
  mocks.recipesClear.mockReset();
  mocks.recipesClear.mockResolvedValue(undefined);
  mocks.recipesCount.mockReset();
  mocks.recipesCount.mockResolvedValue(0);
});

describe('экран настроек: имя профиля (веб)', () => {
  it('отправляет PATCH /users/me с разбиением «первое слово — имя, остальное — фамилия»', async () => {
    renderSettings();

    changeName("Анна-Мария О'Коннор Сидорова");

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledWith({
      firstName: 'Анна-Мария',
      lastName: "О'Коннор Сидорова",
    }));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
    expect(mocks.showSuccess).toHaveBeenCalledWith('Имя сохранено');
  });

  it('одно слово уходит только как firstName', async () => {
    renderSettings();

    changeName('Иван');

    await waitFor(() => expect(mocks.updateProfile).toHaveBeenCalledWith({
      firstName: 'Иван',
      lastName: undefined,
    }));
  });

  it('пустое имя не уходит на сервер', async () => {
    renderSettings();

    changeName('   ');

    expect(await screen.findByTestId('settings-name-error')).toHaveTextContent('Имя не может быть пустым');
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });

  it('400 сервера показывается под полем', async () => {
    mocks.updateProfile.mockRejectedValue({
      status: 400,
      detail: 'Имя: только буквы, пробел, дефис и апостроф',
    });
    renderSettings();

    changeName('Иван 123');

    expect(await screen.findByTestId('settings-name-error'))
      .toHaveTextContent('Имя: только буквы, пробел, дефис и апостроф');
  });

  it('сетевая ошибка переводится в человеческий текст', async () => {
    mocks.updateProfile.mockRejectedValue({ message: 'Failed to fetch' });
    renderSettings();

    changeName('Иван');

    expect(await screen.findByTestId('settings-name-error'))
      .toHaveTextContent('Нет связи с сервером. Проверьте интернет и повторите.');
  });

  it('офлайн: имя не отправляется, показана причина', async () => {
    mocks.online = false;
    renderSettings();

    changeName('Иван');

    expect(await screen.findByTestId('settings-name-error'))
      .toHaveTextContent('Нет сети: профиль можно только читать из кэша');
    expect(mocks.updateProfile).not.toHaveBeenCalled();
  });
});

describe('экран настроек: смена пароля', () => {
  it('веб: успешная смена уходит в POST /users/me/password, закрывает форму и сбрасывает поля', async () => {
    renderSettings();
    openPassword();
    fillPassword({ current: 'old-pass', next: 'new-pass-123', repeat: 'new-pass-123' });

    submitPassword();

    await waitFor(() => expect(mocks.changePassword).toHaveBeenCalledWith('old-pass', 'new-pass-123'));
    await waitFor(() => expect(screen.queryByTestId('settings-password-current')).not.toBeInTheDocument());
    expect(mocks.showSuccess).toHaveBeenCalledWith('Пароль изменён');
  });

  it('веб: короткий новый пароль не уходит на сервер', async () => {
    renderSettings();
    openPassword();
    fillPassword({ current: 'old-pass', next: 'short', repeat: 'short' });

    submitPassword();

    expect(screen.getByTestId('settings-password-error')).toHaveTextContent('Пароль: не короче 8 символов');
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it('веб: несовпадение паролей не уходит на сервер', async () => {
    renderSettings();
    openPassword();
    fillPassword({ current: 'old-pass', next: 'new-pass-123', repeat: 'new-pass-124' });

    submitPassword();

    expect(screen.getByTestId('settings-password-error')).toHaveTextContent('Пароли не совпадают');
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it('веб: 401 сервера → «Неверный текущий пароль»', async () => {
    mocks.changePassword.mockRejectedValue({ status: 401, detail: 'Bad credentials' });
    renderSettings();
    openPassword();
    fillPassword({ current: 'wrong-pass', next: 'new-pass-123', repeat: 'new-pass-123' });

    submitPassword();

    await waitFor(() => expect(screen.getByTestId('settings-password-error'))
      .toHaveTextContent('Неверный текущий пароль'));
  });

  it('веб: 400 сервера показывает detail', async () => {
    mocks.changePassword.mockRejectedValue({ status: 400, detail: 'Пароль слишком простой' });
    renderSettings();
    openPassword();
    fillPassword({ current: 'old-pass', next: 'new-pass-123', repeat: 'new-pass-123' });

    submitPassword();

    await waitFor(() => expect(screen.getByTestId('settings-password-error'))
      .toHaveTextContent('Пароль слишком простой'));
  });

  it('веб: офлайн не отправляет пароль', async () => {
    mocks.online = false;
    renderSettings();
    openPassword();
    fillPassword({ current: 'old-pass', next: 'new-pass-123', repeat: 'new-pass-123' });

    submitPassword();

    expect(screen.getByTestId('settings-password-error'))
      .toHaveTextContent('Нет сети: смена пароля недоступна офлайн');
    expect(mocks.changePassword).not.toHaveBeenCalled();
  });

  it('мобайл: смена пароля в листе', async () => {
    mocks.mobile = true;
    renderSettings();
    openPassword();
    expect(screen.getByTestId('settings-password-sheet')).toBeInTheDocument();
    fillPassword({ current: 'old-pass', next: 'new-pass-123', repeat: 'new-pass-123' });

    submitPassword();

    await waitFor(() => expect(mocks.changePassword).toHaveBeenCalledWith('old-pass', 'new-pass-123'));
    await waitFor(() => expect(screen.queryByTestId('settings-password-sheet')).not.toBeInTheDocument());
  });
});

describe('экран настроек: тема и единицы', () => {
  it('веб: тема применяется сразу и сохраняется', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-look'));

    fireEvent.click(screen.getByTestId('settings-theme-light'));

    expect(localStorage.getItem('pv-theme')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(screen.getByTestId('settings-theme-light')).toHaveAttribute('aria-pressed', 'true');
    expect(mocks.showSuccess).toHaveBeenCalledWith('Тема: Светлая');
  });

  it('веб: единица по умолчанию сохраняется', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-units'));

    fireEvent.click(screen.getByTestId('settings-unit-L'));

    expect(localStorage.getItem('pv-settings-unit')).toBe('L');
    expect(screen.getByTestId('settings-unit-L')).toHaveAttribute('aria-pressed', 'true');
  });

  it('мобайл: тема и единица сохраняются из мобильных секций', async () => {
    mocks.mobile = true;
    renderSettings();
    await waitFor(() => expect(screen.getByTestId('settings-cache-meta')).toHaveTextContent('0 блюд'));

    fireEvent.click(screen.getByTestId('settings-theme-auto'));
    fireEvent.click(screen.getByTestId('settings-unit-PCS'));

    expect(localStorage.getItem('pv-theme')).toBe('auto');
    expect(localStorage.getItem('pv-settings-unit')).toBe('PCS');
    expect(screen.getByTestId('settings-theme-auto')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('settings-unit-PCS')).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('экран настроек: состояния', () => {
  it('веб: loading показывает загрузку профиля', () => {
    mocks.loading = true;
    renderSettings();

    expect(screen.getByText('Загружаем профиль…')).toBeInTheDocument();
  });

  it('веб: ошибка профиля показывается плашкой', () => {
    mocks.profileError = true;
    renderSettings();

    expect(screen.getByTestId('settings-profile-error'))
      .toHaveTextContent('Не удалось обновить профиль с сервера — показаны сохранённые данные.');
  });

  it('веб: пустой профиль показывает заглушки, а не падает', () => {
    mocks.user = null;
    renderSettings();

    expect(nameField()).toHaveValue('');
    expect(screen.getByTestId('settings-email')).toHaveTextContent('—');
  });

  it('мобайл: loading и пустой профиль', async () => {
    mocks.mobile = true;
    mocks.loading = true;
    const view = renderSettings();
    expect(screen.getByTestId('settings-name')).toHaveTextContent('…');
    await waitFor(() => expect(screen.getByTestId('settings-cache-meta')).toHaveTextContent('0 блюд'));
    view.unmount();

    mocks.loading = false;
    mocks.user = null;
    renderSettings();
    expect(screen.getByTestId('settings-name')).toHaveTextContent('—');
    await waitFor(() => expect(screen.getByTestId('settings-cache-meta')).toHaveTextContent('0 блюд'));
  });
});

describe('экран настроек: разметка веб и мобайл', () => {
  it('веб: навигация по разделам и редактируемое имя', () => {
    renderSettings();

    const nav = screen.getByRole('tablist', { name: 'Разделы настроек' });
    expect(within(nav).getAllByRole('tab')).toHaveLength(4);
    expect(nameField().tagName).toBe('INPUT');
    expect(screen.queryByTestId('m-settings')).not.toBeInTheDocument();
  });

  it('мобайл: своя оболочка, без веб-навигации, имя только для чтения', async () => {
    mocks.mobile = true;
    renderSettings();
    await waitFor(() => expect(screen.getByTestId('settings-cache-meta')).toHaveTextContent('0 блюд'));

    expect(screen.getByTestId('m-settings')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Настройки' })).toBeInTheDocument();
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument();
    expect(screen.getByTestId('settings-name').tagName).toBe('SPAN');
  });
});

describe('экран настроек: офлайн и данные', () => {
  it('веб: очередь ведёт на /sync, кнопка синхронизирует и показывает число отправленных', async () => {
    mocks.sync.pending = 4;
    mocks.forceSync.mockResolvedValue({ sent: 2, failed: 0, skipped: false });
    renderSettings();

    fireEvent.click(screen.getByTestId('settings-nav-offline'));

    expect(screen.getByTestId('settings-sync-queue')).toHaveAttribute('href', '/sync');
    expect(screen.getByTestId('settings-sync-state')).toHaveTextContent('4 ждут отправки');
    expect(screen.getByTestId('settings-online-badge')).toHaveTextContent('ок');

    fireEvent.click(screen.getByTestId('settings-sync'));

    await waitFor(() => expect(mocks.forceSync).toHaveBeenCalledTimes(1));
    expect(mocks.showSuccess).toHaveBeenCalledWith('Синхронизировано: 2');
  });

  it('веб: офлайн кнопка синхронизации не запускает forceSync', async () => {
    mocks.online = false;
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-offline'));

    fireEvent.click(screen.getByTestId('settings-sync'));

    expect(mocks.showError).toHaveBeenCalledWith('Нет сети — синхронизация невозможна');
    expect(mocks.forceSync).not.toHaveBeenCalled();
  });

  it('мобайл: очередь, бейдж, disabled при синке и очистка кэша через подтверждение', async () => {
    mocks.mobile = true;
    mocks.sync.pending = 4;
    mocks.sync.syncing = true;
    renderSettings();

    expect(screen.getByTestId('settings-sync-queue')).toHaveAttribute('href', '/sync');
    expect(screen.getByTestId('settings-sync-state')).toHaveTextContent('4 ждут');
    expect(screen.getByTestId('settings-sync-badge')).toHaveTextContent('4');
    expect(screen.getByTestId('settings-sync')).toBeDisabled();
    await waitFor(() => expect(screen.getByTestId('settings-cache-meta'))
      .toHaveTextContent('0 блюд · 0 продуктов'));

    fireEvent.click(screen.getByTestId('settings-clear-cache'));

    await waitFor(() => expect(mocks.productsClear).toHaveBeenCalledTimes(1));
    expect(mocks.recipesClear).toHaveBeenCalledTimes(1);
    expect(mocks.showSuccess).toHaveBeenCalledWith('Кэш каталога очищен');
  });
});

describe('экран настроек: дефекты k1700', () => {
  it('веб: интервал автосинка сохраняется в localStorage', async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-offline'));

    fireEvent.click(screen.getByRole('combobox', { name: 'Интервал автосинхронизации' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Каждые 15 мин' }));

    expect(JSON.parse(localStorage.getItem('pv.sync.settings') ?? '{}'))
      .toEqual({ enabled: true, intervalMin: 15 });
    expect(screen.getByRole('combobox', { name: 'Интервал автосинхронизации' }))
      .toHaveTextContent('Каждые 15 мин');
  });

  it('мобайл: ошибка профиля показывается плашкой', async () => {
    mocks.mobile = true;
    mocks.profileError = true;
    renderSettings();

    expect(screen.getByTestId('settings-profile-error'))
      .toHaveTextContent('Не удалось обновить профиль с сервера — показаны сохранённые данные.');
    await waitFor(() => expect(screen.getByTestId('settings-cache-meta')).toHaveTextContent('0 блюд'));
  });

  it('веб: пока имя сохраняется, поле имени заблокировано', async () => {
    let resolveSave: (value: unknown) => void = () => {};
    mocks.updateProfile.mockReturnValue(new Promise((resolve) => { resolveSave = resolve; }));
    renderSettings();

    changeName('Иван');

    await waitFor(() => expect(nameField()).toBeDisabled());
    resolveSave({ id: 'u1', email: 'ivan@example.com', firstName: 'Иван', lastName: 'Петров', role: 'USER' });
    await waitFor(() => expect(nameField()).not.toBeDisabled());
  });

  it('веб: кнопка «Синхронизировать» заблокирована, пока идёт forceSync', async () => {
    let resolveSync: (value: unknown) => void = () => {};
    mocks.forceSync.mockReturnValue(new Promise((resolve) => { resolveSync = resolve; }));
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-offline'));

    fireEvent.click(screen.getByTestId('settings-sync'));

    await waitFor(() => expect(screen.getByTestId('settings-sync')).toBeDisabled());
    resolveSync({ sent: 0, failed: 0, skipped: false });
    await waitFor(() => expect(screen.getByTestId('settings-sync')).not.toBeDisabled());
  });

  it('мобайл: сегменты используют aria-pressed, подпись пароля соответствует форме', async () => {
    mocks.mobile = true;
    renderSettings();
    await waitFor(() => expect(screen.getByTestId('settings-cache-meta')).toHaveTextContent('0 блюд'));

    const theme = screen.getByTestId('settings-theme-dark');
    expect(theme).toHaveAttribute('aria-pressed', 'true');
    expect(theme).not.toHaveAttribute('aria-selected');

    expect(screen.getByText('текущий пароль и новый')).toBeInTheDocument();
    expect(screen.queryByText('письмо со ссылкой')).not.toBeInTheDocument();
  });
});
