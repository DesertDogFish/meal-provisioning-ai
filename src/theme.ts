// Переключатель тем по design-pack (tokens.json → themeSwitch):
// атрибут data-theme на <html>, значения dark|light, дефолт dark,
// персист в localStorage['pv-theme'] в try/catch.
export type Theme = 'dark' | 'light';
export type ThemeChoice = Theme | 'auto';

const STORAGE_KEY = 'pv-theme';

export function getThemeChoice(): ThemeChoice {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark' || v === 'auto') return v;
  } catch {
    /* localStorage недоступен — остаёмся на дефолте */
  }
  return 'dark';
}

/** Системная тема для 'auto' (в тестах/SSR matchMedia может отсутствовать). */
export function resolveTheme(choice: ThemeChoice): Theme {
  if (choice !== 'auto') return choice;
  try {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function getStoredTheme(): Theme {
  return resolveTheme(getThemeChoice());
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

// Вызывается один раз при старте приложения (main.tsx), до отрисовки,
// чтобы не было вспышки неверной темы.
export function initTheme() {
  applyTheme(getStoredTheme());
}

export function setThemeChoice(choice: ThemeChoice) {
  applyTheme(resolveTheme(choice));
  try {
    localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    /* игнорируем: персист — best-effort */
  }
}

export function setTheme(theme: Theme) {
  setThemeChoice(theme);
}
