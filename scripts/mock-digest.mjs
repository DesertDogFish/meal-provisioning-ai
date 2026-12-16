#!/usr/bin/env node
/**
 * k4008: mock-digest — компактный дайджест отрендеренного макета и черновой
 * JSX/CSS-скелет в tmp/mock-digest/<slug>/.
 *
 *   node scripts/mock-digest.mjs --screen <slug> | --mock <file>
 *        [--width 390|1440] [--theme dark|light] [--stage <стадия>]
 *        [--out tmp/mock-digest/<slug>/] [--shots] [--json] [--no-skeleton]
 */
import { parseArgs, USAGE } from './mock-digest/cli.mjs';
import { runDigest } from './mock-digest/report.mjs';

let opts;
try {
  opts = parseArgs(process.argv.slice(2));
} catch (e) {
  console.error('mock-digest: ' + (e && e.message || e));
  console.error(USAGE);
  process.exit(2);
}
if (opts.help) {
  console.log(USAGE);
  process.exit(0);
}

try {
  const summary = await runDigest(opts);
  if (opts.json) {
    console.log(JSON.stringify(summary, null, 1));
  } else {
    console.log('mock-digest: ' + summary.slug + ' (' + summary.mock + ', ' + summary.sourceBytes + ' B → digest.md '
      + summary.digestBytes + ' B, ' + summary.ratioPercent + '%)');
    console.log('узлов: ' + summary.counts.nodes + ', контролов: ' + summary.counts.controls
      + ', CSS: ' + summary.counts.cssKept + '/' + summary.counts.cssTotal
      + ', скриптов: ' + summary.counts.scripts);
    console.log('дерево: ' + summary.treeShown + '/' + summary.treeTotal + ', замеры: '
      + summary.measurementsShown + '/' + summary.measurementsTotal);
    console.log('файлы: ' + summary.outDir);
    for (const [k, v] of Object.entries(summary.files)) console.log('  ' + k + ': ' + v.bytes + ' B');
    if (summary.shots) console.log('скриншоты: ' + summary.shots.top + ', ' + summary.shots.full);
  }
} catch (e) {
  console.error('mock-digest: ошибка: ' + (e && e.message || e));
  process.exit(1);
}
