import { ScreenStateView } from '../components/ScreenStateViews';

import ResolutionWebView from './resolution/ResolutionWebView';
import ResolutionMobile from './mobile/ResolutionMobile';
import { useResolutionPage } from './resolution/useResolutionPage';
import { useIsMobile } from '../components/FilterSheet';

/**
 * k1193/k1614: контейнер «Разбора» — логика в useResolutionPage, разметка в View.
 *
 * k1614 P1: пока идёт загрузка — брендовый `.page-loader` (как в макете
 * `m-resolution.html`, `app.js` показывает `.page-loader`), а не `null`
 * (пустой экран ~2 с). Ошибка загрузки — своё состояние в мобильном View.
 */
export default function ResolutionPage() {
  const vm = useResolutionPage();
  const isMobile = useIsMobile();
  if (vm.loading) return <ScreenStateView loading />;
  return isMobile ? <ResolutionMobile vm={vm} /> : <ResolutionWebView vm={vm} />;
}
