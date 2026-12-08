export interface IntegrationsTabDef { id: string; label: string }

export const INTEGRATIONS_TABS: IntegrationsTabDef[] = [
  { id: 'settings', label: 'Настройка' },
  { id: 'logs', label: 'Журнал синков' },
  { id: 'import', label: 'Импорт каталога' },
  { id: 'products', label: 'Импорт продуктов' },
];

/** k1191: вкладки раздела — .subtabs из integrations-web.html (36px, r12). */
export default function IntegrationsTabs({ tab, onTab }: { tab: string; onTab: (id: string) => void }) {
  return (
    <div className="subtabs" role="tablist" aria-label="Разделы интеграций">
      {INTEGRATIONS_TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={tab === t.id}
          onClick={() => onTab(t.id)}
          data-testid={`integrations-tab-${t.id}`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
