import { useEffect, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { CloudOff, Download, RefreshCw, AlertTriangle } from 'lucide-react';

import { getSyncState, onCatalogSyncDone, syncCatalog, type CatalogSyncState } from '../offline/catalogSync';
import { useOffline } from '../hooks/useOffline';

import { useAuth } from './AuthProvider';
import StatusBanner from './StatusBanners';

/**
 * Задача offline-first-mobile, подзадача 8: баннер готовности офлайна.
 *
 * Зачем вообще: владелец выбрал «скачиваем весь каталог при первом запуске»
 * (500–800 блюд + все походы). Загрузка не мгновенная, и без индикатора человек
 * не понимает, можно ли уже идти в магазин без связи. Три состояния:
 *
 *  - **пусто** — каталога нет. Оффлайн покажет пустые списки; нужна сеть.
 *  - **готово** — есть N блюд, каталог от <дата>. Можно работать без сети.
 *  - **устарело** — каталог есть, но давно не обновлялся (порог 24 ч):
 *    цифры в закупке могут разойтись с реальностью.
 *
 * Почему отдельный компонент, а не строка в NetworkStatus: NetworkStatus
 * показывает «онлайн/офлайн», а здесь — «готов ли я к офлайну». Это разные
 * вопросы, и склеивать их значит прятать один за другим.
 */

/** Порог «устарело»: сутки. Меньше — лишняя тревога, больше — риск старых цен. */
const STALE_MS = 24 * 60 * 60 * 1000;

type Readiness = 'empty' | 'ready' | 'stale' | 'loading';

function readinessOf(state: CatalogSyncState, now: number): Readiness {
  if (state.status === 'running') return 'loading';
  if (state.recipes === 0 && state.products === 0) return 'empty';
  if (!state.syncedAt) return 'ready';
  const at = Date.parse(state.syncedAt);
  if (Number.isNaN(at)) return 'ready';
  return now - at > STALE_MS ? 'stale' : 'ready';
}

/** Русское склонение: 1 блюдо, 2 блюда, 5 блюд. */
function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** «4 декабря, 14:30» — человеку понятнее, чем ISO. */
export function formatSyncedAt(iso: string | null): string {
  if (!iso) return 'никогда';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'никогда';
  return d.toLocaleString('ru-RU', {
    day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
  });
}

export default function OfflineReadinessBanner() {
  const { online: isOnline } = useOffline();
  const { user } = useAuth();
  const location = useLocation();
  const [state, setState] = useState<CatalogSyncState | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = async () => {
    setState(await getSyncState());
  };

  // Обновляем состояние при смене пользователя: после входа каталог как раз
  // скачивается, и плашка обязана это отразить, а не висеть с прошлым текстом.
  useEffect(() => {
    void refresh();
  }, [user?.id]);

  // Фикс 04.12.2026 (карточка «баннер в вечной загрузке»): баннер читал состояние
  // ДО старта синка и больше не обновлялся — висел в «не загружен» даже когда
  // каталог уже пришёл. Подписка на завершение синка обновляет его сразу.
  useEffect(() => {
    return onCatalogSyncDone((s) => setState(s));
  }, []);

  /**
   * Повторная загрузка (k316): «Повторить» обязан работать после сбоя.
   *
   * syncCatalog({ force: true }) теперь не бросает — причину он кладёт в
   * состояние 'error'. Если промис всё же отвергнется, плашку НЕ сваливаем:
   * иначе её выбьет ErrorBoundary и офлайн-состояние пропадёт с экрана.
   */
  const update = async () => {
    setBusy(true);
    try {
      setState(await syncCatalog({ force: true }));
    } catch {
      setState(await getSyncState());
    } finally {
      setBusy(false);
    }
  };

  /**
   * НЕ показываем плашку на экране входа и до авторизации.
   *
   * Найдено на живом устройстве: плашка «Офлайн-данных нет — откройте приложение
   * при подключении» встречала пользователя ПРЯМО НА ФОРМЕ ЛОГИНА. Это бессмысленно
   * и пугает: до входа каталог скачать невозможно по определению — он требует
   * авторизации (`/catalog/version` отвечает 401 без токена). Человек видит
   * «данных нет» ещё до того, как у него появился шанс их получить.
   */
  if (!user) return null;
  if (location.pathname.startsWith('/login')) return null;

  // Пока не знаем состояние — ничего не показываем: ложное «пусто» пугает.
  if (!state) return null;

  const readiness = readinessOf(state, Date.now());
  // Готовый и свежий каталог при живой сети не заслуживает внимания — молчим.
  if (readiness === 'ready' && isOnline) return null;

  // k3654: плашка вынесена из потока в общий слой статусов (StatusBanners).
  // История решения, чтобы не сломать снова:
  //  1) fixed поверх шапки перехватывал клик по бургеру (M-01: таймаут);
  //  2) fixed у нижнего края закрывал нижнюю навигацию (10 падений mobile-360);
  //  3) в потоке плашка сдвигала страницу при появлении/исчезновении
  //     (k3616: замер 67 px, тап терялся между mousedown и mouseup).
  // В слое это решено иначе: слой pointer-events: none (кликабельны только
  // кнопки плашек), стоит НАД нижней навигацией с учётом safe-area снизу
  // (StatusBanners.css) и не занимает места в раскладке.
  const shell = 'flex items-center gap-2 rounded-lg px-3 py-2 text-sm mx-0 my-0';
  const counts = `${state.recipes} ${pluralRu(state.recipes, 'блюдо', 'блюда', 'блюд')}`;

  let content: ReactNode;
  if (readiness === 'loading') {
    content = (
      <div className={shell} style={{ background: 'var(--elev)', color: 'var(--text-2)' }}
           data-testid="offline-readiness">
        <Download size={16} /> Скачиваем каталог…
      </div>
    );
  } else if (readiness === 'empty') {
    // Фикс 04.12.2026 (карточка «баннер в вечной загрузке»): «данные появятся
    // через несколько секунд» — врали: пока каталог не синкался, фраза висела
    // вечно. Говорим честно про состояние и даём путь.
    const text = isOnline
      ? 'Каталог не загружен — данные ещё не пришли'
      : 'Офлайн-данных нет — откройте приложение при подключении';
    const retry = isOnline ? (
      <button className="ml-auto underline" onClick={() => void update()} disabled={busy} data-testid="offline-retry">
        Повторить
      </button>
    ) : null;
    content = (
      <div className={shell} style={{ background: 'rgba(228,87,27,0.12)', color: 'var(--fire)' }}
           data-testid="offline-readiness" data-state="empty">
        <CloudOff size={16} />
        <span>{text}</span>
        {retry}
      </div>
    );
  } else if (readiness === 'stale') {
    content = (
      <div className={shell} style={{ background: 'rgba(228,87,27,0.12)', color: 'var(--fire)' }}
           data-testid="offline-readiness" data-state="stale">
        <AlertTriangle size={16} />
        <span>Каталог от {formatSyncedAt(state.syncedAt)} — данные могли устареть</span>
        <button className="ml-auto underline" onClick={update} disabled={busy}
                data-testid="offline-update">
          Обновить
        </button>
      </div>
    );
  } else {
    // ready + офлайн
    content = (
      <div className={shell} style={{ background: 'var(--elev)', color: 'var(--text-2)' }}
           data-testid="offline-readiness" data-state="ready">
        <CloudOff size={16} />
        <span>Офлайн: доступно {counts}, каталог от {formatSyncedAt(state.syncedAt)}</span>
        {isOnline ? (
          <button className="ml-auto inline-flex items-center gap-1 underline" onClick={update}
                  disabled={busy} data-testid="offline-update">
            <RefreshCw size={14} /> Обновить
          </button>
        ) : null}
      </div>
    );
  }
  return <StatusBanner>{content}</StatusBanner>;
}
