/* Релизы панели: список релизов и карточки релиза (§12) и контракт инструмента
   releases_list поверх общего конверта {ok,...} (Приложение F). Инструмент ещё не
   объявлен в toolContract панели, поэтому по умолчанию работает мок-бэкенд в памяти:
   экран не выдумывает данные сам, а ходит через тот же протокол вызовов, что и
   к настоящему серверу. */

import { errorFromEnvelope, malformedError, type ToolError } from './errors';
import type { SuccessEnvelope, ToolEnvelope } from './toolContract';
import type { JsonObject, JsonValue } from './types';

/* ---------- релиз и его карточки ---------- */

export const RELEASE_STATUSES = ['planned', 'in_progress', 'published', 'archived'] as const;
export type ReleaseStatus = (typeof RELEASE_STATUSES)[number];

export const RELEASE_STATUS_LABELS: Record<ReleaseStatus, string> = {
  planned: 'запланирован',
  in_progress: 'в работе',
  published: 'опубликован',
  archived: 'в архиве',
};

export function isReleaseStatus(value: unknown): value is ReleaseStatus {
  return typeof value === 'string' && (RELEASE_STATUSES as readonly string[]).includes(value);
}

export interface Release {
  /** id релиза: rel-18.12 */
  id: string;
  /** версия: 1.5.0 */
  version: string;
  status: ReleaseStatus;
  /** ISO начала релиза; null - ещё не начат */
  startedAt: string | null;
  /** ISO публикации; null - ещё не опубликован */
  publishedAt: string | null;
  /** сколько карточек в релизе: сходится со списком карточек ответа */
  cardCount: number;
}

export interface ReleaseCard {
  cardId: string;
  title: string;
  /** колонка доски: triage / todo / in_progress / ... */
  column: string;
}

/** Подписи колонок доски для карточек релиза: неизвестная колонка показывается как есть. */
export const RELEASE_CARD_COLUMN_LABELS: Record<string, string> = {
  triage: 'Triage',
  todo: 'Todo',
  in_progress: 'In Progress',
  review: 'Review',
  testing: 'Testing',
  pre_release: 'Pre-release',
  done: 'Done',
  archive: 'Archive',
};

export function columnLabel(column: string): string {
  return RELEASE_CARD_COLUMN_LABELS[column] ?? column;
}

/* ---------- правила экрана ---------- */

/** Текущий релиз: выбранный, а если его больше нет в списке - первый; пустой список - null. */
export function currentRelease(releases: readonly Release[], selectedId: string | null): Release | null {
  if (!releases.length) return null;
  return releases.find((release) => release.id === selectedId) ?? releases[0];
}

export interface ReleasesKpi {
  /** всего релизов в списке */
  total: number;
  /** релизов со статусом published */
  published: number;
  /** карточек в текущем релизе */
  cards: number;
}

/** KPI экрана: одно правило для плиток и подписей, без пересчёта в компоненте. */
export function releasesKpi(
  releases: readonly Release[],
  cards: Readonly<Record<string, readonly ReleaseCard[]>>,
  selectedId: string | null,
): ReleasesKpi {
  return {
    total: releases.length,
    published: releases.filter((release) => release.status === 'published').length,
    cards: selectedId ? cards[selectedId]?.length ?? 0 : 0,
  };
}

/** Дата ISO -> «дд.мм.гггг» по местному времени; null или мусор - прочерк. */
export function formatReleaseDate(iso: string | null): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return day + '.' + month + '.' + date.getFullYear();
}

/* ---------- контракт инструмента releases_list ---------- */

export type ReleasesListArgs = Record<string, never>;

export interface ReleasesToolArgs {
  releases_list: ReleasesListArgs;
}

export type ReleasesToolName = keyof ReleasesToolArgs;

/** Транспорт releases_*: тот же конверт {ok,...}, что у ToolTransport панели. */
export interface ReleasesToolTransport {
  call<K extends ReleasesToolName>(name: K, args: ReleasesToolArgs[K]): Promise<ToolEnvelope>;
}

export interface ReleasesPage {
  releases: Release[];
  /** Карточки по id релиза: ключ есть у каждого релиза, пусть и с пустым массивом. */
  cards: Record<string, ReleaseCard[]>;
}

export interface ReleasesApi {
  list(input?: ReleasesListArgs): Promise<ReleasesPage>;
}

/* ---------- разбор конверта ---------- */

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function textField(value: JsonObject, key: string, what: string): string {
  const field = value[key];
  if (typeof field !== 'string' || !field) throw malformedError(what + ': нет поля ' + key);
  return field;
}

function dateOrNull(value: JsonObject, key: string, what: string): string | null {
  const field = value[key];
  if (field === null || field === undefined) return null;
  if (typeof field !== 'string' || Number.isNaN(Date.parse(field))) throw malformedError(what + ': ' + key + ' - не дата ISO');
  return field;
}

function parseRelease(value: unknown): Release {
  if (!isObject(value)) throw malformedError('Релиз - не объект');
  const id = textField(value, 'id', 'У релиза');
  const what = 'У релиза ' + id;
  const version = textField(value, 'version', what);
  const status = value.status;
  if (!isReleaseStatus(status)) throw malformedError(what + ' неизвестный статус: ' + String(status));
  const cardCount = value.cardCount;
  if (typeof cardCount !== 'number' || !Number.isInteger(cardCount) || cardCount < 0) {
    throw malformedError(what + ' cardCount - не целое неотрицательное число');
  }
  return { id, version, status, startedAt: dateOrNull(value, 'startedAt', what), publishedAt: dateOrNull(value, 'publishedAt', what), cardCount };
}

function parseCard(value: unknown, releaseId: string): ReleaseCard {
  if (!isObject(value)) throw malformedError('Карточка релиза ' + releaseId + ' - не объект');
  const cardId = textField(value, 'cardId', 'У карточки релиза ' + releaseId);
  const title = value.title;
  if (typeof title !== 'string') throw malformedError('У карточки ' + cardId + ' нет title');
  return { cardId, title, column: textField(value, 'column', 'У карточки ' + cardId) };
}

function parseCards(value: unknown, releases: readonly Release[]): Record<string, ReleaseCard[]> {
  if (!isObject(value)) throw malformedError('Ответ releases_list без карточек релизов');
  const known = new Map(releases.map((release) => [release.id, release]));
  const cards: Record<string, ReleaseCard[]> = {};
  for (const [releaseId, raw] of Object.entries(value)) {
    const release = known.get(releaseId);
    if (!release) throw malformedError('Карточки релиза ' + releaseId + ', которого нет в списке');
    if (!Array.isArray(raw)) throw malformedError('Карточки релиза ' + releaseId + ' - не массив');
    const list = raw.map((item) => parseCard(item, releaseId));
    const seen = new Set<string>();
    for (const card of list) {
      if (seen.has(card.cardId)) throw malformedError('Карточка ' + card.cardId + ' повторяется в релизе ' + releaseId);
      seen.add(card.cardId);
    }
    if (release.cardCount !== list.length) {
      throw malformedError('У релиза ' + releaseId + ' cardCount ' + release.cardCount + ' не сходится с карточками (' + list.length + ')');
    }
    cards[releaseId] = list;
  }
  for (const release of releases) {
    if (!(release.id in cards)) throw malformedError('У релиза ' + release.id + ' нет списка карточек');
  }
  return cards;
}

export function createReleasesApi(transport: ReleasesToolTransport = createMockReleasesTransport()): ReleasesApi {
  return {
    async list(input = {}) {
      const envelope = await transport.call('releases_list', input);
      if (!envelope.ok) throw errorFromEnvelope(envelope);
      if (!Array.isArray(envelope.releases)) throw malformedError('Ответ releases_list без списка релизов');
      const releases = envelope.releases.map(parseRelease);
      const ids = new Set<string>();
      for (const release of releases) {
        if (ids.has(release.id)) throw malformedError('Релиз ' + release.id + ' повторяется в ответе');
        ids.add(release.id);
      }
      return { releases, cards: parseCards(envelope.cards, releases) };
    },
  };
}

/* ---------- мок-бэкенд ---------- */

export interface MockReleasesState {
  releases: Release[];
  cards: Record<string, ReleaseCard[]>;
}

export interface MockReleasesSeed {
  releases?: Release[];
  cards?: Record<string, ReleaseCard[]>;
}

export interface MockReleaseCall {
  name: ReleasesToolName;
  args: unknown;
}

export interface MockReleasesTransport extends ReleasesToolTransport {
  calls(): readonly MockReleaseCall[];
  failNext(name: ReleasesToolName, error: ToolError): void;
  snapshot(): MockReleasesState;
}

/** Демо-карточки: у каждого релиза свой набор колонок, у запланированного - пусто. */
export const SEED_RELEASE_CARDS: Record<string, ReleaseCard[]> = {
  'rel-18.12': [
    { cardId: 'k5159', title: 'Панель: экран «Релизы»', column: 'in_progress' },
    { cardId: 'k5148', title: 'Панель: KPI релизов', column: 'review' },
    { cardId: 'k5151', title: 'ADR 0001: SQLite - единственный писатель', column: 'pre_release' },
  ],
  'rel-17.12': [
    { cardId: 'k5096', title: 'Очередь Review: разгрузка', column: 'done' },
    { cardId: 'k5093', title: 'Таб «Агенты» в шапке', column: 'done' },
  ],
  'rel-19.12': [],
  'rel-16.12': [
    { cardId: 'k4955', title: 'Маршруты настроек', column: 'archive' },
  ],
};

/** cardCount выводится из карточек: демо-снимок не расходится сам с собой. */
const seedRelease = (release: Omit<Release, 'cardCount'>): Release => ({
  ...release,
  cardCount: SEED_RELEASE_CARDS[release.id]?.length ?? 0,
});

export const SEED_RELEASES: Release[] = [
  seedRelease({ id: 'rel-18.12', version: '1.5.0', status: 'in_progress', startedAt: '2026-12-18T06:00:00Z', publishedAt: null }),
  seedRelease({ id: 'rel-17.12', version: '1.4.0', status: 'published', startedAt: '2026-12-17T05:30:00Z', publishedAt: '2026-12-17T15:10:00Z' }),
  seedRelease({ id: 'rel-19.12', version: '1.6.0', status: 'planned', startedAt: null, publishedAt: null }),
  seedRelease({ id: 'rel-16.12', version: '1.3.0', status: 'archived', startedAt: '2026-12-15T09:00:00Z', publishedAt: '2026-12-16T10:00:00Z' }),
];

function wire(value: unknown): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue;
}

function ok(fields: JsonObject = {}): SuccessEnvelope {
  return { ok: true, ...fields };
}

/**
 * Мок-бэкенд releases_list: состояние релизов в памяти, ответы в том же конверте,
 * что у сервера. Замена на настоящий транспорт не меняет экран.
 */
export function createMockReleasesTransport(options: { seed?: MockReleasesSeed } = {}): MockReleasesTransport {
  const state: MockReleasesState = {
    releases: JSON.parse(JSON.stringify(options.seed?.releases ?? SEED_RELEASES)) as Release[],
    cards: JSON.parse(JSON.stringify(options.seed?.cards ?? SEED_RELEASE_CARDS)) as Record<string, ReleaseCard[]>,
  };
  const failures = new Map<ReleasesToolName, ToolError[]>();
  const log: MockReleaseCall[] = [];

  const handlers: { [K in ReleasesToolName]: (args: ReleasesToolArgs[K]) => ToolEnvelope } = {
    releases_list: () => ok({ releases: wire(state.releases), cards: wire(state.cards) }),
  };

  const call = async <K extends ReleasesToolName>(name: K, args: ReleasesToolArgs[K]): Promise<ToolEnvelope> => {
    log.push({ name, args });
    const queued = failures.get(name);
    const injected = queued?.shift();
    if (injected) throw injected;
    return handlers[name](args);
  };

  return {
    call,
    calls() {
      return log;
    },
    failNext(name, error) {
      const queue = failures.get(name) ?? [];
      queue.push(error);
      failures.set(name, queue);
    },
    snapshot() {
      return JSON.parse(JSON.stringify(state)) as MockReleasesState;
    },
  };
}
