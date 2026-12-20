/* D3 · состояние мок-панели: доска, релиз, рычаги, уведомления, тосты.
   Один reducer на всю панель: экраны читают срез и шлют действия, а не правят DOM. */
import { createContext, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react';
import {
  COLUMNS,
  INITIAL_CARDS,
  INITIAL_EPIC_CHILDREN,
  INITIAL_NOTIFICATIONS,
  INITIAL_RELEASES,
  STAGE_COLUMNS,
  nextCardId,
  type CardStatus,
  type ColumnId,
  type EpicChild,
  type PanelCard,
  type PanelNotification,
  type Release,
} from './panelData';

export type PreStage = 'idle' | 'checks-running' | 'checks-green' | 'pushed' | 'pr' | 'merged';
export type AutoKey = 'push' | 'merge' | 'retries' | 'failover';
export type ToastKind = 'accent' | 'success' | 'warning' | 'danger';

export interface ToastAction {
  label: string;
  href?: string;
  /** клик открывает drawer этой карточки */
  cardId?: string;
}

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  text?: string;
  cardId?: string;
  /** до 2 действий в тосте; без них выводится «Открыть» (если есть карточка) и «Скрыть» */
  actions?: ToastAction[];
}

export type ModalState =
  | { kind: 'new-card'; columnId?: ColumnId; epicId?: string }
  | { kind: 'release' }
  | null;

export type ConfirmState =
  | { kind: 'move'; cardId: string; to: ColumnId; beforeId?: string | null }
  | { kind: 'push' }
  | null;

export interface PanelState {
  cards: PanelCard[];
  releases: Release[];
  activeRelease: string;
  mode: 'kanban' | 'release';
  intake: boolean;
  manual: boolean;
  stopped: boolean;
  auto: Record<AutoKey, boolean>;
  search: string;
  typeFilter: string | null;
  collapsed: Record<string, boolean>;
  epicOpen: Record<string, boolean>;
  epicChildren: Record<string, EpicChild[]>;
  prerelease: { stage: PreStage; blocked: boolean };
  drawerCardId: string | null;
  modal: ModalState;
  confirm: ConfirmState;
  toasts: Toast[];
  nextToast: number;
  notifications: PanelNotification[];
}

type Action =
  | { type: 'move-request'; cardId: string; to: ColumnId; beforeId?: string | null }
  | { type: 'move'; cardId: string; to: ColumnId; beforeId?: string | null }
  | { type: 'add-card'; card: PanelCard; epicId?: string }
  | { type: 'set-release'; id: string }
  | { type: 'set-mode'; mode: 'kanban' | 'release' }
  | { type: 'toggle-intake' }
  | { type: 'toggle-manual' }
  | { type: 'toggle-stop' }
  | { type: 'toggle-auto'; key: AutoKey }
  | { type: 'set-search'; value: string }
  | { type: 'set-type-filter'; value: string | null }
  | { type: 'toggle-column'; key: string }
  | { type: 'toggle-epic'; cardId: string }
  | { type: 'reorder-epic'; epicId: string; cardId: string; dir: -1 | 1 }
  | { type: 'create-release'; release: Release; activate: boolean }
  | { type: 'pre-action' }
  | { type: 'checks-green' }
  | { type: 'toggle-merges' }
  | { type: 'open-card'; id: string }
  | { type: 'close-card' }
  | { type: 'open-modal'; modal: NonNullable<ModalState> }
  | { type: 'close-modal' }
  | { type: 'confirm-yes' }
  | { type: 'confirm-no' }
  | { type: 'toast'; kind: ToastKind; title: string; text?: string; cardId?: string; actions?: ToastAction[] }
  | { type: 'dismiss-toast'; id: number }
  | { type: 'read-notifications' }
  | { type: 'read-notification'; id: string }
  | { type: 'notify'; notification: PanelNotification };

function initState(): PanelState {
  const collapsed: Record<string, boolean> = {};
  for (const col of COLUMNS) collapsed[col.id] = col.id === 'done' || col.id === 'archive';
  return {
    cards: INITIAL_CARDS,
    releases: INITIAL_RELEASES,
    activeRelease: '',
    mode: 'kanban',
    intake: true,
    manual: false,
    stopped: false,
    auto: { push: true, merge: true, retries: true, failover: false },
    search: '',
    typeFilter: null,
    collapsed,
    epicOpen: {},
    epicChildren: INITIAL_EPIC_CHILDREN,
    prerelease: { stage: 'idle', blocked: false },
    drawerCardId: null,
    modal: null,
    confirm: null,
    toasts: [],
    nextToast: 1,
    notifications: INITIAL_NOTIFICATIONS,
  };
}

function withToast(
  state: PanelState,
  kind: ToastKind,
  title: string,
  text?: string,
  extra: Pick<Toast, 'cardId' | 'actions'> = {},
): PanelState {
  const toast: Toast = { id: state.nextToast, kind, title, text, ...extra };
  return { ...state, nextToast: state.nextToast + 1, toasts: [...state.toasts, toast].slice(-4) };
}

/** Почему перенос запрещён или что требует подтверждения. null - перенос свободен. */
export function moveProblem(
  state: PanelState,
  card: PanelCard,
  to: ColumnId,
): { kind: 'block' | 'confirm'; text: string } | null {
  if (card.columnId === to) return null;
  if (card.columnId === 'archive') return { kind: 'block', text: 'Из Archive карточку вернуть нельзя' };
  if (to === 'archive' && card.columnId !== 'done') return { kind: 'block', text: 'Archive только из Done' };
  if (!state.intake && card.columnId === 'triage') return { kind: 'block', text: 'Приём из Triage закрыт' };
  if (state.stopped && to === 'in_progress') return { kind: 'block', text: 'Стоп включён: этапы не берут новые карточки' };
  if (state.prerelease.blocked && to === 'pre_release') return { kind: 'block', text: 'Мержи заблокированы: скоуп заморожен' };
  if (state.activeRelease && STAGE_COLUMNS.includes(to) && card.release !== state.activeRelease) {
    return { kind: 'block', text: 'Вне скоупа релиза ' + state.activeRelease };
  }
  if (to === 'done') return { kind: 'confirm', text: 'manual_override: перенести ' + card.id + ' в Done?' };
  return null;
}

function reduceMove(state: PanelState, card: PanelCard, to: ColumnId, beforeId?: string | null): PanelState {
  const rest = state.cards.filter((c) => c.id !== card.id);
  const target = rest.filter((c) => c.columnId === to);
  const index = beforeId ? target.findIndex((c) => c.id === beforeId) : -1;
  const at = index >= 0 ? index : target.length;
  const placed: PanelCard = { ...card, columnId: to };
  const others = rest.filter((c) => c.columnId !== to);
  const nextColumn = [...target.slice(0, at), placed, ...target.slice(at)];
  const cards = COLUMNS.flatMap((col) => (col.id === to ? nextColumn : others.filter((c) => c.columnId === col.id)));
  return { ...state, cards };
}

function reducer(state: PanelState, action: Action): PanelState {
  switch (action.type) {
    case 'move-request': {
      const card = state.cards.find((c) => c.id === action.cardId);
      if (!card) return state;
      const problem = moveProblem(state, card, action.to);
      if (problem?.kind === 'block') return withToast(state, 'warning', 'Перенос заблокирован', problem.text);
      if (problem?.kind === 'confirm') {
        return { ...state, confirm: { kind: 'move', cardId: card.id, to: action.to, beforeId: action.beforeId } };
      }
      return reduceMove(state, card, action.to, action.beforeId);
    }
    case 'move': {
      const card = state.cards.find((c) => c.id === action.cardId);
      return card ? reduceMove(state, card, action.to, action.beforeId) : state;
    }
    case 'add-card': {
      const cards = [...state.cards, action.card];
      if (!action.epicId) return withToast({ ...state, cards }, 'success', 'Карточка создана', action.card.id + ' · ' + action.card.title);
      const children = state.epicChildren[action.epicId] ?? [];
      const epicChildren = {
        ...state.epicChildren,
        [action.epicId]: [...children, { cardId: action.card.id, order: children.length + 1 }],
      };
      return withToast({ ...state, cards, epicChildren }, 'success', 'Дочерняя карточка создана', action.card.id + ' · ордер ' + (children.length + 1));
    }
    case 'set-release':
      return {
        ...state,
        activeRelease: action.id,
        mode: action.id ? 'release' : 'kanban',
        prerelease: { ...state.prerelease, stage: 'idle' },
      };
    case 'set-mode':
      return { ...state, mode: action.mode, activeRelease: action.mode === 'kanban' ? '' : state.activeRelease };
    case 'toggle-intake':
      return withToast({ ...state, intake: !state.intake }, 'accent', state.intake ? 'Приём из Triage закрыт' : 'Приём из Triage открыт');
    case 'toggle-manual':
      return withToast({ ...state, manual: !state.manual }, 'accent', state.manual ? 'Ручной режим выключен' : 'Ручной режим включён', state.manual ? undefined : 'Релизные действия спросят подтверждение');
    case 'toggle-stop':
      return withToast(
        { ...state, stopped: !state.stopped },
        state.stopped ? 'success' : 'warning',
        state.stopped ? 'Стоп снят' : 'Стоп включён',
        state.stopped ? 'Этапы снова берут карточки' : 'Этапы не берут новые карточки',
      );
    case 'toggle-auto': {
      const on = !state.auto[action.key];
      const labels: Record<AutoKey, string> = { push: 'Авто-пуш', merge: 'Авто-мерж ПР', retries: 'Авто-ретраи', failover: 'Failover модели' };
      return withToast({ ...state, auto: { ...state.auto, [action.key]: on } }, 'accent', labels[action.key], on ? 'включено' : 'выключено');
    }
    case 'set-search':
      return { ...state, search: action.value };
    case 'set-type-filter':
      return { ...state, typeFilter: action.value };
    case 'toggle-column':
      return { ...state, collapsed: { ...state.collapsed, [action.key]: !state.collapsed[action.key] } };
    case 'toggle-epic':
      return { ...state, epicOpen: { ...state.epicOpen, [action.cardId]: !state.epicOpen[action.cardId] } };
    case 'reorder-epic': {
      const children = state.epicChildren[action.epicId] ?? [];
      const index = children.findIndex((c) => c.cardId === action.cardId);
      const swap = index + action.dir;
      if (index < 0 || swap < 0 || swap >= children.length) return state;
      const next = [...children];
      [next[index], next[swap]] = [next[swap], next[index]];
      return withToast(
        { ...state, epicChildren: { ...state.epicChildren, [action.epicId]: next.map((c, i) => ({ ...c, order: i + 1 })) } },
        'success',
        'Ордер эпика изменён',
        action.cardId + ' → позиция ' + (swap + 1),
      );
    }
    case 'create-release': {
      if (state.releases.some((r) => r.id === action.release.id && r.id)) {
        return withToast(state, 'warning', 'Релиз уже есть', action.release.label);
      }
      return withToast(
        {
          ...state,
          releases: [...state.releases, action.release],
          activeRelease: action.activate ? action.release.id : state.activeRelease,
          mode: action.activate ? 'release' : state.mode,
          prerelease: { stage: 'idle', blocked: false },
        },
        'success',
        'Релиз создан',
        action.release.label + (action.release.locked ? ' · скоуп закреплён' : ' · скоуп не закреплён'),
      );
    }
    case 'pre-action': {
      const release = state.releases.find((r) => r.id === state.activeRelease);
      const pr = state.prerelease;
      if (!release) return { ...state, modal: { kind: 'release' } };
      if (pr.blocked) return withToast(state, 'warning', 'Мержи заблокированы', 'Сними блокировку мержей');
      if (!release.locked) return withToast(state, 'warning', 'Скоуп не закреплён', 'Закрепи скоуп релиза, чтобы запустить проверки');
      if (pr.stage === 'idle') {
        return withToast({ ...state, prerelease: { ...pr, stage: 'checks-running' } }, 'accent', 'Проверки запущены', 'tests · guard · lint на релизной ветке');
      }
      if (pr.stage === 'checks-running') return withToast(state, 'accent', 'Проверки идут', 'Дождись результата');
      if (pr.stage === 'checks-green') {
        if (state.manual) return { ...state, confirm: { kind: 'push' } };
        return withToast({ ...state, prerelease: { ...pr, stage: 'pushed' } }, 'accent', 'Релиз залит', release.label + ' → origin');
      }
      if (pr.stage === 'pushed') {
        return withToast({ ...state, prerelease: { ...pr, stage: 'pr' } }, 'accent', 'ПР создан', 'PR #42 · ' + release.label + ' → dev');
      }
      if (pr.stage === 'pr') {
        if (state.auto.merge) return withToast(state, 'warning', 'Авто-мерж ПР включён', 'Выключи авто-мерж, чтобы смержить вручную');
        const cards = state.cards.map((c) =>
          c.columnId === 'pre_release' && (!release.id || c.release === release.id)
            ? { ...c, columnId: 'done' as ColumnId, status: 'done' as CardStatus }
            : c,
        );
        return withToast({ ...state, cards, prerelease: { ...pr, stage: 'merged' } }, 'success', 'Релиз смержен', 'PR #42 merged · карточки → Done');
      }
      return withToast(state, 'success', 'Релиз уже смержен', 'Создай следующий релиз');
    }
    case 'checks-green':
      if (state.prerelease.stage !== 'checks-running') return state;
      return withToast({ ...state, prerelease: { ...state.prerelease, stage: 'checks-green' } }, 'success', 'Проверки зелёные', 'tests 1200 passed / 0 failed · guard ok · lint ok');
    case 'toggle-merges': {
      const blocked = !state.prerelease.blocked;
      return withToast(
        { ...state, prerelease: { ...state.prerelease, blocked } },
        blocked ? 'warning' : 'success',
        blocked ? 'Мержи заблокированы' : 'Мержи разблокированы',
        blocked ? 'Скоуп релиза заморожен до снятия блокировки' : 'Можно пушить и мержить релиз',
      );
    }
    case 'open-card':
      return { ...state, drawerCardId: action.id };
    case 'close-card':
      return { ...state, drawerCardId: null };
    case 'open-modal':
      return { ...state, modal: action.modal };
    case 'close-modal':
      return { ...state, modal: null };
    case 'confirm-no':
      return { ...state, confirm: null };
    case 'confirm-yes': {
      const confirm = state.confirm;
      if (!confirm) return state;
      if (confirm.kind === 'move') {
        const card = state.cards.find((c) => c.id === confirm.cardId);
        const next = card ? reduceMove(state, card, confirm.to, confirm.beforeId) : state;
        return withToast({ ...next, confirm: null }, 'accent', 'Done подтверждён', confirm.cardId + ' · manual_override');
      }
      const release = state.releases.find((r) => r.id === state.activeRelease);
      return withToast(
        { ...state, confirm: null, prerelease: { ...state.prerelease, stage: 'pushed' } },
        'accent',
        'Релиз залит',
        (release?.label ?? 'release') + ' → origin (ручной режим подтверждён)',
      );
    }
    case 'toast':
      return withToast(state, action.kind, action.title, action.text, { cardId: action.cardId, actions: action.actions });
    case 'dismiss-toast':
      return { ...state, toasts: state.toasts.filter((t) => t.id !== action.id) };
    case 'read-notifications':
      return { ...state, notifications: state.notifications.map((n) => ({ ...n, read: true })) };
    case 'read-notification':
      return { ...state, notifications: state.notifications.map((n) => (n.id === action.id ? { ...n, read: true } : n)) };
    case 'notify':
      return { ...state, notifications: [action.notification, ...state.notifications].slice(0, 50) };
    default:
      return state;
  }
}

export interface PanelApi {
  state: PanelState;
  move: (cardId: string, to: ColumnId, beforeId?: string | null) => void;
  addCard: (card: PanelCard, epicId?: string) => void;
  setRelease: (id: string) => void;
  setMode: (mode: 'kanban' | 'release') => void;
  toggleIntake: () => void;
  toggleManual: () => void;
  toggleStop: () => void;
  toggleAuto: (key: AutoKey) => void;
  setSearch: (value: string) => void;
  setTypeFilter: (value: string | null) => void;
  toggleColumn: (key: string) => void;
  toggleEpic: (cardId: string) => void;
  reorderEpic: (epicId: string, cardId: string, dir: -1 | 1) => void;
  createRelease: (release: Release, activate: boolean) => void;
  preAction: () => void;
  toggleMerges: () => void;
  openCard: (id: string) => void;
  closeCard: () => void;
  openNewCard: (columnId?: ColumnId, epicId?: string) => void;
  openReleaseModal: () => void;
  closeModal: () => void;
  confirmYes: () => void;
  confirmNo: () => void;
  toast: (kind: ToastKind, title: string, text?: string, extra?: Pick<Toast, 'cardId' | 'actions'>) => void;
  dismissToast: (id: number) => void;
  readNotifications: () => void;
  readNotification: (id: string) => void;
  notify: (notification: PanelNotification) => void;
}

const PanelCtx = createContext<PanelApi | null>(null);

export function PanelProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initState);

  useEffect(() => {
    if (state.prerelease.stage !== 'checks-running') return;
    const timer = window.setTimeout(() => dispatch({ type: 'checks-green' }), 900);
    return () => window.clearTimeout(timer);
  }, [state.prerelease.stage]);

  const api = useMemo<PanelApi>(
    () => ({
      state,
      move: (cardId, to, beforeId) => dispatch({ type: 'move-request', cardId, to, beforeId }),
      addCard: (card, epicId) => dispatch({ type: 'add-card', card, epicId }),
      setRelease: (id) => dispatch({ type: 'set-release', id }),
      setMode: (mode) => dispatch({ type: 'set-mode', mode }),
      toggleIntake: () => dispatch({ type: 'toggle-intake' }),
      toggleManual: () => dispatch({ type: 'toggle-manual' }),
      toggleStop: () => dispatch({ type: 'toggle-stop' }),
      toggleAuto: (key) => dispatch({ type: 'toggle-auto', key }),
      setSearch: (value) => dispatch({ type: 'set-search', value }),
      setTypeFilter: (value) => dispatch({ type: 'set-type-filter', value }),
      toggleColumn: (key) => dispatch({ type: 'toggle-column', key }),
      toggleEpic: (cardId) => dispatch({ type: 'toggle-epic', cardId }),
      reorderEpic: (epicId, cardId, dir) => dispatch({ type: 'reorder-epic', epicId, cardId, dir }),
      createRelease: (release, activate) => dispatch({ type: 'create-release', release, activate }),
      preAction: () => dispatch({ type: 'pre-action' }),
      toggleMerges: () => dispatch({ type: 'toggle-merges' }),
      openCard: (id) => dispatch({ type: 'open-card', id }),
      closeCard: () => dispatch({ type: 'close-card' }),
      openNewCard: (columnId, epicId) => dispatch({ type: 'open-modal', modal: { kind: 'new-card', columnId, epicId } }),
      openReleaseModal: () => dispatch({ type: 'open-modal', modal: { kind: 'release' } }),
      closeModal: () => dispatch({ type: 'close-modal' }),
      confirmYes: () => dispatch({ type: 'confirm-yes' }),
      confirmNo: () => dispatch({ type: 'confirm-no' }),
      toast: (kind, title, text, extra) => dispatch({ type: 'toast', kind, title, text, ...extra }),
      dismissToast: (id) => dispatch({ type: 'dismiss-toast', id }),
      readNotifications: () => dispatch({ type: 'read-notifications' }),
      readNotification: (id) => dispatch({ type: 'read-notification', id }),
      notify: (notification) => dispatch({ type: 'notify', notification }),
    }),
    [state],
  );

  return <PanelCtx.Provider value={api}>{children}</PanelCtx.Provider>;
}

export function usePanel(): PanelApi {
  const api = useContext(PanelCtx);
  if (!api) throw new Error('usePanel: компонент вне PanelProvider');
  return api;
}

/** Доступность ребёнка эпика: первый всегда доступен, следующий ждёт Pre-release предыдущего. */
export function epicChildLock(children: EpicChild[], index: number, cards: PanelCard[]): { locked: boolean; reason?: string } {
  if (index === 0) return { locked: false };
  const prev = children[index - 1];
  const prevCard = cards.find((c) => c.id === prev.cardId);
  if (!prevCard) return { locked: true, reason: 'Предыдущей карточки нет на доске' };
  if (prevCard.columnId === 'pre_release' || prevCard.columnId === 'done') return { locked: false };
  return { locked: true, reason: 'Доступно после перехода ' + prev.cardId + ' в Pre-release' };
}

export { nextCardId };
export type { PanelNotification } from './panelData';
