import { useNavigate } from 'react-router-dom';

import type { useIntegrationsPage } from '../integrations/useIntegrationsPage';

import AutoSyncCard from './integrations/AutoSyncCard';
import ImportCard from './integrations/ImportCard';
import LogsCard from './integrations/LogsCard';
import SourcesCard, { buildSourceRows } from './integrations/SourcesCard';
import UploadCard from './integrations/UploadCard';

import '../../styles/integrations-mobile.css';

type Vm = ReturnType<typeof useIntegrationsPage>;

/** Вкладки — значения `data-t` и подписи дословно из макета. */
const TABS = [
  ['connect', 'Настройка'],
  ['logs', 'Журнал'],
  ['import', 'Импорт'],
] as const;

const tabToData = (tab: Vm['tab']) => (tab === 'settings' ? 'connect' : tab);

/**
 * Мобильные «Интеграции» — 1:1 `provisions/design-lab/m-integrations.html`:
 * `.topbar` (назад + h1) → сегмент вкладок → `.view` с подэкранами.
 *
 * Три подэкрана: «Настройка» (источники, «Автосинк», «Выгрузка ЕМИСС»),
 * «Журнал» (`LogsCard`) и «Импорт» (`ImportCard`). Гейт — `integrations-m`,
 * `integrations-m-logs`, `integrations-m-import` (в карте подэкранов — общее поле
 * `clicks`, переключающее вкладку макета; у каждого подэкрана свой маршрут `?tab=`).
 */
export default function IntegrationsMobile({ vm }: { vm: Vm }) {
  const navigate = useNavigate();

  // Последний успешный синк: из него макетное «N позиций» в мете источника/автосинка.
  const lastSuccess = vm.syncLogs.find((l) => l.status === 'SUCCESS');
  const lastSyncCount = lastSuccess ? (lastSuccess.createdCount ?? 0) + (lastSuccess.updatedCount ?? 0) : null;
  const rows = buildSourceRows(vm.integrations, lastSyncCount);

  /**
   * Переключение источника. В бэке сейчас единственный провайдер `ROSSTAT`
   * (`RosstatEmisProvider` — единственный `PriceProvider`), и эндпоинты connect/
   * disconnect у него жёстко привязаны; для любого другого кода — no-op (guard,
   * а не «всегда ROSSTAT»: иначе новый провайдер молча дёргал бы чужой статус).
   */
  const toggleSource = (provider: string) => {
    if (provider !== 'ROSSTAT') return;
    const source = vm.integrations.find((i) => i.provider === provider);
    if (!source) return;
    if (source.status === 'CONNECTED') void vm.handleDisconnect();
    else void vm.handleConnect('Подключено');
  };

  return (
    <div className="int-m" data-testid="m-integrations">
      <div className="topbar">
        <button type="button" className="icon-btn" aria-label="Назад" onClick={() => navigate('/more')}>
          {/* SVG дословно из m-integrations.html: строка 14 */}
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h1>Интеграции</h1>
      </div>

      {/* В макете сегмент лежит в блоке с padding 12 (m-integrations.html:15). */}
      <div className="int-tabs">
        <div className="seg" id="tabs" role="tablist" aria-label="Разделы интеграций">
          {TABS.map(([dataT, label]) => (
            <button
              key={dataT}
              type="button"
              role="tab"
              data-t={dataT}
              aria-selected={tabToData(vm.tab) === dataT}
              onClick={() => vm.setTab(dataT === 'connect' ? 'settings' : dataT)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="view" id="panel">
        {vm.tab === 'settings' && (
          <>
            <SourcesCard rows={rows} loading={vm.loading} onToggle={toggleSource} />
            <AutoSyncCard
              lastSyncAt={vm.rosstatIntegration?.lastSyncAt ?? null}
              lastSyncCount={lastSyncCount}
              syncing={vm.syncing}
              hasRunningSync={vm.hasRunningSync}
              onSync={() => void vm.handleSyncPrices('Синхронизация запущена')}
            />
            <UploadCard
              selectedFile={vm.selectedFile}
              fileError={vm.fileError}
              uploading={vm.uploading}
              fileInputRef={vm.fileInputRef}
              onFileChange={vm.handleFileChange}
              onUpload={() => void vm.handleUpload()}
            />
          </>
        )}

        {vm.tab === 'logs' && (
          <LogsCard
            logs={vm.syncLogs}
            onSync={vm.hasRunningSync ? undefined : () => void vm.handleSyncPrices('Синхронизация запущена')}
          />
        )}

        {vm.tab === 'import' && <ImportCard />}
      </div>
    </div>
  );
}
