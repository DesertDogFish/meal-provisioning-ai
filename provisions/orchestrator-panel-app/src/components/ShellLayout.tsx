/* D3 · единый каркас: шапка + контент, экраны открываются внутри него. */
import { useEffect } from 'react';
import { Outlet } from 'react-router-dom';
import { CardDrawer } from './CardDrawer';
import { ShellHeader } from './ShellHeader';
import { ToastStack } from './ToastStack';
import { useTheme } from './ThemeProvider';
import './panel.css';

export function ShellLayout() {
  const theme = useTheme();

  useEffect(() => {
    document.documentElement.dataset.theme = theme.resolved;
    document.documentElement.removeAttribute('data-state');
  }, [theme.resolved]);

  return (
    <div className="panel-full app-shell">
      <ShellHeader />
      <main className="content-wrap shell-main">
        <Outlet />
      </main>
      <CardDrawer />
      <ToastStack />
    </div>
  );
}
