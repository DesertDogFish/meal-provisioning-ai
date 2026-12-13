import PageHero from '../../components/PageHero';
import IntegrationsTabs from '../../components/integrations/IntegrationsTabs';
import { useIsMobile } from '../../components/FilterSheet';
import SyncLogPanel from '../../components/integrations/SyncLogPanel';
import CatalogImportPanel from '../../components/integrations/CatalogImportPanel';
import IntegrationsMobile from '../mobile/IntegrationsMobile';

import IntegrationsSettingsPanels from './IntegrationsSettingsPanels';
import type { useIntegrationsPage } from './useIntegrationsPage';
import '../../styles/integrations-web.css';

type Vm = ReturnType<typeof useIntegrationsPage>;

/** k1191: разметка страницы «Интеграции» по integrations-web.html. */
export default function IntegrationsWebView({ vm }: { vm: Vm }) {
  const isMobile = useIsMobile();
  if (isMobile) return <IntegrationsMobile vm={vm} />;

  return (
    <div className="integrations-page space-y-6">
      {isMobile ? (
        <PageHero title="Интеграции" subtitle="Локальная копия ЕМИСС Росстата — источник плановых цен" testId="integrations-hero" />
      ) : (
        <div className="page-head" data-testid="integrations-page-head">
          <div>
            <h1>Интеграции</h1>
            <div className="head-sub">Подключение источников, журнал синков и импорт каталога</div>
          </div>
        </div>
      )}

      <IntegrationsTabs tab={vm.tab} onTab={(id) => vm.setTab(id as typeof vm.tab)} />

      {vm.tab === 'settings' && (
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
      )}

      {vm.tab === 'logs' && <SyncLogPanel logs={vm.syncLogs} onGoToSettings={() => vm.setTab('settings')} />}

      {vm.tab === 'import' && <CatalogImportPanel />}
    </div>
  );
}
