/// <reference types="vitest/globals" />
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { describe, it, expect, afterEach } from 'vitest';

import { RecipeThumbnail } from './RecipeThumbnail';

afterEach(() => cleanup());

describe('RecipeThumbnail (k694)', () => {
  it('показывает картинку по imageUrl', () => {
    render(<RecipeThumbnail imageUrl="https://x/i.jpg" name="Плов" />);
    expect(screen.getByTestId('recipe-image')).toHaveAttribute('src', 'https://x/i.jpg');
  });
  it('битая картинка заменяется инициалами, без битого img', () => {
    render(<RecipeThumbnail imageUrl="https://x/broken.jpg" name="Плов с курицей" />);
    fireEvent.error(screen.getByTestId('recipe-image'));
    expect(screen.queryByTestId('recipe-image')).toBeNull();
    expect(screen.getByTestId('recipe-image-fallback')).toHaveTextContent('ПС');
  });
});
