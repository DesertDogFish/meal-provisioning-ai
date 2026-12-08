import { useNavigate } from 'react-router-dom';

import ResolutionWebView from './resolution/ResolutionWebView';
import ResolutionMobileView from '../components/mobile/ResolutionMobileView';
import { useResolutionPage } from './resolution/useResolutionPage';
import { useIsMobile } from '../components/FilterSheet';

/** k1193/k1241: контейнер «Разбора» — логика в useResolutionPage, разметка в View. */
export default function ResolutionPage() {
  const vm = useResolutionPage();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  if (vm.loading) return null;
  return isMobile
    ? <ResolutionMobileView vm={vm} onBack={() => navigate('/more')} />
    : <ResolutionWebView vm={vm} />;
}
