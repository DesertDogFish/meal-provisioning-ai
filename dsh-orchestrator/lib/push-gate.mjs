/**
 * Ворота «ветка цикла не висит впереди origin» (k4004).
 *
 * Чистое правило без git-вызовов: guard сам собирает незапушенные коммиты
 * и approve-коммиты из журнала ревью store (k5887). Красный, если:
 *   - среди незапушенных есть approve-коммит, или
 *   - самый старый незапушенный коммит старше N минут (gates.unpushedMainMinutes).
 */

export const DEFAULT_UNPUSHED_MAIN_MINUTES = 30;

/** Порог N из scripts/process-config.json → gates (мусор и отсутствие — дефолт). */
export function unpushedMainMinutesOf(settings = {}) {
  const n = Number(settings?.unpushedMainMinutes);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_UNPUSHED_MAIN_MINUTES;
}

/**
 * aheadCommits: [{ sha, at }] — незапушенные коммиты origin/branch..branch, at в мс.
 * approveCommits: sha approve-записей журнала ревью store (короткий sha — префикс полного).
 */
export function pushGateProblems({
  branch = 'main',
  aheadCommits = [],
  approveCommits = [],
  now = new Date(),
  maxMinutes = DEFAULT_UNPUSHED_MAIN_MINUTES,
} = {}) {
  const problems = [];
  const ahead = (aheadCommits ?? []).filter((c) => c && c.sha);
  if (!ahead.length) return problems;
  const approves = (approveCommits ?? []).filter(Boolean).map((s) => String(s).toLowerCase());
  const unpushedApproves = ahead.filter((c) => {
    const sha = String(c.sha).toLowerCase();
    return approves.some((approve) => sha.startsWith(approve));
  });
  if (unpushedApproves.length) {
    const list = unpushedApproves.map((c) => String(c.sha).slice(0, 10)).join(', ');
    problems.push({
      rule: 'пуш',
      text: `${branch} впереди origin/${branch}: незапушенные approve-коммиты ${list}`,
      fix: `запушь ветку: git push origin ${branch}`,
    });
  }
  const limit = unpushedMainMinutesOf({ unpushedMainMinutes: maxMinutes });
  const nowMs = now instanceof Date ? now.getTime() : Number(now);
  const timestamps = ahead.map((c) => Number(c.at)).filter((n) => Number.isFinite(n));
  if (timestamps.length && Number.isFinite(nowMs)) {
    const oldest = Math.min(...timestamps);
    if (nowMs - oldest > limit * 60000) {
      const mins = Math.floor((nowMs - oldest) / 60000);
      problems.push({
        rule: 'пуш',
        text: `${branch} впереди origin/${branch} дольше ${limit} мин: ${ahead.length} незапушенных коммитов, самый старый ${mins} мин назад`,
        fix: `запушь ветку: git push origin ${branch}`,
      });
    }
  }
  return problems;
}
