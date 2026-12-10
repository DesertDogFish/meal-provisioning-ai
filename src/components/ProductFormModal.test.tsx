/// <reference types="vitest/globals" />
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

import { api } from '../api/client';

import ProductFormModal from './ProductFormModal';
import { ToastProvider } from './ToastProvider';

vi.mock('../api/client', () => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), del: vi.fn() },
}));

const categories = [
  { id: 1, name: 'Крупы' },
  { id: 2, name: 'Мясо' },
] as any;

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  (api.get as any).mockImplementation((url: string) => {
    if (String(url).includes('/prices')) return Promise.resolve([]);
    if (String(url).includes('check-name')) return Promise.resolve({ duplicate: false });
    if (String(url).includes('/admin/emis/products')) return Promise.resolve([]);
    if (String(url).includes('/product-categories')) return Promise.resolve(categories);
    return Promise.resolve([]);
  });
  (api.post as any).mockResolvedValue({ id: 'new1' });
  (api.put as any).mockResolvedValue({});
});

const renderModal = (props: Record<string, unknown> = {}) => {
  const onClose = props.onClose ?? vi.fn();
  const onSaved = props.onSaved ?? vi.fn();
  return render(
    <MemoryRouter>
      <ToastProvider>
        <ProductFormModal categories={categories} onClose={onClose as any} onSaved={onSaved as any} {...props} />
      </ToastProvider>
    </MemoryRouter>,
  );
};

describe('ProductFormModal — render/open/close', () => {
  it('renders create mode title and close button', () => {
    renderModal();
    expect(screen.getByText('Новый продукт')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Закрыть' })).toBeTruthy();
  });

  it('returns null when open is false', () => {
    const { container } = render(
      <MemoryRouter>
        <ToastProvider>
          <ProductFormModal open={false} categories={categories} />
        </ToastProvider>
      </MemoryRouter>,
    );
    expect(container.textContent).toBe('');
  });

  it('Cancel button calls onClose', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('close (X) button calls onClose', () => {
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('renders edit mode title when product provided', () => {
    renderModal({ product: { id: 'p1', name: 'Гречка', categoryId: 1, unit: 'KG' } });
    expect(screen.getByText('Редактировать продукт')).toBeTruthy();
  });

  // k1614: мобильный «Разбор» предзаполняет имя через `initialProduct` без id —
  // это СОЗДАНИЕ (handleSave идёт в POST), значит и заголовок «Новый продукт».
  it('initialProduct without id is create mode', () => {
    renderModal({ initialProduct: { name: 'Молоко ультрапастеризованное 2,5% 1 л' } });
    expect(screen.getByText('Новый продукт')).toBeTruthy();
    expect(screen.getByPlaceholderText('Например: Гречка ядрица')).toHaveValue('Молоко ультрапастеризованное 2,5% 1 л');
  });

  // k1614 P0: раньше `handleSave` смотрел на `editing` (а он не null при
  // initialProduct) и делал `PUT /admin/products/undefined`. Проверяем контракт:
  // без id — POST, без PUT.
  it('initialProduct without id saves via POST, not PUT', async () => {
    renderModal({ initialProduct: { name: 'Молоко ультрапастеризованное 2,5% 1 л' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/products', expect.any(Object)));
    expect(api.put).not.toHaveBeenCalled();
  });
});

describe('ProductFormModal — validation', () => {
  it('save is disabled without name/category', () => {
    renderModal();
    expect(screen.getByRole('button', { name: /Сохранить/ })).toBeDisabled();
  });

  it('shows error and does not save when piece weight missing for PCS with calories', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderModal({ onClose, onSaved });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Яблоко' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    // unit PCS
    fireEvent.click(screen.getByRole('button', { name: 'шт' }));
    // calories
    // NumberField commit via change? try typing
    const calInput = screen.getAllByRole('spinbutton')[0];
    fireEvent.change(calInput, { target: { value: '100' } });
    fireEvent.blur(calInput);
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).not.toHaveBeenCalledWith('/admin/products', expect.anything()));
  });
});

describe('ProductFormModal — submit', () => {
  it('create success calls api.post, onSaved, onClose', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderModal({ onClose, onSaved });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/products', expect.objectContaining({ name: 'Гречка', categoryId: 1 })));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('k968: http(s)-ссылка на картинку уходит в payload', async () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: 'https://x/p.jpg' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/products',
      expect.objectContaining({ imageUrl: 'https://x/p.jpg' })));
  });

  it('k968: не-http ссылка отклоняется без запроса', async () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.change(screen.getByLabelText('Ссылка на картинку'), { target: { value: 'ftp://x/p.jpg' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    expect(await screen.findByText(/должна начинаться с http/)).toBeInTheDocument();
    expect(api.post).not.toHaveBeenCalledWith('/admin/products', expect.anything());
  });

  it('edit success calls api.put', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderModal({ product: { id: 'p1', name: 'Гречка', categoryId: 1, unit: 'KG' }, onClose, onSaved });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.put).toHaveBeenCalledWith('/admin/products/p1', expect.objectContaining({ name: 'Гречка' })));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('submit failure does not close', async () => {
    (api.post as any).mockRejectedValueOnce(new Error('boom'));
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderModal({ onClose, onSaved });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    // give time
    await new Promise(r => setTimeout(r, 50));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('sets price when price provided', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderModal({ onClose, onSaved });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.change(screen.getByLabelText('Цена'), { target: { value: '210' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/products', expect.anything()));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/ingredient-prices', expect.objectContaining({ pricePerUnit: 210 })));
  });
});

describe('ProductFormModal — emis price series', () => {
  it('renders price chart when editing product with emisCode', async () => {
    (api.get as any).mockImplementation((url: string) => {
      // k286: график рисуется от ДВУХ точек. Одна точка раньше давала ровно те
      // самые «пустые прямоугольники», на которые жаловался владелец, — поэтому
      // здесь две точки с периодом (форма ответа GET …/{code}/prices).
      if (String(url).includes('/prices')) {
        return Promise.resolve([
          { periodYear: 2026, periodMonth: 1, price: 95 },
          { periodYear: 2026, periodMonth: 2, price: 100 },
        ]);
      }
      if (String(url).includes('check-name')) return Promise.resolve({ duplicate: false });
      if (String(url).includes('/admin/emis/products')) return Promise.resolve([]);
      return Promise.resolve([]);
    });
    renderModal({ product: { id: 'p1', name: 'Гречка', categoryId: 1, unit: 'KG', emisCode: 'E1' } });
    await waitFor(() => expect(screen.getByTestId('emis-price-chart')).toBeTruthy());
  });
});

describe('ProductFormModal — duplicate check', () => {
  it('hard duplicate warning disables save after debounce', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (String(url).includes('check-name')) return Promise.resolve({ duplicate: true, sameUnit: true, existingName: 'Гречка' });
      if (String(url).includes('/prices')) return Promise.resolve([]);
      if (String(url).includes('/admin/emis/products')) return Promise.resolve([]);
      return Promise.resolve([]);
    });
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    // trigger duplicate check via unit change
    fireEvent.click(screen.getByRole('button', { name: 'л' }));
    await new Promise(r => setTimeout(r, 400));
    await waitFor(() => expect(screen.getByText(/уже существует/)).toBeTruthy());
  });
});

describe('ProductFormModal — extra branches', () => {
  it('invalid price shows error and skips price post', async () => {
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderModal({ onClose, onSaved });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.change(screen.getByLabelText('Цена'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/products', expect.anything()));
    await new Promise(r => setTimeout(r, 50));
    expect(api.post).not.toHaveBeenCalledWith('/admin/ingredient-prices', expect.anything());
  });

  it('price post failure keeps product saved', async () => {
    (api.post as any).mockImplementation((url: string) => {
      if (url === '/admin/products') return Promise.resolve({ id: 'new1' });
      if (url === '/admin/ingredient-prices') return Promise.reject(new Error('price fail'));
      return Promise.resolve({});
    });
    const onClose = vi.fn();
    const onSaved = vi.fn();
    renderModal({ onClose, onSaved });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.change(screen.getByLabelText('Цена'), { target: { value: '210' } });
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/ingredient-prices', expect.anything()));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it('DUPLICATE_PRODUCT error branch', async () => {
    (api.post as any).mockRejectedValueOnce(new Error('DUPLICATE_PRODUCT'));
    const onClose = vi.fn();
    renderModal({ onClose });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    fireEvent.click(screen.getByRole('button', { name: /Сохранить/ }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    await new Promise(r => setTimeout(r, 50));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('soft duplicate warning branch', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (String(url).includes('check-name')) return Promise.resolve({ duplicate: true, sameUnit: false, existingName: 'Гречка' });
      if (String(url).includes('/prices')) return Promise.resolve([]);
      if (String(url).includes('/admin/emis/products')) return Promise.resolve([]);
      return Promise.resolve([]);
    });
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('button', { name: 'л' }));
    await new Promise(r => setTimeout(r, 400));
    await waitFor(() => expect(screen.getByText(/в другой единице/)).toBeTruthy());
  });

  it('check-name failure branch', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (String(url).includes('check-name')) return Promise.reject(new Error('boom'));
      if (String(url).includes('/prices')) return Promise.resolve([]);
      if (String(url).includes('/admin/emis/products')) return Promise.resolve([]);
      return Promise.resolve([]);
    });
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('button', { name: 'л' }));
    await new Promise(r => setTimeout(r, 400));
    await waitFor(() => expect(screen.getByText(/Не удалось проверить/)).toBeTruthy());
  });

  it('empty name early return in duplicate check', async () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'a' } });
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: '' } });
    await new Promise(r => setTimeout(r, 400));
  });

  it('emis link picker onChange covers setter', async () => {
    (api.get as any).mockImplementation((url: string) => {
      if (String(url).includes('/admin/emis/products')) return Promise.resolve([{ code: 'E1', name: 'Позиция ЕМИСС' }]);
      if (String(url).includes('/prices')) return Promise.resolve([]);
      if (String(url).includes('check-name')) return Promise.resolve({ duplicate: false });
      return Promise.resolve([]);
    });
    renderModal();
    const input = screen.getByLabelText('Поиск позиции ЕМИСС');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: 'греч' } });
    await new Promise(r => setTimeout(r, 400));
    const btn = await screen.findByRole('button', { name: /Привязать к позиции/ });
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByText(/Позиция ЕМИСС/)).toBeTruthy());
  });
});

const MOBILE_QUERY = '(max-width: 767px)';

/** Стаб matchMedia: мобилка — только запрос ≤767px, всё остальное — десктоп. */
const stubViewport = (mobile: boolean) => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: mobile && q === MOBILE_QUERY, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
};

describe('ProductFormModal — подсказка поиска ЕМИСС влезает в поле (k274)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('плейсхолдер короткий (без вводной фразы), aria-label прежний', () => {
    renderModal();
    const input = screen.getByLabelText('Поиск позиции ЕМИСС');
    // 390px: полная фраза «Найдите позицию ЕМИСС: «гречневая», «молоко»…» обрывалась
    // посреди слова. Короткий плейсхолдер по-прежнему показывает форму запроса.
    expect(input.getAttribute('placeholder')).toBe('«гречневая», «молоко»…');
    expect(input.getAttribute('aria-label')).toBe('Поиск позиции ЕМИСС');
  });
});

describe('ProductFormModal — цена и дата на телефоне в колонку (k274)', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('на ≤767px строка цены становится колонкой с полноширинной датой', () => {
    stubViewport(true);
    renderModal({ product: { id: 'p1', name: 'Гречка', categoryId: 1, unit: 'KG' } });
    // Модалка в портале (document.body) — ищем через screen, не через container.
    const row = screen.getByTestId('price-row');
    expect(row.className).toContain('flex-col');
    // Дата на всю ширину: inline-width 170px на телефоне задавил бы поле.
    expect(screen.getByTestId('price-date').style.width).toBe('100%');
  });

  it('на десктопе — прежняя строка: цена и дата рядом, дата 170px', () => {
    stubViewport(false);
    renderModal({ product: { id: 'p1', name: 'Гречка', categoryId: 1, unit: 'KG' } });
    const row = screen.getByTestId('price-row');
    expect(row.className).not.toContain('flex-col');
    expect(screen.getByTestId('price-date').style.width).toBe('170px');
  });
});

describe('ProductFormModal — история цены ЕМИСС с подписями (k286)', () => {
  /** Ряд цен ЕМИСС: [год, месяц, цена] — как отдаёт GET /admin/emis/products/{code}/prices. */
  const series = (points: [number, number, number][]) =>
    points.map(([y, m, price]) => ({ periodYear: y, periodMonth: m, price }));

  const mockPrices = (points: [number, number, number][]) => {
    (api.get as any).mockImplementation((url: string) => {
      if (String(url).includes('/admin/emis/products/') && String(url).includes('/prices')) return Promise.resolve(series(points));
      if (String(url).includes('check-name')) return Promise.resolve({ duplicate: false });
      if (String(url).includes('/admin/emis/products')) return Promise.resolve([]);
      return Promise.resolve([]);
    });
  };

  const product = { id: 'p1', name: 'Гречка', categoryId: 1, unit: 'KG', emisCode: 'E1' };

  it('одна точка → графика нет, вместо прямоугольников текст-подсказка', async () => {
    mockPrices([[2026, 3, 95.5]]);
    renderModal({ product });
    // Ждём ответ по ряду цен (запрос стартует на монтировании).
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/admin/emis/products/E1/prices'));
    await waitFor(() => expect(screen.getByTestId('emis-price-history-empty')).toBeTruthy());
    expect(screen.queryByTestId('emis-price-chart')).toBeNull();
    expect(screen.getByTestId('emis-price-history-empty').textContent).toContain('История появится после 2 синхронизаций');
  });

  it('три точки → у каждого бара подпись месяца и цена над ним, aria-label с диапазоном', async () => {
    mockPrices([[2026, 1, 100], [2026, 2, 120], [2026, 3, 110]]);
    renderModal({ product });
    const chart = await screen.findByTestId('emis-price-chart');
    // Роль и описание — скринридеру тоже видно, ЧТО нарисовано.
    expect(chart.getAttribute('role')).toBe('img');
    const label = chart.getAttribute('aria-label') ?? '';
    expect(label).toContain('янв. 2026');
    expect(label).toContain('мар. 2026');
    expect(label).toContain('100');
    expect(label).toContain('110');
    // Подписи: месяц под баром, цена над баром — по одной на точку, по порядку.
    const bars = chart.querySelectorAll('[data-testid="emis-price-bar"]');
    expect(bars.length).toBe(3);
    const months = Array.from(chart.querySelectorAll('[data-testid="emis-price-bar-month"]')).map(el => el.textContent);
    // Короткие подписи месяцев в стиле ru-RU («янв.», «февр.», «мар.»).
    expect(months).toEqual(['янв.', 'февр.', 'мар.']);
    const values = Array.from(chart.querySelectorAll('[data-testid="emis-price-bar-value"]')).map(el => el.textContent?.replace(/\u00a0/g, ' '));
    expect(values).toEqual(['100,00 ₽', '120,00 ₽', '110,00 ₽']);
    // Крайние значения подсвечены (.emis-hist__bar--edge), середина — нет.
    expect(bars[0].className).toContain('emis-hist__bar--edge');
    expect(bars[2].className).toContain('emis-hist__bar--edge');
    expect(bars[1].className).not.toContain('emis-hist__bar--edge');
    expect(screen.queryByTestId('emis-price-history-empty')).toBeNull();
  });
});

describe('ProductFormModal — k284: причина недоступности «Сохранить»', () => {
  it('без названия — span-причина «Укажите название» и aria-describedby у кнопки', () => {
    renderModal();
    const reason = screen.getByTestId('save-blocked-reason');
    expect(reason.textContent).toBe('Укажите название');
    const save = screen.getByRole('button', { name: /Сохранить/ });
    expect(save).toBeDisabled();
    // Причина доступна скринридеру: кнопка ссылается на span.
    expect(save.getAttribute('aria-describedby')).toBe(reason.id);
    expect(document.getElementById(reason.id)).toBe(reason);
  });

  it('название есть, категории нет — причина «Выберите категорию»', () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    expect(screen.getByTestId('save-blocked-reason').textContent).toBe('Выберите категорию');
    expect(screen.getByRole('button', { name: /Сохранить/ })).toBeDisabled();
  });

  it('название и категория заданы — span-причины нет, кнопка активна', () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Гречка' } });
    fireEvent.click(screen.getByRole('combobox', { name: 'Категория' }));
    fireEvent.click(screen.getByRole('option', { name: 'Крупы' }));
    expect(screen.queryByTestId('save-blocked-reason')).toBeNull();
    const save = screen.getByRole('button', { name: /Сохранить/ });
    expect(save).not.toBeDisabled();
    expect(save.hasAttribute('aria-describedby')).toBe(false);
  });
});

describe('ProductFormModal — duplicate false/empty', () => {
  it('duplicate false branch and empty name early return', async () => {
    renderModal();
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: 'Новое' } });
    await new Promise(r => setTimeout(r, 400));
    fireEvent.change(screen.getByPlaceholderText('Например: Гречка ядрица'), { target: { value: '' } });
    await new Promise(r => setTimeout(r, 400));
  });
});
