/* D3 · подтверждение необратимых действий (Done, ручной пуш). */
import { usePanel } from './panelStore';
import { RawStyle } from './RawStyle';

export function ConfirmDialog() {
  const { state, confirmYes, confirmNo } = usePanel();
  const confirm = state.confirm;
  if (!confirm) return null;

  const title = confirm.kind === 'move' ? 'Перенос в Done' : 'Ручной режим';
  const text =
    confirm.kind === 'move'
      ? 'manual_override: перенести ' + confirm.cardId + ' в Done?'
      : 'Залить релизную ветку в origin без авто-пуша?';

  return (
    <>
      <RawStyle screenKey="11-new-card" />
      <div className="modal-backdrop" aria-hidden="true" onClick={confirmNo} />
      <div className="modal nc-modal confirm-modal" role="alertdialog" aria-modal="true" aria-labelledby="d3-confirm-title">
        <div className="modal-head">
          <h1 className="modal-title" id="d3-confirm-title">
            {title}
          </h1>
        </div>
        <div className="nc-body">
          <p>{text}</p>
          <p className="muted">
            {confirm.kind === 'move'
              ? 'Done - финальная колонка: перенос требует подтверждения владельца/оркестратора.'
              : 'Авто-пуш выключен: подтверди пуш вручную.'}
          </p>
        </div>
        <div className="modal-foot">
          <div className="modal-actions">
            <button className="btn btn-secondary" type="button" onClick={confirmNo}>
              Отмена
            </button>
            <button className="btn btn-primary" type="button" onClick={confirmYes}>
              <i className="i i-check" aria-hidden="true" />
              Подтвердить
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
