import Modal from './Modal';

export interface MarkAllConfirmModalProps {
  /** true — сейчас снимаем отметки, false — отмечаем всё */
  unmark: boolean;
  count: number;
  onCancel: () => void;
  onConfirm: () => void;
}

/** k1211: подтверждение «Отметить всё купленным» (trip-web #ov-markall). */
export default function MarkAllConfirmModal({ unmark, count, onCancel, onConfirm }: MarkAllConfirmModalProps) {
  return (
    <Modal onClose={onCancel}>
      <div className="modal mark-all-modal" role="dialog" aria-modal="true" aria-label={unmark ? 'Снять все отметки?' : 'Отметить всё купленным?'}>
        <div className="modal-head">
          <div>
            <div className="modal-title">{unmark ? 'Снять все отметки?' : 'Отметить всё купленным?'}</div>
            <div className="modal-sub">{count} {count === 1 ? 'позиция' : count < 5 ? 'позиции' : 'позиций'} в закупке</div>
          </div>
        </div>
        <div className="modal-body">
          <div className="mark-all-text">
            {unmark
              ? 'Все позиции снова вернутся в список к закупке. Суммы чеков по ним останутся.'
              : 'Все позиции будут отмечены купленными — из списка «Осталось» они уйдут.'}
          </div>
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-soft" onClick={onCancel} autoFocus>Отмена</button>
          <button type="button" className="btn btn-primary" onClick={onConfirm}>{unmark ? 'Снять отметки' : 'Отметить всё'}</button>
        </div>
      </div>
    </Modal>
  );
}
