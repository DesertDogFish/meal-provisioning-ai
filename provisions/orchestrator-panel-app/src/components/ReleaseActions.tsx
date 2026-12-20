/* D3 · релизные действия в шапке Pre-release: главная кнопка по состоянию + блокировка мержей. */
import { usePanel, type PreStage } from './panelStore';

interface MainAction {
  label: string;
  icon: string;
  disabled: boolean;
  tip?: string;
}

function mainAction(stage: PreStage, hasRelease: boolean, locked: boolean, blocked: boolean, autoMerge: boolean): MainAction {
  if (!hasRelease) return { label: 'Создать релиз', icon: 'i-plus', disabled: false };
  if (blocked) return { label: 'Мержи заблокированы', icon: 'i-lock', disabled: true, tip: 'Сними блокировку мержей' };
  if (!locked) return { label: 'Проверить релиз', icon: 'i-check', disabled: true, tip: 'Доступно после фиксации скоупа' };
  switch (stage) {
    case 'idle':
      return { label: 'Проверить релиз', icon: 'i-check', disabled: false, tip: 'tests · guard · lint на релизной ветке' };
    case 'checks-running':
      return { label: 'Проверяю…', icon: 'i-clock', disabled: true, tip: 'Проверки идут' };
    case 'checks-green':
      return { label: 'Залить', icon: 'i-arrow-up', disabled: false, tip: 'Пуш релизной ветки в origin' };
    case 'pushed':
      return { label: 'Создать ПР', icon: 'i-link', disabled: false, tip: 'ПР релизной ветки в dev' };
    case 'pr':
      return {
        label: 'Смержить ПР',
        icon: 'i-check',
        disabled: autoMerge,
        tip: autoMerge ? 'Авто-мерж включён' : 'Слить ПР в dev',
      };
    case 'merged':
      return { label: 'Релиз смержен', icon: 'i-check', disabled: true, tip: 'Создай следующий релиз' };
    default:
      return { label: 'Проверить релиз', icon: 'i-check', disabled: false };
  }
}

export function ReleaseActions() {
  const { state, preAction, toggleMerges, openReleaseModal } = usePanel();
  const release = state.releases.find((r) => r.id === state.activeRelease);
  const action = mainAction(state.prerelease.stage, Boolean(release), Boolean(release?.locked), state.prerelease.blocked, state.auto.merge);

  return (
    <>
      <div className="d1-col-actions">
        <button
          className={'btn btn-sm ' + (action.disabled ? 'btn-secondary' : 'btn-primary')}
          type="button"
          onClick={preAction}
          disabled={action.disabled}
          title={action.tip}
        >
          <i className={'i ' + action.icon} aria-hidden="true" />
          {action.label}
        </button>
        <button
          className={'btn-icon tip' + (state.prerelease.blocked ? ' is-danger' : '')}
          type="button"
          aria-pressed={state.prerelease.blocked}
          data-tip={state.prerelease.blocked ? 'Разблокировать мержи' : 'Заблокировать мержи'}
          aria-label={state.prerelease.blocked ? 'Разблокировать мержи' : 'Заблокировать мержи'}
          onClick={toggleMerges}
        >
          <i className="i i-lock" aria-hidden="true" />
        </button>
      </div>
      {state.prerelease.blocked ? (
        <div className="d1-frozen">
          <i className="i i-lock" aria-hidden="true" />
          Скоуп заморожен: мержи заблокированы
        </div>
      ) : null}
      {!release ? (
        <div className="d1-col-actions">
          <button className="btn btn-secondary btn-sm" type="button" onClick={openReleaseModal}>
            <i className="i i-plus" aria-hidden="true" />
            Создать релиз
          </button>
        </div>
      ) : null}
    </>
  );
}
