/**
 * process-14.12: тренд без «нет данных для сравнения». Источник прошлых значений —
 * предыдущий сгенерированный дашборд: metro-line содержит подпись и число, этого
 * достаточно, чтобы показать дельту по той же подписи.
 */
const METRIC = /^-\s+\*\*([^*]+?):\s*([^*]+?)\*\*(.*)$/;

function numberIn(text) {
  const m = String(text ?? '').match(/-?\d+(?:[.,]\d+)?/);
  return m ? Number(m[0].replace(',', '.')) : null;
}

export function previousValues(prevText) {
  const map = new Map();
  for (const line of String(prevText ?? '').split(/\r?\n/)) {
    const m = line.match(METRIC);
    if (!m) continue;
    const n = numberIn(m[2]);
    if (n != null) map.set(m[1].trim(), n);
  }
  return map;
}

export function applyTrends(text, prevText = '') {
  const prev = previousValues(prevText);
  const first = !prev.size;
  return String(text ?? '').split(/\r?\n/).map((line) => {
    const m = line.match(METRIC);
    if (!m || !/тренд:\s*нет данных для сравнения/.test(line)) return line;
    const label = m[1].trim();
    const nowVal = numberIn(m[2]);
    if (nowVal == null) return line.replace(/тренд:\s*нет данных для сравнения/, 'тренд: метка без числа — сравнивать нечего');
    if (first) return line.replace(/тренд:\s*нет данных для сравнения/, 'тренд: базовый срез — сравнение появится со следующей генерации');
    const before = prev.get(label);
    if (before == null) return line.replace(/тренд:\s*нет данных для сравнения/, 'тренд: новой метрики нет прошлого значения');
    const delta = Math.round((nowVal - before) * 10) / 10;
    const sign = delta > 0 ? '+' : '';
    return line.replace(/тренд:\s*нет данных для сравнения/, 'тренд: ' + sign + delta + ' к прошлому срезу (' + before + ' → ' + nowVal + ')');
  }).join('\n');
}
