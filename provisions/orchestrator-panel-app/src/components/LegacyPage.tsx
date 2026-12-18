import { useEffect } from 'react';
import { useScreenRoot } from './useScreenRoot';

interface LegacyPageProps {
  html: string;
  css?: string;
  theme: string;
  state: string;
  title: string;
  kind: 'index' | 'card';
}

export function LegacyPage({ html, css = '', theme, state, title, kind }: LegacyPageProps) {
  useScreenRoot(theme, state, title);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (kind === 'index') {
        await import('../legacy/mock.js');
        if (cancelled) return;
        await import('../legacy/app.js');
      } else {
        await import('../legacy/card.js');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [kind]);

  return (
    <>
      {css ? <style>{css}</style> : null}
      {/* nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml -- html и css - статические файлы дизайна из src/screens/raw через ?raw, не ввод пользователя */}
      <div className="app-screen" dangerouslySetInnerHTML={{ __html: html }} />
    </>
  );
}
