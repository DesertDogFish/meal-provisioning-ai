/// <reference types="vitest/globals" />
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import SettingsPage from './SettingsPage';

// k1687 (R8): общие хелперы тестов SettingsWebView - вынесено из SettingsWebView.behavior.test.tsx.
// Моки модулей остаются в тесте (vi.hoisted работает только в тестовом файле).
export function renderSettings() {
  return render(
    <MemoryRouter initialEntries={['/settings']}>
      <SettingsPage />
    </MemoryRouter>,
  );
}

export function nameField(): HTMLInputElement {
  return screen.getByTestId('settings-name') as HTMLInputElement;
}

export function changeName(value: string) {
  const input = nameField();
  fireEvent.change(input, { target: { value } });
  fireEvent.blur(input);
}

export function openPassword() {
  fireEvent.click(screen.getByTestId('settings-change-password'));
}

export function fillPassword(values: { current: string; next: string; repeat: string }) {
  fireEvent.change(screen.getByTestId('settings-password-current'), { target: { value: values.current } });
  fireEvent.change(screen.getByTestId('settings-password-next'), { target: { value: values.next } });
  fireEvent.change(screen.getByTestId('settings-password-repeat'), { target: { value: values.repeat } });
}

export function submitPassword() {
  const form = screen.getByTestId('settings-password-submit').closest('form');
  if (!form) throw new Error('форма смены пароля не найдена');
  fireEvent.submit(form);
}
