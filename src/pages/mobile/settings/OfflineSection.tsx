import { Link } from 'react-router-dom';

import type { useSettingsPage } from '../../useSettingsPage';
import { pluralize } from '../../../utils/pluralize';

import { useCacheInfo } from './useCacheInfo';

type Vm = ReturnType<typeof useSettingsPage>;

/**
 * Секция «Офлайн и данные» — `m-settings.html:36–42`.
 *
 * «Очередь синхронизации» ведёт на мобильный `/sync` (макет `m-sync.html`) —
 * он доступен всем авторизованным. Раньше строка вела в admin-only
 * `/integrations?tab=logs` и выбрасывала обычного пользователя на `/trips`.
 */
export default function OfflineSection({ vm }: { vm: Vm }) {
  const { info, reload } = useCacheInfo();

  const pending = vm.sync.pending;
  const queueMeta = !vm.online
    ? 'офлайн · локальная очередь'
    : pending > 0
      ? `${pending} ${pluralize(pending, ['ждёт', 'ждут', 'ждут'])}${vm.sync.lastFailed > 0 ? ` · ${vm.sync.lastFailed} застряла` : ''}`
      : 'всё отправлено · очередь пуста';

  const cacheMeta = info
    ? `${info.recipes} ${pluralize(info.recipes, ['блюдо', 'блюда', 'блюд'])} · `
      + `${info.products} ${pluralize(info.products, ['продукт', 'продукта', 'продуктов'])}`
      + (info.mb != null ? ` · ≈${info.mb} МБ` : '')
    : 'считаем…';

  return (
    <>
      <div className="card-label">Офлайн и данные</div>
      <div className="card">
        <Link className="row" to="/sync" data-testid="settings-sync-queue">
          <div className="row-name">
            Очередь синхронизации
            <div className="row-meta" data-testid="settings-sync-state">{queueMeta}</div>
          </div>
          {pending > 0 && <span className="badge warn" data-testid="settings-sync-badge">{pending}</span>}
        </Link>
        <div className="row">
          <div className="row-name">
            Синхронизация
            <div className="row-meta">отправить локальные изменения</div>
          </div>
          <button
            type="button"
            className="btn btn-soft btn-sm"
            onClick={() => void vm.runSync()}
            disabled={vm.sync.syncing || vm.syncing}
            data-testid="settings-sync"
          >
            Синхронизировать
          </button>
        </div>
        <div className="row">
          <div className="row-name">
            Кэш каталога
            <div className="row-meta" data-testid="settings-cache-meta">{cacheMeta}</div>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => { void vm.clearCache().then(reload); }}
            data-testid="settings-clear-cache"
          >
            Очистить
          </button>
        </div>
        <button type="button" className="row row--danger" onClick={() => void vm.handleLogout()} data-testid="settings-logout">
          <div className="row-name row-name--danger">Выйти</div>
          <span className="row-val">›</span>
        </button>
      </div>
    </>
  );
}
