/**
 * k1317: вывод гейта — таблица по экрану, машинный JSON и итоговая строка.
 */

import { formatScorecard as formatScorecardTree } from './tree-diff.mjs';

/** Человекочитаемый отчёт по одному экрану. */
export function printReport(r) {
  console.log(`\n=== ${r.slug} (${r.mode}, ${r.view}, ${r.width}px) ===`);
  if (r.message) console.log(r.message);
  if (r.status === 'no-mock' || r.status === 'no-data' || r.status === 'no-map' || r.status === 'wrong-screen') return;
  if (r.mode === 'tree' && r.scorecard) {
    console.log(formatScorecardTree(r.scorecard));
    if (r.shots && r.shots.files) {
      console.log(`скриншоты: ${r.shots.files.mockTop}, ${r.shots.files.appTop}, diff ${r.shots.pixel.diffPath}`);
    }
    return;
  }
  console.log(`ролей в карте: ${r.roles ?? '—'}; записей: макет ${r.mockCount}, приложение ${r.appCount}; сопоставлено ${r.matched}`);
  if (r.mode === 'text') {
    const rows = r.legacyRows || [];
    if (rows.length) {
      console.log('элемент | шаблон | приложение | diff');
      for (const row of rows.slice(0, 120)) console.log(`${row.el} | ${row.mock} | ${row.app} | ${row.diff}`);
      if (rows.length > 120) console.log(`… ещё ${rows.length - 120}`);
    }
    console.log(`\nрасхождений: ${rows.length}`);
    return;
  }
  const rows = r.rows || [];
  const formatRows = rows.filter((x) => x.kind === 'diff');
  if (formatRows.length) {
    console.log('\nроль | шаблон | приложение | diff');
    for (const row of formatRows) console.log(`${row.role} | ${row.kind} | | ${row.diffs.join('; ')}`);
  }
  const missing = rows.filter((x) => x.kind !== 'diff');
  if (missing.length) {
    console.log('\nотсутствующие элементы карты (FAIL):');
    for (const row of missing) console.log(`  ${row.role}: ${row.diffs.join('; ')}`);
  }
  if (r.overlaps && r.overlaps.length) {
    console.log('\nналожения (FAIL):');
    for (const o of r.overlaps) console.log(`  [${o.side}] группа ${o.group}: «${o.a}» × «${o.b}», площадь ${o.area}px²`);
  }
  if (r.uncovered && r.uncovered.length) {
    console.log(`\nнепокрытое картой (не FAIL, ${r.uncovered.length}):`);
    for (const u of r.uncovered.slice(0, 25)) {
      const cls = String(u.cls || '').split(' ').filter(Boolean).slice(0, 2).join('.');
      console.log(`  ${u.tag}${u.tid ? '[data-testid=' + u.tid + ']' : ''}${cls ? ' .' + cls : ''} | ${u.text}`);
    }
    if (r.uncovered.length > 25) console.log(`  … ещё ${r.uncovered.length - 25}`);
  }
  console.log(`\nпропусков карты: ${r.missing}; расхождений: ${r.diffCount}; наложений: ${(r.overlaps || []).length}`);
}

/** Итоговая строка пакетного прогона. */
export function printSummary(results, exit) {
  const count = (pred) => results.filter(pred).length;
  console.log(`\nИТОГО: ${count((r) => r.status === 'clean')} чисто, `
    + `${count((r) => r.status === 'diffs')} с расхождениями, `
    + `${count((r) => r.exit === 2)} без данных, ${count((r) => r.exit === 3)} без макета; exit ${exit}`);
}

/** Машинный отчёт (`--json`). */
export function buildJsonReport(results, { app, api, exit, mode }) {
  return JSON.stringify({
    app,
    api,
    exit,
    mode,
    screens: results.map((r) => ({
      slug: r.slug, status: r.status, exit: r.exit, mode: r.mode, width: r.width, view: r.view,
      roles: r.roles ?? null, mockCount: r.mockCount ?? null, appCount: r.appCount ?? null,
      matched: r.matched ?? null, missing: r.missing ?? null, diffCount: r.diffCount ?? null,
      rows: r.rows || r.legacyRows || (r.scorecard ? r.scorecard.rows : []) || [],
      overlaps: r.overlaps || [], uncovered: r.uncovered || [],
      scorecard: r.scorecard || null,
      shots: r.shots || null,
      message: r.message || null,
    })),
  }, null, 1);
}
