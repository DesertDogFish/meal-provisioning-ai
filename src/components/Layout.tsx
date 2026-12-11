import { NavLink, useNavigate } from 'react-router-dom';
import { ChevronUp, LogOut } from 'lucide-react';
import { Fragment, useState, useEffect, useRef } from 'react';

import { onOpenAppDrawer } from '../ui/drawerBus'; // подзадача 9: фон не скроллится под открытым drawer
import { networkMonitor } from '../sync/NetworkMonitor';
import { syncManager, type SyncState } from '../sync/SyncManager';

import BrandMark from './BrandMark';
import ThemeToggle from './ThemeToggle';
import AppDock from './AppDock';
import SidebarTrips from './shell/SidebarTrips';
import '../styles/sidebar-shell.css'; // k1301: сайдбар по trips-web/trip-web
import { lockBodyScroll, unlockBodyScroll } from './Modal';
import { useToast } from './ToastProvider';
import { useAuth } from './AuthProvider'; // cleanup-п.7: профиль — из общего контекста

/** Статус точки у знака «Провиант» — 6 состояний макета (sync.js:345-366). */
type BrandStatus = 'online' | 'pending' | 'syncing' | 'offline' | 'error' | 'auth';

const BRAND_STATUS_TITLE: Record<BrandStatus, string> = {
  online: 'Синхронизация: всё отправлено',
  pending: 'Синхронизация: правки ждут отправки',
  syncing: 'Синхронизация: идёт отправка',
  offline: 'Синхронизация: нет связи',
  error: 'Синхронизация: есть проблемы',
  auth: 'Синхронизация: нужен вход',
};

export default function Layout({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const { showError } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  // cleanup-п.7: пользователь и роль — из AuthContext (один /auth/me на сессию)
  const { user: currentUser, isAdmin, profileError, logout } = useAuth();
  // U29: поповер профиля («Выйти» — внутри меню, а не отдельная крайняя кнопка)
  const [profileOpen, setProfileOpen] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  // k1707 (срез C): статус точки у знака — из тех же источников, что у
  // NetworkStatus: состояние прогона SyncManager + наличие сети.
  const [syncState, setSyncState] = useState<SyncState>(() => syncManager.getState());
  const [online, setOnline] = useState(() => networkMonitor.isOnline());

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
    const unSync = syncManager.subscribe(setSyncState);
    const unNet = networkMonitor.subscribe(setOnline);
    void syncManager.refreshPending();
    return () => { unSync(); unNet(); };
  }, []);

  /* Владелец 07.11.2026: при прокрутке липкая шапка страницы (и полоса похода)
     становится непрозрачной и принимает U-образную форму — скругления только снизу,
     верхние углы острые. Флаг вешаем на <html>: CSS ниже живёт в mobile-shell.css. */
  useEffect(() => {
    const root = document.documentElement;
    // Верхний фейд должен начинаться ПОД текущим липким стеком (шапка +
    // липкий поиск), иначе он прячется за непрозрачной плашкой. Считаем нижнюю
    // кромку самого нижнего «залипшего» элемента и пишем в --sticky-fade-top.
    // (Полоса .trip-strip удалена вместе с TripSummaryPanel — k1677.)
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
      // Пишем только при изменении: иначе на каждый кадр скролла — лишний style recalc
      // (липкие плашки «трясло» у порога, владелец 07.11.2026).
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
      // Пошла прокрутка — плашка прогресса гаснет и сворачивается сразу,
      // поиск встаёт на её место. Вернулись наверх — всё возвращается.
      root.classList.toggle('is-scrolled', y > 4);
      updateStickyEdge();
    };
    // Скролл-события пачками — считаем не чаще одного раза за кадр.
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
  // ЗАДАЧА 3 + cleanup-п.7: сбой загрузки профиля виден пользователю (тост),
  // но сообщается из ОДНОГО места — провайдер держит profileError.
  useEffect(() => {
    if (profileError) showError('Не удалось загрузить профиль пользователя');
  }, [profileError, showError]);

  /* Подзадача 9 (plans/done/2026-10-29-ui-nowrap-and-mobile.md): мобильный drawer —
     Esc закрывает верхний оверлей (жёсткое правило дизайн-пака), фон под ним не
     скроллится (тот же счётчик блокировок, что у модалок), фокус возвращается на
     кнопку-гамбургер. На десктопе sidebarOpen всегда false — эффект не срабатывает. */
  const menuButtonRef = useRef<HTMLElement | null>(null);
  // UX-список владельца: меню на телефоне закрывается лёгким свайпом влево.
  const swipeStartX = useRef<number | null>(null);

  // UX-список владельца п.13/п.23: мобильного табло больше нет, меню открывают кнопки
  // в шапках страниц — Layout слушает шину и запоминает инициатора для возврата фокуса.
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

  // cleanup-п.7: logout — в провайдере (инвалидирует контекст и чистит токены);
  // локальный выход выполняется даже при сбое серверного (finally провайдера).
  const handleLogout = async () => {
    try {
      await logout();
    } catch (error) {
      console.error('Logout error:', error);
      // ЗАДАЧА 3: честно сообщаем, что серверная сессия не была отозвана.
      showError('Не удалось завершить сессию на сервере, выполнен локальный выход');
    } finally {
      navigate('/login');
    }
  };

  // k1160: сайдбар — две группы как в trips-web.html, у пункта подпись-описание.
  // k1562: иконки из пунктов убраны — в макете навигация текстовая (label + small),
  // иконки делали меню визуально «тяжелее» макета.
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

  const brandStatus: BrandStatus = syncState.syncing
    ? 'syncing'
    : !online
      ? 'offline'
      : syncState.authWaiting > 0
        ? 'auth'
        : syncState.stuckCount > 0
          ? 'error'
          : syncState.pending > 0
            ? 'pending'
            : 'online';

  return (
    <div className="min-h-screen flex justify-center" style={{ background: 'var(--bg-0)' }}>
      {/* Fix-8 (п.3): «оторвать от центра» — ВСЁ приложение (сайдбар + контент),
          а не только контент: общая центрированная оболочка .app-frame с
          ограниченной шириной; на широких экранах слева видна рамка оболочки
          (симметрично правому краю). На мобильных сайдбар по-прежнему off-canvas. */}
      <div className="app-frame min-h-screen w-full flex">
      {/* Sidebar. Список багов 25.10 (U18): на десктопе — sticky h-screen, навигация
          скроллится внутри, футер («Выйти», профиль, тогл темы) ПРИКОЛАН к низу
          вьюпорта и виден всегда — раньше absolute bottom-0 уезжал за экран вместе
          со страницей, и до «Выйти» надо было скроллить. */}
      <aside
        id="app-nav"
        aria-label="Навигация по разделам"
        onTouchStart={(e) => { swipeStartX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={(e) => {
          const start = swipeStartX.current;
          swipeStartX.current = null;
          if (start == null) return;
          const end = e.changedTouches[0]?.clientX ?? start;
          if (start - end > 40) setSidebarOpen(false); // «лёгкий» свайп влево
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
                {/* k1562: походы в подменю — только когда мы ВНУТРИ похода,
                    как в макете trip-web.html (.side-sub появляется на странице
                    похода, в списке походов его нет). */}
                {item.label === 'Походы' && location.pathname.startsWith('/trips/') && (
                  <SidebarTrips onNavigate={() => setSidebarOpen(false)} />
                )}
                </Fragment>
              ))}
            </div>
          ))}
        </nav>

        {/* п.14 (список владельца): синхронизация и статус сети — в боковом меню:
            онлайн/офлайн, размер очереди, кнопка принудительного запуска и интервал
            автосинка (по умолчанию 5 минут). Сама автосинхронизация стартует в App. */}

        {/* Футер сайдбара. U29 (список 26.10): «Выйти» больше не торчит отдельной
            кнопкой с краю — профиль стал меню: клик по карточке пользователя открывает
            поповер с выходом (danger-акцент), тогл темы остался в строке. */}
        <div className="side-foot">Провиант · веб-версия</div>
      </aside>

      {/* Mobile overlay — подзадача 9: это кнопка (не div), чтобы закрытие drawer
          было доступно с клавиатуры и скринридеру; слой --z-pop (под drawer --z-nav). */}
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

      {/* Main content */}
      {/* Подзадача 9: `min-w-0` ОБЯЗАТЕЛЕН — у flex-элемента `min-width: auto`,
          поэтому колонка растягивалась до min-content самого широкого потомка
          (полоса вкладок `.seg` с nowrap-подписями = 839px) и утаскивала за собой
          всю страницу: на 360px появлялся горизонтальный скролл ДОКУМЕНТА вместо
          скролла внутри `.seg`/`.mob-scroll`. */}
      <div className="flex-1 flex flex-col min-h-screen relative z-10 min-w-0">
        
        <main className="app-main flex-1 min-w-0 p-4 md:p-6 lg:p-8 overflow-auto">
          {/* Fix-7 (п.10): контент центрирован и оторван от краёв — max-width 1200px */}
          <div className="app-shell">
            {children}
          </div>
        </main>

        <AppDock />
        {/* Компенсатор: когда плашка прогресса сворачивается, документ не должен
            становиться короче — иначе браузер поджимает scrollY и плашку дёргает. */}
        <div className="scroll-spacer" aria-hidden />
      </div>
      </div>{/* /.app-frame — Fix-8 (п.3) */}
    </div>
  );
}
