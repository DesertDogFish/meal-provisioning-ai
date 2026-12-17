/* D3 · модалка создания релиза: ветки, база, фиксация скоупа. */
import { useState } from 'react';
import { usePanel } from './panelStore';
import { RawStyle } from './RawStyle';

function releaseId(branch: string): string {
  const clean = branch
    .trim()
    .replace(/^release\//, '')
    .replace(/[^A-Za-z0-9._-]/g, '-');
  if (!clean) return '';
  return clean.startsWith('rel-') ? clean : 'rel-' + clean;
}

export function ReleaseModal() {
  const { state, closeModal, createRelease, toast } = usePanel();
  const [branch, setBranch] = useState('release/rel-18.12');
  const [base, setBase] = useState('dev');
  const [lockScope, setLockScope] = useState(true);
  const id = releaseId(branch);
  const preCards = state.cards.filter((card) => card.columnId === 'pre_release').length;

  function submit() {
    if (!id) {
      toast('warning', 'Нужна ветка релиза', 'Укажи имя релизной ветки');
      return;
    }
    createRelease({ id, label: id, locked: lockScope, scope: Math.max(1, preCards) }, true);
    closeModal();
  }

  return (
    <>
      <RawStyle screenKey="11-new-card" />
      <div className="modal-backdrop" aria-hidden="true" onClick={closeModal} />
      <div className="modal nc-modal release-modal" role="dialog" aria-modal="true" aria-labelledby="d3-release-title">
        <div className="modal-head">
          <div className="modal-head-left">
            <h1 className="modal-title" id="d3-release-title">
              Создать релиз
            </h1>
            <p className="modal-sub">Оркестратор · meal-provisioning</p>
          </div>
          <button className="btn-icon" type="button" aria-label="Закрыть" onClick={closeModal}>
            <i className="i i-x" aria-hidden="true" />
          </button>
        </div>

        <div className="nc-body">
          <form
            className="nc-form"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            <div className="field">
              <label className="field-label" htmlFor="d3-rel-branch">
                Релизная ветка
              </label>
              <input className="input" id="d3-rel-branch" type="text" value={branch} onChange={(event) => setBranch(event.target.value)} />
            </div>

            <div className="nc-grid nc-grid--2">
              <div className="field">
                <label className="field-label" htmlFor="d3-rel-base">
                  Базовая ветка
                </label>
                <div className="select-wrap">
                  <select className="select" id="d3-rel-base" value={base} onChange={(event) => setBase(event.target.value)}>
                    <option value="dev">dev</option>
                    <option value="main">main</option>
                  </select>
                  <i className="i i-chev-down" aria-hidden="true" />
                </div>
              </div>
              <div className="field">
                <span className="field-label">id релиза</span>
                <span className="mono release-id-preview">{id || '—'}</span>
              </div>
            </div>

            <label className="switch">
              <input type="checkbox" checked={lockScope} onChange={() => setLockScope(!lockScope)} />
              <span className="switch-track" />
              <span>Закрепить скоуп сразу (Pre-release карточек: {preCards})</span>
            </label>

            <p className="notice">
              <i className="i i-flag" aria-hidden="true" />
              Создание релиза переключит доску в режим «Релиз» на ветке {id || '—'} от {base}. Скоуп закрепляется кнопкой
              в строке статуса; до закрепления проверки не запускаются.
            </p>
          </form>
        </div>

        <div className="modal-foot">
          <span className="nc-foot-hint">Релиз появится в свитчере доски.</span>
          <div className="modal-actions">
            <button className="btn btn-secondary" type="button" onClick={closeModal}>
              Отмена
            </button>
            <button className="btn btn-primary" type="button" onClick={submit}>
              <i className="i i-flag" aria-hidden="true" />
              Создать релиз
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
