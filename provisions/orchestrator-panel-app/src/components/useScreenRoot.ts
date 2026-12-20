import { useLayoutEffect } from 'react';
import { panelRoot } from './panelRoot';

export function useScreenRoot(theme: string, state: string, title: string) {
  useLayoutEffect(() => {
    const root = panelRoot();
    const params = new URLSearchParams(window.location.search);
    const nextTheme = params.get('theme') || theme || 'light';
    const nextState = params.get('state') || state;

    if (root) {
      root.lang = 'ru';
      root.dataset.theme = nextTheme;
      if (nextState) root.dataset.state = nextState;
      else root.removeAttribute('data-state');
    }
    document.title = title;
  }, [theme, state, title]);
}
