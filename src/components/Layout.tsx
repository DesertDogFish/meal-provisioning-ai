import { NavLink } from 'react-router-dom';
import { Fragment, useState, useEffect, useRef } from 'react';

import { onOpenAppDrawer } from '../ui/drawerBus'; // подзадача 9: фон не скроллится под открытым drawer
import { syncManager } from '../sync/SyncManager';
import { BRAND_STATUS_TITLE, useAppStatus } from '../hooks/useAppStatus';

import BrandMark from './BrandMark';
import AppDock from './AppDock';
import SidebarTrips from './shell/SidebarTrips';
import '../styles/sidebar-shell.css'; // k1301: сайдбар по trips-web/trip-web
import { lockBodyScroll, unlockBodyScroll } from './Modal';
import { useToast } from './ToastProvider';
import { useAuth } from './AuthProvider'; // cleanup-п.7: профиль — из общего контекста

export default function Layout({ children }: { children: React.ReactNode }) {
  const { showError } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { isAdmin, profileError } = useAuth();
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const { status: brandStatus } = useAppStatus();

  useEffect(() => {
    if (!profileOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) setProfileOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setProfileOpen(false); };
    document.addEventListener('mousedown', onDocDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [profileOpen]);

  useEffect(() => {
    void syncManager.refreshPending();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    const STICKY_SELECTOR = '.page-hero, .trip-head-row, .checklist-sticky, .sticky, .filters-row';
    let lastEdge = -1;
    const updateStickyEdge = () => {
      let bottom = 0;
      document.querySelectorAll<HTMLElement>(STICKY_SELECTOR).forEach((el) => {
        const cs = getComputedStyle(el);
        if (cs.position !== 'sticky' || cs.display === 'none') return;
        const r = el.getBoundingClientRect();
        if (r.height === 0) return;
        const topOffset = parseFloat(cs.top) || 0;
        if (r.top <= topOffset + 2) bottom = Math.max(bottom, r.bottom);
      });
      const edge = Math.round(bottom);
      if (edge !== lastEdge) {
        lastEdge = edge;
        root.style.setProperty('--sticky-fade-top', `${edge}px`);
        root.classList.toggle('has-sticky-top', edge > 8);
      }
    };
    let raf = 0;
    const applyScrollState = () => {
      raf = 0;
      const y = window.scrollY;
      root.classList.toggle('is-scrolled', y > 4);
      updateStickyEdge();
    };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(applyScrollState);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
      root.classList.remove('is-scrolled');
    };
  }, []);
  useEffect(() => {
    if (profileError) showError('Не удалось загрузить профиль пользователя');
  }, [profileError, showError]);

  const menuButtonRef = useRef<HTMLElement | null>(null);
  const swipeStartX = useRef<number | null>(null);

  useEffect(() => onOpenAppDrawer(() => {
    menuButtonRef.current = document.activeElement as HTMLElement | null;
    setSidebarOpen(true);
  }), []);
  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setSidebarOpen(false);
      menuButtonRef.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    lockBodyScroll();
    return () => {
      document.removeEventListener('keydown', onKey);
      unlockBodyScroll();
    };
  }, [sidebarOpen]);

  const navGroups = [
    {
      title: 'Основное',
      items: [
        { to: '/trips', label: 'Походы', desc: 'список и создание' },
        { to: '/recipes', label: 'Блюда', desc: 'каталог и рецепты' },
        ...(isAdmin ? [{ to: '/products', label: 'Продукты', desc: 'каталог и цены' }] : []),
      ],
    },
    {
      title: 'Сервис',
      items: [
        ...(isAdmin ? [
          { to: '/integrations', label: 'Интеграции', desc: 'импорт и журнал' },
          { to: '/resolution', label: 'Разбор', desc: 'незнакомые названия' },
        ] : []),
        { to: '/settings', label: 'Настройки', desc: 'профиль и синхронизация' },
        { to: '/sync', label: 'Синхронизация', desc: 'очередь и журнал' },
      ],
    },
  ];

  return (
    <div className="min-h-screen flex justify-center" style={{ background: 'var(--bg-0)' }}>
      <div className="app-frame min-h-screen w-full flex">
      <aside
        id="app-nav"
        aria-label="Навигация по разделам"
        onTouchStart={(e) => { swipeStartX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const start = swipeStartX.current;
          swipeStartX.current = null;
          if (start == null) return;
          const end = e.changedTouches[0]?.clientX ?? start;
          if (start - end > 40) setSidebarOpen(false);
        }}
        className={`app-drawer fixed inset-y-0 left-0 w-64 flex flex-col transform transition-transform lg:translate-x-0 lg:sticky lg:top-0 lg:h-screen lg:inset-auto ${sidebarOpen ? 'app-drawer--open translate-x-0' : '-translate-x-full'}`} style={{ background: 'var(--bg-1)', borderRight: '1px solid var(--line)', zIndex: 'var(--z-nav)' }}>
        <a className="side-brand" href="/trips">
          <span
            className="side-mark"
            aria-hidden
            data-sync-status={brandStatus}
            title={BRAND_STATUS_TITLE[brandStatus]}
          >
            <BrandMark size={32} />
            <i className="side-status" aria-hidden="true" data-testid="sync-brand-status" />
          </span>
          <span><b>Провиант</b><small>планировщик питания</small></span>
        </a>

        <nav className="flex-1 overflow-y-auto px-4 py-6 space-y-1">
          {navGroups.map(group => (
            <div key={group.title} className="side-group">
              <div className="side-sec">{group.title}</div>
              {group.items.map(item => (
                <Fragment key={item.to}>
                <NavLink
                  end={item.to === '/trips'}
                  to={item.to}
                  onClick={() => setSidebarOpen(false)}
                  className={({ isActive }) => `side-item ${isActive ? 'is-active' : ''}`}
                >
                  <span className="side-item__text">
                    <span>{item.label}</span>
                    <small>{item.desc}</small>
                  </span>
                </NavLink>
                {item.label === 'Походы' && location.pathname.startsWith('/trips/') && (
                  <SidebarTrips onNavigate={() => setSidebarOpen(false)} />
                )}
                </Fragment>
              ))}
            </div>
          ))}
        </nav>

        <div className="side-foot">Провиант · веб-версия</div>
      </aside>

      {sidebarOpen && (
        <button
          type="button"
          aria-label="Закрыть меню навигации"
          data-testid="drawer-overlay"
          className="fixed inset-0 lg:hidden border-0 p-0 cursor-default"
          onClick={() => setSidebarOpen(false)}
          style={{ background: 'color-mix(in srgb, var(--bg-0) 50%, transparent)', zIndex: 'var(--z-pop)' }}
        />
      )}

      <div className="flex-1 flex flex-col min-h-screen relative z-10 min-w-0">
        
        <main className="app-main flex-1 min-w-0 p-4 md:p-6 lg:p-8 overflow-auto">
          <div className="app-shell">
            {children}
          </div>
        </main>

        <AppDock />
        <div className="scroll-spacer" aria-hidden />
      </div>
      </div>
    </div>
  );
}
