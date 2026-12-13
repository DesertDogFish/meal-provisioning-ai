/**
 * BL-66 + k2473: страница «Страница не найдена» — видимый 404-фидбек и рабочий выход.
 * Проверяем ровно контракт карточки и переноса:
 *  - сохранены data-testid="not-found-page" и data-testid="not-found-cta" (на них e2e);
 *  - CTA ведёт на /trips, «Вернуться назад» возвращает на предыдущий экран;
 *  - в чипе адреса РЕАЛЬНЫЙ путь из useLocation (в макете он статичный);
 *  - веб и мобильная ветки различаются (matchMedia): у мобильной нет «Часто нужно»;
 *  - холодный старт (location.key === 'default') по-прежнему уводит на /trips.
 */
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';

import NotFoundPage from './NotFoundPage';

/** `useIsMobile` читает matchMedia: подменяем под нужную ширину. */
function stubViewport(mobile: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: mobile && query.includes('max-width'),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }));
}

function renderAt(
  initialEntries: (string | { pathname: string; search?: string; key?: string })[] = [{ pathname: '/ololo', key: 'in-session' }],
  initialIndex = 0,
) {
  return render(
    <MemoryRouter initialEntries={initialEntries} initialIndex={initialIndex}>
      <Routes>
        <Route path="/trips" element={<div data-testid="trips-stub">Походы</div>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('NotFoundPage — веб-версия (k2473)', () => {
  beforeEach(() => stubViewport(false));

  it('рисует макет: контурная 404, чип ошибки, заголовок и «Часто нужно»', () => {
    renderAt();
    expect(screen.getByTestId('not-found-page')).toBeTruthy();
    expect(screen.getByText('404')).toBeTruthy();
    expect(screen.getByText('Ошибка 404')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Такой страницы нет' })).toBeTruthy();
    expect(screen.getByText('Часто нужно')).toBeTruthy();
  });

  it('в чипе адреса реальный путь из useLocation, а не статичный из макета', () => {
    renderAt([{ pathname: '/trips/osen-2026/plan', search: '?tab=wrong', key: 'in-session' }]);
    expect(screen.getByTitle('Адрес, по которому пришли').textContent).toContain('/trips/osen-2026/plan?tab=wrong');
  });

  it('CTA «К списку походов» ведёт на канон /trips', () => {
    renderAt();
    fireEvent.click(screen.getByTestId('not-found-cta'));
    expect(screen.getByTestId('trips-stub')).toBeTruthy();
  });

  it('«Вернуться назад» возвращает на предыдущий экран', () => {
    renderAt(['/trips', '/ololo'], 1);
    fireEvent.click(screen.getByTestId('not-found-back'));
    expect(screen.getByTestId('trips-stub')).toBeTruthy();
  });

  it('рендерится на любом неизвестном вложенном маршруте', () => {
    renderAt([{ pathname: '/trips/t1/whatever/ololo', key: 'in-session' }]);
    expect(screen.getByTestId('not-found-page')).toBeTruthy();
  });
});

describe('NotFoundPage — мобильная версия (k2473)', () => {
  beforeEach(() => stubViewport(true));

  it('без топбара и без «Часто нужно»: навигацию держит док', () => {
    renderAt();
    expect(screen.getByTestId('not-found-page')).toBeTruthy();
    expect(screen.getByText('Ошибка 404')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Такой страницы нет' })).toBeTruthy();
    expect(screen.queryByText('Часто нужно')).toBeNull();
    expect(screen.getByTestId('not-found-cta').textContent).toBe('К походам');
  });

  it('CTA ведёт на /trips, «назад» возвращает на предыдущий экран', () => {
    renderAt(['/trips', '/ololo'], 1);
    fireEvent.click(screen.getByTestId('not-found-cta'));
    expect(screen.getByTestId('trips-stub')).toBeTruthy();
  });

  it('«Вернуться назад» работает и в мобильной ветке', () => {
    renderAt(['/trips', '/ololo'], 1);
    fireEvent.click(screen.getByTestId('not-found-back'));
    expect(screen.getByTestId('trips-stub')).toBeTruthy();
  });
});

describe('NotFoundPage — холодный старт (UX-список владельца п.17)', () => {
  it('после рестарта неизвестный URL сразу уводит на /trips', async () => {
    stubViewport(false);
    renderAt(['/undefined']);
    expect(await screen.findByTestId('trips-stub')).toBeTruthy();
  });
});
