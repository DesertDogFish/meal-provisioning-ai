/**
 * k2157: дифф и числа итерации из git по коммитам с k-id карточки.
 * run(cmd) - исполнитель команды (execSync в проде, фейк в тестах).
 */
export function scanCommits(run, card) {
  const hashes = String(run(`git log --format=%H --grep=${card} -- .`) || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);
  let files = 0;
  let lines = 0;
  for (const h of hashes) {
    const stat = String(run(`git show --shortstat --format= ${h}`) || '');
    const m = stat.match(/(\d+) files? changed(?:, (\d+) insertions?\(\+\))?(?:, (\d+) deletions?\(-\))?/);
    if (m) {
      files += Number(m[1]);
      lines += Number(m[2] || 0) + Number(m[3] || 0);
    }
  }
  return { commits: hashes.length, files, lines };
}
