import { useEffect, useRef } from 'react';
import { NavLink, useLocation } from 'react-router-dom';

import { useAuth } from './AuthProvider';

import './AppDock.css';

/**
 * Иконки дока — ровно те SVG, что в макете мобильных экранов
 * (m-products.html / m-trips.html, строки с `<b data-cur=…>`): 24-сетка,
 * stroke-width 1.8, размер 22×22 задаётся CSS (.app-dock__item svg).
 * Lucide здесь не подходит: другие контуры и толщина 2 → «не те иконки».
 */
const DOCK_ICONS = {
  trips: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>
  ),
  recipes: (
    <>
      <path d="M4 4h16v16H4z" />
      <path d="M8 8h8M8 12h8M8 16h5" />
    </>
  ),
  products: (
    <>
      <circle cx="9" cy="20" r="1.4" />
      <circle cx="18" cy="20" r="1.4" />
      <path d="M3 4h2l2.6 11h11L21 7H6" />
    </>
  ),
  more: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8h.01M11 12h1v4h1" />
    </>
  ),
} as const;

const DockIcon = ({ children }: { children: React.ReactNode }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
    {children}
  </svg>
);

/**
 * k870: нижний мобильный док (m-more.html) — 4 вкладки. На десктопе скрыт,
 * на странице похода уступает место .stage-bar (CSS :has).
 *
 * k1237: разметка и иконки — из макета: книга · список · корзина · инфо.
 * Активная вкладка — акцентная плашка (accent 15 %) и акцентный текст.
 */
export default function AppDock() {
  const { isAdmin } = useAuth();
  const { pathname } = useLocation();
  // k1239: подстраницы раздела «Ещё» (макеты m-integrations/m-resolution/m-settings
  // держат вкладку «Ещё» активной — `data-cur="1"`), поэтому и в доке она активна.
  const moreSection = pathname === '/more' || pathname.startsWith('/integrations')
    || pathname.startsWith('/resolution') || pathname.startsWith('/settings')
    || pathname.startsWith('/sync');
  const items = [
    { to: '/trips', label: 'Походы', icon: DOCK_ICONS.trips },
    { to: '/recipes', label: 'Блюда', icon: DOCK_ICONS.recipes },
    ...(isAdmin ? [{ to: '/products', label: 'Продукты', icon: DOCK_ICONS.products }] : []),
    { to: '/more', label: 'Ещё', icon: DOCK_ICONS.more },
  ];

  // k1736 (S2): высоту дока — в --app-dock-h. Раньше её знал только AppDock.css
  // (padding-bottom 76px у .app-main), а экраны с собственным гуттером считали
  // запас вслепую: витрина заканчивалась ПОД доком (замер 390×844: низ плитки
  // 927 при доке сверху 775). Теперь запас считается от фактической высоты.
  const rootRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const apply = () => {
      document.documentElement.style.setProperty(
        '--app-dock-h', `${Math.round(el.getBoundingClientRect().height)}px`,
      );
    };
    apply();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <nav className="app-dock" aria-label="Основная навигация" ref={rootRef}>
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            `app-dock__item ${isActive || (item.to === '/more' && moreSection) ? 'is-active' : ''}`
          }
          data-testid={`app-dock-${item.to.replace('/', '')}`}
        >
          <DockIcon>{item.icon}</DockIcon>
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
