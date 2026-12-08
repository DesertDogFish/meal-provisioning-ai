import { NavLink } from 'react-router-dom';
import { CircleEllipsis, Mountain, Package, UtensilsCrossed } from 'lucide-react';

import { useAuth } from './AuthProvider';

import './AppDock.css';

/**
 * k870: нижний мобильный док (m-more.html) — 4 вкладки. На десктопе скрыт,
 * на странице похода уступает место .stage-bar (CSS :has).
 */
export default function AppDock() {
  const { isAdmin } = useAuth();
  const items = [
    { to: '/trips', label: 'Походы', icon: <Mountain size={22} aria-hidden /> },
    { to: '/recipes', label: 'Блюда', icon: <UtensilsCrossed size={22} aria-hidden /> },
    ...(isAdmin ? [{ to: '/products', label: 'Продукты', icon: <Package size={22} aria-hidden /> }] : []),
    { to: '/more', label: 'Ещё', icon: <CircleEllipsis size={22} aria-hidden /> },
  ];

  return (
    <nav className="app-dock" aria-label="Основная навигация">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) => `app-dock__item ${isActive ? 'is-active' : ''}`}
          data-testid={`app-dock-${item.to.replace('/', '')}`}
        >
          {item.icon}
          <span>{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
