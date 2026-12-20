import { useEffect, useRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AppHeader } from './AppHeader';
import { TaskCard } from './TaskCard';
import { useScreenRoot } from './useScreenRoot';
import type { StaticScreen } from '../screens/registry';

function attr(node: Element, name: string): string | undefined {
  return node.getAttribute(name) ?? undefined;
}

export function taskCardElement(node: Element) {
  return (
    <TaskCard
      href={attr(node, 'href')}
      type={attr(node, 'type')}
      priority={attr(node, 'priority')}
      status={attr(node, 'status')}
      epic={attr(node, 'epic')}
      epicRole={attr(node, 'epicRole') ?? attr(node, 'epicrole')}
      id={attr(node, 'id') ?? ''}
      title={attr(node, 'title') ?? ''}
      size={attr(node, 'size')}
      reason={attr(node, 'reason')}
      agent={attr(node, 'agent') ?? ''}
      time={attr(node, 'time') ?? ''}
      unread={attr(node, 'unread')}
      stack={attr(node, 'stack')}
    />
  );
}

export function Screen({ screen }: { screen: StaticScreen }) {
  const hostRef = useRef<HTMLDivElement>(null);
  useScreenRoot(screen.theme, screen.state, screen.title);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const roots: Root[] = [];
    host.querySelectorAll('c-app-header').forEach((node) => {
      const root = createRoot(node);
      root.render(<AppHeader active={attr(node, 'active')} />);
      roots.push(root);
    });
    host.querySelectorAll('c-task-card').forEach((node) => {
      const root = createRoot(node);
      root.render(taskCardElement(node));
      roots.push(root);
    });

    let frame = 0;
    const idle = window.setTimeout(() => {
      frame = window.requestAnimationFrame(() => {
        void import('../legacy/ui.js');
      });
    }, 0);

    return () => {
      window.clearTimeout(idle);
      window.cancelAnimationFrame(frame);
      roots.forEach((root) => root.unmount());
    };
  }, [screen]);

  return (
    <>
      {screen.css ? <style>{screen.css}</style> : null}
      <div
        ref={hostRef}
        className="app-screen"
        dangerouslySetInnerHTML={{ __html: screen.html }}
      />
    </>
  );
}
