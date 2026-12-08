import { useTripPrintPage } from './useTripPrintPage';
import PrintDocumentView from './PrintDocumentView';

export default function TripPrintPage() {
  const vm = useTripPrintPage();
  if (vm.loading) return <div className="p-8 text-center" style={{ color: 'var(--text-2)' }}>Готовим документ…</div>;
  if (vm.error || !vm.trip) return <div className="p-8 text-center" style={{ color: 'var(--danger, #ef4444)' }}>{vm.error || 'Поход не найден'}</div>;
  return <PrintDocumentView vm={vm} />;
}
