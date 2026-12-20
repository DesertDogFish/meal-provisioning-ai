#!/usr/bin/env node
/**
 * process-14.12: CLI lease ворктри (реестр — в общем git-каталоге, не в tmp/).
 *   node scripts/worktree-lease.mjs acquire --worktree <path> --owner <agent> [--card k…] [--force-reason "…"]
 *   node scripts/worktree-lease.mjs release --worktree <path> [--owner <agent>]
 *   node scripts/worktree-lease.mjs release-if-idle --worktree <path>   (снять lease завершённого владельца)
 *   node scripts/worktree-lease.mjs touch --owner <agent>
 *   node scripts/worktree-lease.mjs status [--worktree <path>]
 * Exit 1 на acquire = живой lease другого владельца.
 */
import { execFileSync } from 'node:child_process';
import path from 'node:path';

import { boardPath, readBoardSafe } from '../guard/lib/board.mjs';
import { readMetricsRawJournal } from '../guard/lib/metrics-raw.mjs';
import { liveTimers } from '../guard/rules/timer-journal.mjs';
import { acquireLease, findLiveLease, leaseFileIn, readLeases, releaseIfIdle, releaseLease, touchLeases } from '../worktree-lease.mjs';

const argv = process.argv.slice(2);
const cmd = argv[0] || 'status';
const arg = (n, d = '') => {
  const i = argv.indexOf('--' + n);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d;
};

function leaseFile() {
  let common = '';
  try {
    common = execFileSync('git', ['rev-parse', '--git-common-dir'], { encoding: 'utf8' }).trim();
  } catch {
    console.error('не git-репозиторий — lease недоступен');
    process.exit(2);
  }
  return leaseFileIn(path.resolve(common));
}

const file = leaseFile();
if (cmd === 'acquire') {
  const worktree = arg('worktree');
  const owner = arg('owner');
  if (!worktree || !owner) {
    console.error('нужно --worktree <path> --owner <agent>');
    process.exit(2);
  }
  const r = acquireLease({ file, worktree, owner, card: arg('card'), forceReason: arg('force-reason') });
  if (!r.ok) {
    console.error(`worktree занят: ${r.conflict.owner} (${r.conflict.card || 'без карточки'}, heartbeat ${r.conflict.heartbeat}) — respawn запрещён, сначала list_agents/release`);
    process.exit(1);
  }
  console.log(`lease: ${owner} -> ${worktree}`);
} else if (cmd === 'release') {
  releaseLease({ file, worktree: arg('worktree'), owner: arg('owner') });
  console.log('lease снят');
} else if (cmd === 'release-if-idle') {
  const worktree = arg('worktree');
  if (!worktree) {
    console.error('нужно --worktree <path>');
    process.exit(2);
  }
  // Журнал замеров и доска читаются из главного checkout (общие для всех worktree).
  const { started } = liveTimers(readMetricsRawJournal().records);
  const parsed = readBoardSafe(boardPath());
  const r = releaseIfIdle({
    file,
    worktree,
    activeAgents: [...started.keys()],
    cards: parsed.board?.cards ?? [],
  });
  console.log(r.reason);
} else if (cmd === 'touch') {
  console.log('lease touch: ' + touchLeases({ file, owner: arg('owner') }));
} else if (cmd === 'status') {
  const leases = readLeases(file);
  const wt = arg('worktree');
  const list = wt ? leases.filter((l) => findLiveLease(leases, wt) === l) : leases;
  console.log(list.length ? list.map((l) => `${l.worktree} owner=${l.owner} card=${l.card || '-'} heartbeat=${l.heartbeat}`).join('\n') : 'живых lease нет');
} else {
  console.error('команды: acquire|release|release-if-idle|touch|status');
  process.exit(2);
}
