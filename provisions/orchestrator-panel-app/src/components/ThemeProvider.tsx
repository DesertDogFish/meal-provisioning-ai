/* D3 · тема панели: светлая / тёмная / системная. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { PANEL_ROOT_CLASS } from './panelRoot';

export type ThemeChoice = 'light' | 'dark' | 'system';
type ResolvedTheme = 'light' | 'dark';

interface ThemeApi {
  choice: ThemeChoice;
  resolved: ResolvedTheme;
  setChoice: (choice: ThemeChoice) => void;
  cycle: () => void;
}

const ThemeCtx = createContext<ThemeApi | null>(null);
const STORAGE_KEY = 'panel.theme';

function storedChoice(): ThemeChoice {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    /* приватный режим без localStorage */
  }
  return 'light';
}

function systemTheme(): ResolvedTheme {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [choice, setChoice] = useState<ThemeChoice>(storedChoice);
  const [system, setSystem] = useState<ResolvedTheme>(systemTheme);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setSystem(media.matches ? 'dark' : 'light');
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const resolved: ResolvedTheme = choice === 'system' ? system : choice;

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      /* приватный режим без localStorage */
    }
  }, [choice]);

  const api = useMemo<ThemeApi>(
    () => ({
      choice,
      resolved,
      setChoice,
      cycle: () => setChoice(choice === 'light' ? 'dark' : choice === 'dark' ? 'system' : 'light'),
    }),
    [choice, resolved],
  );

  /* Тема - атрибут контейнера панели: documentElement принадлежит хосту DSH. */
  return (
    <div className={PANEL_ROOT_CLASS} data-dsh-panel="orchestrator" data-theme={resolved}>
      <ThemeCtx.Provider value={api}>{children}</ThemeCtx.Provider>
    </div>
  );
}

export function useTheme(): ThemeApi {
  const api = useContext(ThemeCtx);
  if (!api) throw new Error('useTheme: компонент вне ThemeProvider');
  return api;
}
