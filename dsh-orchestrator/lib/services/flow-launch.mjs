// k5904: сервис запуска и закрытия потока по решению spawn_assigned.
//
// Запуск (buildFlowLaunch): собирает бриф из карточки (k5967: сжатая выжимка для кодера) +
// Соул/вставки роли и активных инжект-правил store (k5895/k5902), сохраняет версию брифа в store.briefs
// и отдаёт готовые данные для субагента (name/cwd/prompt/agentOptions). Worktree+lease
// выделяет spawn-сервис до назначения (allocateWorktree в chooseForStage), замер
// открывается в applyAssignment; закрытие замера - lifecycle по subagent/end, снос
// worktree и lease - cleanupCardWorktrees при переводе карточки в Done.
// k5966: бриф кодера - «только код» (границы, тесты среза, отчёт), без обвязки коммита/мержа.
import {
  composeBrief, getInsertions, getSoul, soulRoleOf,
} from '../role-soul.mjs';
import { createWorktreeTools } from '../tools/worktree.mjs';
import { readLeases } from '../worktree-lease.mjs';
import {
  CODER_BOUNDARY_LINE, CODER_NO_PROCESS_LINE, CODER_REPORT_LINE, cardBriefDigest,
  mentionedFiles, renderCoderTestLines, sliceTestCommands,
} from '../process/coder-brief.mjs';
import { renderRoleCraftBlock } from '../process/role-craft.mjs';
import { renderProjectSkillsLine } from '../process/bundle-skills.mjs';
import { resolveLeaseFile } from './handover.mjs';
import { storeInjectSource } from './inject-source.mjs';

const ROLE_LIST = Object.freeze(['coder', 'reviewer', 'tester']);

const textOf = (value, name) => {
  if (typeof value !== 'string' || !value.trim()) throw new TypeError(name + ': непустая строка обязательна');
  return value.trim();
};

const clip = (text, max = 80) => {
  const value = String(text ?? '').trim();
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
};

/** provider/model из строки модели пула -> agentOptions DSH ({provider, model}). */
export function modelAgentOptions(model) {
  if (typeof model !== 'string') return undefined;
  const value = model.trim();
  const slash = value.indexOf('/');
  if (slash <= 0 || slash === value.length - 1) return undefined;
  return { provider: value.slice(0, slash), model: value.slice(slash + 1) };
}

/**
 * Собрать бриф запуска потока и сохранить его версией в store.briefs.
 *
 * @param {{store: object, card?: object|null, cardId?: string, role?: string, agent: string,
 *   model?: string|null, worktree?: string|null, branch?: string|null, pendingAck?: string[],
 *   testCommands?: string|string[]|null, now?: Date|string, persist?: boolean}} params
 *   testCommands - явные команды тестов среза; иначе берутся из карточки или по файлам среза.
 * @returns {{briefId: string|null, briefVersion: number|null, brief: string, prompt: string,
 *   markers: string[], inject: object, pendingAck: string[], worktree: string|null,
 *   branch: string, isolationLine: string|null, cwd: string|null,
 *   subagent: {name: string, description: string, cwd: string|null, prompt: string, agentOptions?: object}}}
 */
export function buildFlowLaunch({
  store, card = null, cardId = '', role = 'coder', agent, model = null, worktree = null,
  branch = null, pendingAck = [], testCommands = null, now = new Date(), persist = true, root = null,
} = {}) {
  if (!store?.cards?.get || !store?.settings) {
    throw new TypeError('buildFlowLaunch.store: нужен открытый store (cards/settings)');
  }
  const agentName = textOf(agent, 'buildFlowLaunch.agent');
  const current = (cardId ? store.cards.get(cardId) : null) ?? card;
  if (!current?.id) throw new TypeError('buildFlowLaunch.card: карточка не найдена');
  const stageRole = typeof role === 'string' && role.trim() ? role.trim() : 'coder';
  const soulRole = soulRoleOf(agentName, ROLE_LIST.includes(stageRole) ? stageRole : '');
  const soul = soulRole ? getSoul(store, soulRole) : '';
  const insertions = soulRole ? getInsertions(store, soulRole) : [];
  const note = String(current.note ?? '');
  const inject = storeInjectSource({
    store,
    role: soulRole || stageRole,
    card: current,
    cardId: current.id,
    taskText: note,
    note,
    now: now instanceof Date ? now : new Date(now),
    apply: true,
  });
  const branchName = typeof branch === 'string' && branch.trim() ? branch.trim() : agentName;
  const wtPath = typeof worktree === 'string' && worktree.trim() ? worktree.trim() : null;
  const wtNormalized = wtPath ? wtPath.replace(/\\/g, '/') : null;
  const pending = Array.isArray(pendingAck) ? pendingAck.filter((id) => typeof id === 'string' && id.trim()) : [];
  // k5966: кодер только код - ему не нужны коммит/мерж/guard/журналы, а нужны границы,
  // команда тестов среза и формат отчёта. Ревьюер и тестировщик получают прежние строки.
  // k5967: карточка в брифе - сжатая выжимка (цель/критерий/ограничения/файлы), без
  // дублирования note целиком и без процессных наблюдений.
  // k5950: fallback восстановления после рестарта - агент принял поток по handover;
  // файл handover-<card>.md уже лежит в tmp, скажи агенту, что правки на месте.
  const handover = typeof store.events?.list === 'function'
    ? store.events.list({ cardId: current.id, kind: 'agent_handover', limit: 20 })
      .find((event) => event.payload?.toAgent === agentName && typeof event.payload?.handoverFile === 'string' && event.payload.handoverFile) ?? null
    : null;
  const handoverLine = handover
    ? ['- перехват: правки уже на месте, файлы и дифф - ' + handover.payload.handoverFile + '; проверь git status/diff и продолжай с места остановки.']
    : [];
  const isCoderStage = stageRole === 'coder';
  const sliceFiles = isCoderStage ? mentionedFiles(note) : [];
  // k5969: ремесло роли даёт бандл, домен - проектные скилы (ссылка, а не пересказ).
  // k5978: проектные скилы - только необязательная строка по реально найденным файлам;
  // без root (in-memory store, тесты) её нет вовсе - никаких обязательных путей проекта.
  const projectSkills = root ? renderProjectSkillsLine({ root }) : '';
  const roleCraftBlock = renderRoleCraftBlock(isCoderStage ? 'coder' : stageRole, { projectSkills });
  const cardLines = [
    ...(isCoderStage
      ? [
          '## Карточка ' + current.id,
          ...(wtNormalized ? ['- Изоляция: worktree ' + wtNormalized] : []),
          CODER_BOUNDARY_LINE,
          ...(sliceFiles.length ? ['- файлы из карточки: ' + sliceFiles.join(', ')] : []),
          ...handoverLine,
          ...(pending.length ? ['- непрочитанные комментарии (подтверди прочтение, card_ack): ' + pending.join(', ')] : []),
          ...renderCoderTestLines(sliceTestCommands({
            explicit: testCommands, taskText: note, card: current, files: sliceFiles,
          })),
          CODER_NO_PROCESS_LINE,
          CODER_REPORT_LINE,
        ]
      : [
          '## Карточка ' + current.id,
          '- роль: ' + stageRole + (model ? ' · модель: ' + model : ''),
          '- агент: ' + agentName + ' · ветка: ' + branchName,
          ...(wtNormalized ? ['- Изоляция: worktree ' + wtNormalized] : []),
          '- работай в своём worktree; срез коммить в свою ветку, не в main; чужие файлы не трогай.',
          ...handoverLine,
          ...(pending.length ? ['- непрочитанные комментарии (подтверди прочтение, card_ack): ' + pending.join(', ')] : []),
          ...(inject.observations?.length ? inject.observations : []),
        ]),
    ...(roleCraftBlock ? ['', roleCraftBlock] : []),
  ];
  const taskBlock = isCoderStage
    ? cardBriefDigest({ card: current, id: current.id, note }).text
    : '## Задание (' + current.id + ')\n' + current.title + (note.trim() ? '\n\n' + note.trim() : '');

  const injectBlock = inject.text ? '## Инжект (store.injects)\n' + inject.text : '';
  const brief = composeBrief({
    soul,
    insertions,
    inject: injectBlock,
    task: taskBlock,
    card: cardLines.join('\n'),
  });
  const saved = persist && typeof store.briefs?.add === 'function'
    ? store.briefs.add({ cardId: current.id, agent: agentName, text: brief })
    : null;
  const description = clip(current.title || current.id, 80) || agentName;
  const options = modelAgentOptions(model ?? '');
  const subagent = {
    name: agentName,
    description,
    cwd: wtPath,
    prompt: brief,
    ...(options ? { agentOptions: options } : {}),
  };
  return {
    briefId: saved?.id ?? null,
    briefVersion: saved?.version ?? null,
    brief,
    prompt: brief,
    markers: inject.markers,
    inject: {
      source: inject.source,
      markers: inject.markers,
      budget: inject.budget,
    },
    pendingAck: pending,
    worktree: wtPath,
    branch: branchName,
    isolationLine: wtNormalized ? 'Изоляция: worktree ' + wtNormalized : null,
    cwd: wtPath,
    subagent,
  };
}

/**
 * Закрыть открытые замеры карточки при Done/приёмке (k5891/k5904): слот пула
 * освобождается сервисом, а не ручным agent-timer finish. Повтор безопасен.
 */
export function closeCardMeasurements(store, cardId, ts = new Date().toISOString()) {
  if (!store?.measurements?.list || !store?.measurements?.finish || !cardId) return;
  for (const measurement of store.measurements.list({ cardId, open: true })) {
    store.measurements.finish(measurement.id, { finishTs: ts });
  }
}

/**
 * Снести worktree и lease карточки при приёмке/Done. Грязное дерево и чужой живой
 * lease не трогаются: отказ пишется событием worktree_cleanup_failed, чтобы работа
 * не потерялась молча. Без root/lease - no-op.
 */
export function cleanupCardWorktrees({
  store, root, cardId, agent = null, now = new Date(), actor = 'lead',
} = {}) {
  const empty = { ok: true, removed: [], warnings: [] };
  if (!store || typeof root !== 'string' || !root.trim() || !cardId) return empty;
  let leaseFile = null;
  try { leaseFile = resolveLeaseFile(root); } catch { leaseFile = null; }
  if (!leaseFile) return empty;
  const at = now instanceof Date ? now : new Date(now);
  const atDate = Number.isNaN(at.getTime()) ? new Date() : at;
  const all = (() => { try { return readLeases(leaseFile); } catch { return []; } })();
  const leases = all.filter((lease) => lease && lease.worktree
    && (lease.card === cardId || (agent && lease.owner === agent && !lease.card)));
  if (!leases.length) return empty;
  const tools = createWorktreeTools({ root, store, actor: 'lead', now: () => atDate });
  const removed = [];
  const warnings = [];
  for (const lease of leases) {
    try {
      const result = tools.worktreeRemove({ path: lease.worktree, agent: lease.owner });
      removed.push({
        worktree: result.path,
        owner: lease.owner,
        branch: result.branch,
        branchDeleted: result.branchDeleted,
        leaseReleased: result.leaseReleased,
      });
    } catch (error) {
      const warning = {
        worktree: lease.worktree,
        owner: lease.owner,
        code: error?.code ?? 'WORKTREE_REMOVE_FAILED',
        message: String(error?.message ?? error),
      };
      warnings.push(warning);
      try {
        store.events?.append?.({
          kind: 'worktree_cleanup_failed',
          ts: atDate.toISOString(),
          cardId,
          agent: lease.owner ?? null,
          actor,
          rulesVersion: '',
          payload: {
            worktree: warning.worktree,
            owner: warning.owner,
            code: warning.code,
            message: warning.message,
          },
        });
      } catch { /* аудит не должен скрывать отказ сноса */ }
    }
  }
  return { ok: warnings.length === 0, removed, warnings };
}
