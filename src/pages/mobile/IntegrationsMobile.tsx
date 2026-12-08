import { ChevronLeft } from 'lucide-react';

import type { useIntegrationsPage } from '../integrations/useIntegrationsPage';
import IntegrationsSettingsPanels from '../integrations/IntegrationsSettingsPanels';
import SyncLogPanel from '../../components/integrations/SyncLogPanel';
import CatalogImportPanel from '../../components/integrations/CatalogImportPanel';

type Vm = ReturnType<typeof useIntegrationsPage>;

const TABS = [['settings', 'Настройки'], ['logs', 'Журнал'], ['import', 'Импорт']] as const;

/** k1239: мобильные «Интеграции» по m-integrations.html. */
export default function IntegrationsMobile({ vm }: { vm: Vm }) {
  return (
    <div className="m-trip m-integrations" data-testid="m-integrations">
      <div className="m-topbar">
        <button type="button" className="ico" aria-label="Назад" onClick={() => window.history.back()}><ChevronLeft size={20} /></button>
        <h1>Интеграции</h1>
      </div>
      <div className="seg m-stages" role="tablist" aria-label="Разделы интеграций">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={vm.tab === id} onClick={() => vm.setTab(id as typeof vm.tab)}>{label}</button>
        ))}
      </div>

      {vm.tab === 'settings' && (
        <div className="m-int-settings">
          <IntegrationsSettingsPanels
            rosstatIntegration={vm.rosstatIntegration}
            connected={vm.rosstatIntegration?.status === 'CONNECTED'}
            loading={vm.loading}
            syncing={vm.syncing}
            uploading={vm.uploading}
            hasRunningSync={vm.hasRunningSync}
            selectedFile={vm.selectedFile}
            fileError={vm.fileError}
            fileInputRef={vm.fileInputRef}
            maxUploadLabel={vm.maxUploadLabel}
            onConnect={() => void vm.handleConnect()}
            onDisconnect={() => void vm.handleDisconnect()}
            onSyncPrices={() => void vm.handleSyncPrices()}
            onFileChange={vm.handleFileChange}
            onUpload={() => void vm.handleUpload()}
          />
        </div>
      )}
      {vm.tab === 'logs' && <div className="m-int-logs"><SyncLogPanel logs={vm.syncLogs} onGoToSettings={() => vm.setTab('settings')} /></div>}
      {vm.tab === 'import' && <div className="m-int-import"><CatalogImportPanel /></div>}
    </div>
  );
}
