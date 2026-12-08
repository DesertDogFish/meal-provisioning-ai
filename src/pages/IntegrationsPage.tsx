import IntegrationsWebView from './integrations/IntegrationsWebView';
import { useIntegrationsPage } from './integrations/useIntegrationsPage';

export { parseTab } from './integrations/useIntegrationsPage';

/** k1191: контейнер страницы «Интеграции» — вся логика в useIntegrationsPage, разметка в IntegrationsWebView. */
export default function IntegrationsPage() {
  const vm = useIntegrationsPage();
  return <IntegrationsWebView vm={vm} />;
}
