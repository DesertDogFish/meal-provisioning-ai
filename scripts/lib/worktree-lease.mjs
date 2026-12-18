/**
 * process-14.12 (волна 2): один писатель на worktree.
 * Реестр живёт в ОБЩЕМ git-каталоге (git-common-dir), а не в tmp/ ворктри:
 * у каждого ворктри свой tmp/, и реестр оттуда не виден другим процессам.
 * TTL длинный (30 мин): агент может часами гонять тесты без stage-записей;
 * heartbeat продлевают stage/heartbeat таймера.
 */
import fs from 'node:fs';
import path from 'node:path';

export const LEASE_TTL_MIN = 30;

export function normalizeWorktree(p) {
  const resolved = path.resolve(String(p ?? ''));
  const slashed = resolved.replace(/\\/g, '/');
  return process.platform === 'win32' ? slashed.toLowerCase() : slashed;
}

export function leaseFileIn(commonDir) {
  return path.join(commonDir, 'worktree-leases.json');
}

export function readLeases(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data?.leases) ? data.leases : [];
  } catch {
    return [];
  }
}

function writeLeases(file, leases) {
  const tmp = file + '.' + process.pid + '.tmp';
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify({ leases }, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, file);
}

export function isLeaseLive(lease, now = new Date(), ttlMin = LEASE_TTL_MIN) {
  const t = Date.parse(String(lease?.heartbeat ?? ''));
  return Number.isFinite(t) && now.getTime() - t < ttlMin * 60000;
}

export function findLiveLease(leases, worktree, now = new Date(), ttlMin = LEASE_TTL_MIN) {
  const target = normalizeWorktree(worktree);
  return (leases ?? []).find((l) => normalizeWorktree(l.worktree) === target && isLeaseLive(l, now, ttlMin)) || null;
}

/**
 * Захватить lease. Тот же owner+card — продление. Живой чужой lease без forceReason — отказ.
 * forceReason пишется в запись (override виден в реестре, а не только в логе).
 */
export function acquireLease({ file, worktree, owner, card = '', now = new Date(), ttlMin = LEASE_TTL_MIN, forceReason = '' }) {
  const leases = readLeases(file);
  const live = findLiveLease(leases, worktree, now, ttlMin);
  // k4553: тот же владелец продлевает lease, а не конфликтует с собой; карточка - метаданные
  // и при пустой новой сохраняется (lite dispatch не передаёт карточку).
  const sameOwner = Boolean(live && live.owner === owner);
  if (live && !sameOwner && !String(forceReason ?? '').trim()) {
    return { ok: false, conflict: live };
  }
  const entry = {
    worktree: normalizeWorktree(worktree),
    owner,
    card: card || (sameOwner ? (live.card || '') : ''),
    heartbeat: new Date(now).toISOString(),
    ...(String(forceReason ?? '').trim() ? { forced: String(forceReason).trim() } : {}),
  };
  const rest = leases.filter((l) => normalizeWorktree(l.worktree) !== entry.worktree);
  writeLeases(file, [...rest, entry]);
  return { ok: true, lease: entry };
}

export function releaseLease({ file, worktree, owner = '' }) {
  const target = normalizeWorktree(worktree);
  const leases = readLeases(file).filter((l) => !(normalizeWorktree(l.worktree) === target && (!owner || l.owner === owner)));
  writeLeases(file, leases);
}

/**
 * k5007: lease устарел, если владелец уже не работает - у него нет открытого замера,
 * а карточка не In Progress. Живой замер или карточка в работе lease защищают:
 * один писатель на worktree не должен ломаться из-за спешки respawn.
 * activeAgents - имена агентов с открытым замером, cards - карточки доски ({id, columnId}).
 */
export function releaseIfIdle({ file, worktree, activeAgents = [], cards = [], inProgressColumnId = 'c2', now = new Date(), ttlMin = LEASE_TTL_MIN }) {
  const lease = findLiveLease(readLeases(file), worktree, now, ttlMin);
  if (!lease) return { released: false, lease: null, reason: 'живого lease нет' };
  if (lease.owner && new Set(activeAgents).has(lease.owner)) {
    return { released: false, lease, reason: `владелец ${lease.owner} работает (открытый замер)` };
  }
  const card = lease.card ? (cards || []).find((c) => c && c.id === lease.card) : null;
  if (card && card.columnId === inProgressColumnId) {
    return { released: false, lease, reason: `карточка ${lease.card} In Progress - lease нужен` };
  }
  releaseLease({ file, worktree, owner: lease.owner });
  return { released: true, lease, reason: `lease ${lease.owner} (${lease.card || 'без карточки'}) снят: замер закрыт, карточка не In Progress` };
}

/** k5007: освободить устаревшие lease всех worktree карточки (хук перехода по доске). */
export function releaseIdleForCard({ file, card, ...opts }) {
  return readLeases(file)
    .filter((l) => l && l.card === card)
    .map((l) => releaseIfIdle({ file, worktree: l.worktree, ...opts }));
}

export function touchLeases({ file, owner, now = new Date() }) {
  if (!owner) return 0;
  const leases = readLeases(file);
  let touched = 0;
  for (const l of leases) {
    if (l.owner === owner) { l.heartbeat = new Date(now).toISOString(); touched++; }
  }
  if (touched) writeLeases(file, leases);
  return touched;
}
