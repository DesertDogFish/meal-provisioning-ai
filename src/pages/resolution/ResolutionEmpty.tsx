import type { ResolutionCounts } from '../../types/resolution';
import type { ResolutionTab } from '../../utils/resolutionView';

/**
 * k2928: пустые состояния двух экранов «Разбора» (решение владельца: экранов
 * два - матчинг и история).
 *
 * Матчинг: «разбирать нечего» объясняет, что очередь пуста, а не сломалась,
 * показывает счётчик разобранного за всё время и ведёт в историю.
 * История: что здесь появится, когда будет что показывать.
 */
export default function ResolutionEmpty({ screen, counts, onOpenHistory }: {
  screen: ResolutionTab;
  counts: ResolutionCounts;
  onOpenHistory?: () => void;
}) {
  if (screen === 'history') {
    return (
      <div className="panel" data-testid="resolution-empty">
        <div className="empty">
          Пока ничего не разобрано. Связанные и отклонённые названия появятся здесь.
        </div>
      </div>
    );
  }
  const done = counts.linked + counts.rejected;
  return (
    <div className="panel" data-testid="resolution-empty">
      <div className="empty">
        <div><b>Разбирать нечего</b> — все названия из рецептов уже сведены к продуктам.</div>
        <div>Разобрано за всё время: {done}</div>
        {onOpenHistory ? (
          <button type="button" className="btn btn-soft btn-sm" onClick={onOpenHistory}>
            Открыть историю
          </button>
        ) : null}
      </div>
    </div>
  );
}
