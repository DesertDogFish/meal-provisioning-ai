import ResolutionWebView from './resolution/ResolutionWebView';
import { useResolutionPage } from './resolution/useResolutionPage';

/** k1193: контейнер «Разбора» — логика в useResolutionPage, разметка в ResolutionWebView. */
export default function ResolutionPage() {
  const vm = useResolutionPage();
  if (vm.loading) return null;
  return <ResolutionWebView vm={vm} />;
}
