/**
 * Модель экрана «Синхронизация» (m-sync.html) — чистые функции без React:
 * очередь IndexedDB → строки секций, статус-hero и записи журнала.
 *
 * Макет показывает демо-дифы («Порции 2 → 3»). В реальной очереди лежит итоговый
 * payload, а не пара «было → стало», поэтому строки честно показывают действие,
 * тип сущности и число попыток, а не выдуманный диф. См. «Не подтверждено»
 * в tasks/mock-port-settings.md.
 */
import type { SyncQueueItem } from '../../db/schema';
import type { SyncRunResult } from '../../sync/SyncManager';
import type { PendingChecklistScope } from '../../sync/pendingCount';
import { pluralize } from '../../utils/pluralize';

export type QueueRowKind = 'stuck' | 'pending';
export type QueueIcon = 'alert' | 'calendar' | 'list' | 'utensils';
export type QueueAction = 'retry' | 'remove' | 'trip';

export interface QueueDetail {
  n: string;
  v: string;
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
}

export interface QueueGroups {
  stuck: QueueRow[];
  pending: QueueRow[];
}

export interface JournalEntry {
  time: string;
  out: 'sent' | 'stuck' | 'merged' | 'dropped';
  text: string;
  detail?: string;
}

export type HeroTone = 'danger' | 'ok' | 'warn' | 'accent';
export type HeroState = 'offline' | 'syncing' | 'stuck' | 'pending' | 'empty';

export interface HeroAction {
  kind: 'primary' | 'text';
  label: string;
  act: 'sync' | 'check';
}

export interface HeroModel {
  state: HeroState;
  tone: HeroTone;
  icon: QueueIcon | 'check' | 'refresh' | 'cloudOff' | 'login';
  title: string;
  sub: string;
  count?: string;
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

/** Время постановки в очередь: `timestamp` — мкс (Date.now() * 1000 + seq). */
export function queueTime(timestamp: number): string {
  const d = new Date(Math.floor(timestamp / 1000));
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function isStuckItem(item: SyncQueueItem): boolean {
  return Boolean(item.lastError) || item.retries > 0 || Boolean(item.needsAuth);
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

  switch (item.entityType) {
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

export function toQueueRow(item: SyncQueueItem): QueueRow {
  const kind: QueueRowKind = isStuckItem(item) ? 'stuck' : 'pending';
  const tripId = tripIdOf(item);
  const actions: QueueAction[] = kind === 'stuck' ? ['retry', 'remove'] : [];
  if (tripId) actions.push('trip');
  return {
    id: item.id,
    kind,
    icon: kind === 'stuck' ? 'alert' : ICON_BY_TYPE[item.entityType],
    title: titleOf(item),
    right: queueTime(item.timestamp),
    details: detailsOf(item),
    error: item.lastError ? String(item.lastError).slice(0, 240) : undefined,
    tripId,
    actions,
  };
}

export function buildQueueGroups(items: SyncQueueItem[]): QueueGroups {
  const stuck: QueueRow[] = [];
  const pending: QueueRow[] = [];
  for (const item of items) {
    const row = toQueueRow(item);
    (row.kind === 'stuck' ? stuck : pending).push(row);
  }
  return { stuck, pending };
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
  lastRunAt: number | null;
}

export function buildHero({ online, syncing, stuck, pending, lastRunAt }: HeroInput): HeroModel {
  if (!online) {
    return {
      state: 'offline',
      tone: 'warn',
      icon: 'cloudOff',
      title: 'Нет связи',
      sub: 'Правки сохранены на устройстве. Отправим, когда появится сеть.',
      count: stuck + pending > 0 ? `${stuck + pending} ждут отправки` : undefined,
      hint: 'Сеть появится — отправим сами',
    };
  }

  if (syncing) {
    return {
      state: 'syncing',
      tone: 'accent',
      icon: 'refresh',
      title: 'Синхронизируем…',
      sub: 'Отправляем сохранённые правки на сервер.',
      count: stuck + pending > 0 ? `Осталось ${stuck + pending}` : undefined,
      hint: 'Обычно это несколько секунд',
    };
  }

  if (stuck > 0) {
    const sub = stuck === 1
      ? 'Одна правка не ушла. Остальное отправим сами.'
      : `${pluralRu(stuck, ['правка', 'правки', 'правок'])} не ${pluralize(stuck, ['ушла', 'ушли', 'ушли'])}. Остальное отправим сами.`;
    return {
      state: 'stuck',
      tone: 'danger',
      icon: 'alert',
      title: 'Не всё отправлено',
      sub,
      count: [`${stuck} не отправлено`, pending > 0 ? `${pending} ждут` : ''].filter(Boolean).join(' · '),
      action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
    };
  }

  if (pending > 0) {
    return {
      state: 'pending',
      tone: 'warn',
      icon: 'refresh',
      title: 'Ждут отправки',
      sub: 'Сохранены на устройстве. Уйдём автоматически или по кнопке.',
      count: `${pending} ждут отправки`,
      action: { kind: 'primary', label: 'Синхронизировать', act: 'sync' },
    };
  }

  const last = lastRunAt ? queueTime(lastRunAt * 1000) : '';
  return {
    state: 'empty',
    tone: 'ok',
    icon: 'check',
    title: 'Всё отправлено',
    sub: last ? `Последняя отправка — ${last}.` : 'Очередь пуста — всё на сервере.',
    action: { kind: 'text', label: 'Проверить снова', act: 'check' },
  };
}

export function nowTime(date = new Date()): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/** Записи журнала по итогам прогона: только то, что реально произошло. */
export function journalForRun(result: SyncRunResult, time = nowTime()): JournalEntry[] {
  const entries: JournalEntry[] = [];
  if (result.sent > 0) {
    entries.push({ time, out: 'sent', text: 'Синхронизация', detail: `Отправлено: ${result.sent}` });
  }
  if (result.dropped > 0) {
    entries.push({ time, out: 'dropped', text: 'Снято с учёта', detail: `Сервер не нашёл объект: ${result.dropped}` });
  }
  if (result.failed > 0) {
    entries.push({ time, out: 'stuck', text: 'Осталось в очереди', detail: `Не отправлено: ${result.failed}` });
  }
  return entries;
}
