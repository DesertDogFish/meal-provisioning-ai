/// <reference types="vitest/globals" />
// scope-typecheck собирает временный tsconfig без src/vite-env.d.ts — объявляем типы Vite и Node сами.
/// <reference types="vite/client" />
/// <reference types="node" />

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import StatusBanner from './StatusBanners';

describe('StatusBanners — общий слой вне потока (k3654)', () => {
  it('рендерит плашку в слой статусов, а не в разметку страницы', () => {
    const { container } = render(<StatusBanner><div data-testid="probe">x</div></StatusBanner>);

    const probe = screen.getByTestId('probe');
    expect(container.contains(probe)).toBe(false);
    expect(document.getElementById('status-banners')?.contains(probe)).toBe(true);
  });

  it('слой один на приложение: две плашки из разных мест складываются в него же', () => {
    render(<>
      <StatusBanner><div data-testid="one">1</div></StatusBanner>
      <StatusBanner><div data-testid="two">2</div></StatusBanner>
    </>);

    const host = document.getElementById('status-banners')!;
    expect(host.contains(screen.getByTestId('one'))).toBe(true);
    expect(host.contains(screen.getByTestId('two'))).toBe(true);
    expect(document.querySelectorAll('#status-banners')).toHaveLength(1);
  });

  it('CSS слоя: фиксированный, не перехватывает тапы, учитывает safe-area снизу', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/components/StatusBanners.css'), 'utf8');
    expect(css).toContain('position: fixed');
    // Слой прозрачен для нажатий: кликабельны только кнопки/ссылки плашек.
    expect(css).toMatch(/\.status-banners\s*\{[^}]*pointer-events: none/);
    expect(css).toMatch(/\.status-banners button[\s\S]*?pointer-events: auto/);
    expect(css).toContain('env(safe-area-inset-bottom');
  });
});
