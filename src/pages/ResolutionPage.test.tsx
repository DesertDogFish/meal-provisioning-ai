import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import ResolutionPage from './ResolutionPage';

// k1699: контейнер при загрузке обязан отдавать состояние ScreenStateView, а не полноэкранный спиннер.
vi.mock('./resolution/useResolutionPage', () => ({ useResolutionPage: () => ({ loading: true }) }));
vi.mock('../components/FilterSheet', () => ({ useIsMobile: () => false }));

describe('ResolutionPage: состояние загрузки (k1699)', () => {
  it('не показывает старый page-loader', () => {
    render(<ResolutionPage />);
    expect(document.querySelector('[data-testid="page-loader"]')).toBeNull();
  });

  it('отдаёт скелетон состояния', () => {
    render(<ResolutionPage />);
    expect(document.querySelector('[data-testid="screen-skeleton"]')).toBeTruthy();
  });
});
