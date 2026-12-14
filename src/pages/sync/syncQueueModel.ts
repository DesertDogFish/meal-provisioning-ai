/**
 * Модель экрана «Синхронизация» (m-sync.html) — чистые функции без React:
 * очередь IndexedDB → строки секций, статус-hero и записи журнала.
 *
 * Макет показывает демо-дифы («Порции 2 → 3»). В реальной очереди лежит итоговый
 * payload, а не пара «было → стало», поэтому строки честно показывают действие,
 * тип сущности и число попыток, а не выдуманный диф. См. «Не подтверждено»
 * в tasks/mock-port-settings.md.
 */
import type { SyncJournalRow, SyncQueueItem } from '../../db/schema';
import type { PendingChecklistScope } from '../../sync/pendingCount';
import { stuckDetail } from '../../sync/syncJournal';
import { pluralize } from '../../utils/pluralize';

export type QueueRowKind = 'stuck' | 'pending';
export type QueueIcon = 'alert' | 'calendar' | 'list' | 'utensils';
export type QueueAction = 'retry' | 'remove' | 'trip';

export interface QueueDetail {
  n: string;
  v: string;
  /** Тон значения, если строка показывает diff: добавлено/удалено/изменено. */
  k?: 'to' | 'add' | 'del';
}

export interface QueueRow {
  id: string;
  kind: QueueRowKind;
  icon: QueueIcon;
  title: string;
  right: string;
  details: QueueDetail[];
  error?: string;
  tripId?: string;
  actions: QueueAction[];
  /** Элемент отправляется прямо сейчас: живая точка, без действий. */
  current?: boolean;
}

export interface QueueGroups {
  stuck: QueueRow[];
  pending: QueueRow[];
}

export interface JournalEntry {
  id: string;
  time: string;
  out: SyncJournalRow['outcome'];
  text: string;
  detail?: string;
}

export type HeroTone = 'danger' | 'ok' | 'warn' | 'accent';
export type HeroState = 'default' | 'empty' | 'offline' | 'syncing' | 'auth' | 'stuck' | 'pendingOnly';

/**
 * Счётчик hero разбит на смысловые части, чтобы каждая имела свой
 * `data-testid` (sync-stuck-count / sync-pending-count), не теряя вид макета.
 * `text` — для случаев, где часть одна и не делится.
 */
export interface HeroCount {
  stuck?: string;
  pending?: string;
  text?: string;
}

export type HeroAction =
  | { kind: 'primary' | 'text'; label: string; act: 'sync' | 'check' }
  | { kind: 'link'; label: string; to: string };

export interface HeroModel {
  state: HeroState;
  tone: HeroTone;
  icon: QueueIcon | 'check' | 'refresh' | 'cloudOff' | 'login';
  title: string;
  sub: string;
  count?: HeroCount;
  hint?: string;
  action?: HeroAction;
}

const ENTITY_LABEL: Record<SyncQueueItem['entityType'], string> = {
  product: 'Продукт',
  recipe: 'Блюдо',
  trip: 'Поход',
  meal: 'Приём',
  shopping: 'Закупка',
  checklist: 'Чек-лист',
  composition: 'Состав приёма',
  manual: 'Ручная позиция',
  amountOverride: 'Количество',
  priceOverride: 'Чек по позиции',
  checksGrand: 'Сумма чека',
};

const ACTION_LABEL: Record<SyncQueueItem['action'], string> = {
  create: 'создание',
  update: 'изменение',
  delete: 'удаление',
  // k2926: «Блюдо · в любимые» / «Блюдо · из любимых» в очереди синхронизации.
  favorite: 'в любимые',
  unfavorite: 'из любимых',
  move: 'перемещение',
};

const ICON_BY_TYPE: Record<SyncQueueItem['entityType'], QueueIcon> = {
  product: 'list',
  recipe: 'utensils',
  trip: 'calendar',
  meal: 'calendar',
  shopping: 'list',
  checklist: 'list',
  composition: 'utensils',
  manual: 'list',
  amountOverride: 'list',
  priceOverride: 'list',
  checksGrand: 'list',
};

/** Статусы, после которых элемент уходит в карантин (см. retryPolicy). */
const QUARANTINE_STATUSES: ReadonlySet<number> = new Set([400, 403, 422]);

function hhmm(date: Date): string {
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Время постановки в очередь: `timestamp` — мкс (Date.now() * 1000 + seq). */
export function queueTime(timestamp: number): string {
  return hhmm(new Date(Math.floor(timestamp / 1000)));
}

/** Время записи журнала: `at` уже в миллисекундах (Date.now()). */
export function journalTime(at: number): string {
  return hhmm(new Date(at));
}

/**
 * «Застряло» = карантин, а не любой ретрай: отметка `stuckAt` или HTTP-статус,
 * после которого повтор сам не поможет (400/403/422). Обычная ошибка 5xx с
 * `retries > 0` остаётся в «Ждут отправки» и уходит следующим прогоном.
 */
export function isStuckItem(item: SyncQueueItem): boolean {
  if (item.stuckAt != null) return true;
  return item.lastHttpStatus != null && QUARANTINE_STATUSES.has(item.lastHttpStatus);
}

/** Ждёт повторного входа: сессия истекла, данные сохранены. */
export function isAuthItem(item: SyncQueueItem): boolean {
  return item.needsAuth === true;
}

/** Строка, которую нельзя отправить обычным ретраем: карантин или ожидание входа. */
export function isBlockedItem(item: SyncQueueItem): boolean {
  return isStuckItem(item) || isAuthItem(item);
}

/** Поход, к которому относится правка (для ссылки «Открыть поход»).
 *
 * Ссылка на поход уместна только если сущность действительно trip-scoped:
 *  - `trip`/`shopping`/`checklist`/`checksGrand` — entityId = id похода;
 *  - `manual` — entityId = `tripId` (create) или `tripId/<itemId>` (update/delete);
 *  - `meal`/`composition`/`amountOverride`/`priceOverride` — entityId =
 *    `tripId/<вложенный id>`.
 * У `product`/`recipe` entityId — id продукта/блюда, а не похода: раньше он
 * подставлялся как tripId и в очереди появлялась мёртвая ссылка
 * `/trips/{productId}` (в макете такого контрола нет). Без реального
 * `payload.tripId` для них возвращаем `undefined`.
 */
export function tripIdOf(item: SyncQueueItem): string | undefined {
  const fromPayload = item.payload?.tripId;
  if (typeof fromPayload === 'string' && fromPayload.trim()) return fromPayload.trim();

  const id = String(item.entityId ?? '').trim();
  if (!id) return undefined;

  return tripIdFromEntity(item.entityType, id);
}

/** Поход из entityType/entityId, когда payload.tripId не задан (см. tripIdOf). */
function tripIdFromEntity(entityType: SyncQueueItem['entityType'], id: string): string | undefined {
  switch (entityType) {
    case 'trip':
    case 'shopping':
    case 'checklist':
    case 'checksGrand':
      return id;
    case 'manual': {
      // create кладёт в entityId сам поход, update/delete — `tripId/itemId`:
      // поход всегда первый сегмент.
      const [tripId] = id.split('/');
      return tripId?.trim() || undefined;
    }
    case 'meal':
    case 'composition':
    case 'amountOverride':
    case 'priceOverride': {
      const [tripId, rest] = id.split('/');
      const first = tripId?.trim();
      return first && rest ? first : undefined;
    }
    default:
      return undefined;
  }
}

function titleOf(item: SyncQueueItem): string {
  const name = item.payload?.name;
  if (typeof name === 'string' && name.trim()) return name.trim();
  return `${ENTITY_LABEL[item.entityType]} · ${ACTION_LABEL[item.action]}`;
}

function detailsOf(item: SyncQueueItem): QueueDetail[] {
  const out: QueueDetail[] = [
    { n: 'Действие', v: ACTION_LABEL[item.action] },
    { n: 'Тип', v: ENTITY_LABEL[item.entityType] },
  ];
  if (item.retries > 0) out.push({ n: 'Попыток', v: String(item.retries) });
  if (item.needsAuth) out.push({ n: 'Статус', v: 'нужен вход' });
  return out;
}

/**
 * Человеческая причина вместо сырого `lastError` (в нём бывают «sync: HTTP 422»
 * и стек). Тексты статусов живут в одном месте — `syncJournal.stuckDetail`.
 */
export function errorTextOf(item: SyncQueueItem): string | undefined {
  if (item.lastHttpStatus != null || item.needsAuth) {
    return stuckDetail({
      status: item.lastHttpStatus ?? null,
      needsAuth: item.needsAuth,
      exhausted: item.stuckAt != null,
    });
  }
  if (item.lastError) return 'Не удалось отправить правку. Повторим позже.';
  return undefined;
}

export function toQueueRow(item: SyncQueueItem, currentItemId?: string | null): QueueRow {
  const kind: QueueRowKind = isBlockedItem(item) ? 'stuck' : 'pending';
  const current = item.id === currentItemId;
  const tripId = tripIdOf(item);
  const actions: QueueAction[] = current
    ? []
    : kind === 'stuck'
      ? ['retry', 'remove']
      : [];
  if (!current && tripId) actions.push('trip');
  return {
    id: item.id,
    kind,
    icon: kind === 'stuck' ? 'alert' : ICON_BY_TYPE[item.entityType],
    title: titleOf(item),
    right: current ? '' : queueTime(item.timestamp),
    details: detailsOf(item),
    error: errorTextOf(item),
    tripId,
    actions,
    current,
  };
}

export function buildQueueGroups(items: SyncQueueItem[], currentItemId?: string | null): QueueGroups {
  const stuck: QueueRow[] = [];
  const pending: QueueRow[] = [];
  for (const item of items) {
    const row = toQueueRow(item, currentItemId);
    (row.kind === 'stuck' ? stuck : pending).push(row);
  }
  return { stuck, pending };
}

/** Подпись сущности в журнале: только человеческое имя, без технических id. */
function entityLabelOf(entityType: string): string {
  if (Object.prototype.hasOwnProperty.call(ENTITY_LABEL, entityType)) {
    return ENTITY_LABEL[entityType as SyncQueueItem['entityType']];
  }
  return 'Правка';
}

/** Запись реального журнала синка → строка экрана. Формат detail уже готов в syncJournal. */
export function journalEntryOf(row: SyncJournalRow): JournalEntry {
  return {
    id: row.id,
    time: journalTime(row.at),
    out: row.outcome,
    text: entityLabelOf(row.entityType),
    detail: row.detail,
  };
}

/**
 * k1718: строки «ждут отправки» для правок своего канала («взято»/факт).
 *
 * У них может не быть записи в общей очереди (факт) или она одна на набор
 * («взято»), поэтому строки строятся из тех же dirty-областей, что считает
 * баннер. Дедуп: если по походу уже есть `checklist`-элемент, отдельная строка
 * «взято» не нужна — это одна и та же правка. Действий «Повторить/Снять» нет:
 * досылкой владеет канал этапа, откат живёт в очереди.
 */
export function dirtyScopeRows(
  items: readonly SyncQueueItem[],
  dirtyScopes: readonly PendingChecklistScope[],
): QueueRow[] {
  const queuedChecklist = new Set(
    items.filter((i) => i.entityType === 'checklist').map((i) => i.entityId),
  );
  const seen = new Set<string>();
  const rows: QueueRow[] = [];
  for (const scope of dirtyScopes) {
    const key = `${scope.scope}:${scope.tripId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (scope.scope === 'bought' && queuedChecklist.has(scope.tripId)) continue;
    rows.push({
      id: `dirty:${key}`,
      kind: 'pending',
      icon: 'list',
      title: scope.scope === 'bought' ? 'Чек-лист · изменение' : 'Факт. количество · изменение',
      right: '',
      details: [
        { n: 'Действие', v: ACTION_LABEL.update },
        { n: 'Тип', v: scope.scope === 'bought' ? 'Чек-лист' : 'Факт. количество' },
        { n: 'Статус', v: 'ждёт отправки' },
      ],
      tripId: scope.tripId,
      actions: ['trip'],
    });
  }
  return rows;
}

function pluralRu(n: number, forms: [string, string, string]): string {
  return `${n} ${pluralize(n, forms)}`;
}

export interface HeroInput {
  online: boolean;
  syncing: boolean;
  stuck: number;
  pending: number;
  /** Сколько элементов ждут повторного входа. */
  auth: number;
  lastRunAt: number | null;
  /** Прогресс текущего прогона (SyncState.runDone/runTotal). */
  runDone?: number;
  runTotal?: number;
}

export function buildHero({
  online, syncing, stuck, pending, auth, lastRunAt, runDone = 0, runTotal = 0,
}: HeroInput): HeroModel {
  const waiting = stuck + pending;

  if (!online) {
    return {
      state: 'offline',
      tone: 'warn',
      icon: 'cloudOff',
      title: 'Нет связи',
      sub: 'Правки сохранены на устройстве. Отправим, когда появится сеть.',
      count: waiting > 0 ? { pending: `${waiting} ждут отправки` } : undefined,
      hint: 'Сеть появится — отправим сами',
    };
  }

  if (syncing) {
    return {
      state: 'syncing',
      tone: 'accent',
      icon: 'refresh',
      title: 'Синхронизируем…',
      sub: runTotal > 0
        ? `Отправлено ${runDone} из ${runTotal}.`
        : 'Отправляем сохранённые правки на сервер.',
      count: pending > 0 ? { pending: `Осталось ${pending}` } : undefined,
      hint: 'Обычно это несколько секунд',
    };
  }

  if (auth > 0) {
    return {
      state: 'auth',
      tone: 'warn',
      icon: 'login',
      title: 'Нужно войти',
      sub: 'Сессия истекла. Правки сохранены и уйдут после входа.',
      count: waiting > 0 ? { pending: `${waiting} ждут отправки` } : undefined,
      action: { kind: 'link', label: 'Войти', to: '/login' },
    };
  }

  if (stuck > 0) {
    const sub = stuck === 1
      ? 'Одна правка не ушла. Остальное отправим сами.'
      : `${pluralRu(stuck, ['правка', 'правки', 'правок'])} не ${pluralize(stuck, ['ушла', 'ушли', 'ушли'])}. Остальное отправим сами.`;
    const common = {
      tone: 'danger' as const,
      icon: 'alert' as const,
      sub,
      count: {
        stuck: `${stuck} не отправлено`,
        ...(pending > 0 ? { pending: `${pending} ждут` } : {}),
      },
      action: { kind: 'primary' as const, label: 'Синхронизировать', act: 'sync' as const },
    };
    return pending > 0
      ? { state: 'default', title: 'Не всё отправлено', ...common }
      : { state: 'stuck', title: 'Нужно решение', ...common };
  }

  if (pending > 0) {
    return {
      state: 'pendingOnly',
      tone: 'warn',
      icon: 'refresh',
      title: 'Ждут отправки',
      sub: 'Сохранены на устройстве. Уйдём автоматически или по кнопке.',
      count: { pending: `${pending} ждут отправки` },
      action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
    };
  }

  const last = lastRunAt ? journalTime(lastRunAt) : '';
  return {
    state: 'empty',
    tone: 'ok',
    icon: 'check',
    title: 'Всё отправлено',
    sub: last ? `Последняя отправка — ${last}.` : 'Очередь пуста — всё на сервере.',
    action: { kind: 'text', label: 'Проверить снова', act: 'check' },
  };
}
