/**
 * k2099: guard-правила режимов среза.
 *
 * 1. stage без mode, когда в брифе объявлены режимы;
 * 2. mode не из брифа;
 * 3. сумма минут по [режимы: …] расходится с [этапы: … итого N] больше чем на 10%.
 */
// бриф печатает «## Режим среза: plan, code» (k2089); принимаем и множественное число.
export const MODE_DECL = /Режимы? среза:\s*([^\n]+)/;

export function declaredModes(briefText = '') {
  const m = String(briefText).match(MODE_DECL);
  if (!m) return [];
  return m[1].split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
}

export function stageModes(records = []) {
  return records.filter((r) => r?.kind === 'stage').map((r) => ({
    name: r.name || '',
    modes: Array.isArray(r.mode) ? r.mode.map(String) : String(r.mode ?? '').split(/[,\s]+/).filter(Boolean),
  }));
}

export function modeFindings({ records = [], briefText = '', logLine = '' } = {}) {
  const declared = declaredModes(briefText);
  const findings = [];
  if (declared.length) {
    for (const s of stageModes(records)) {
      if (s.name === 'blocked') continue;
      if (!s.modes.length) {
        findings.push(`этап «${s.name || '?'}» без --mode при объявленных режимах (${declared.join(', ')})`);
      } else {
        for (const m of s.modes) {
          if (!declared.includes(m)) findings.push(`этап «${s.name || '?'}»: режим «${m}» не из брифа (${declared.join(', ')})`);
        }
      }
    }
  }
  const modesMin = [...String(logLine).matchAll(/\[режимы:\s*([^\]]+)\]/g)]
    .map((m) => m[1])
    .filter((t) => !/не применимо/.test(t))
    .flatMap((t) => t.split('·').map((p) => Number((p.trim().match(/([\d.]+)\s*$/) || [])[1] || 0)))
    .reduce((s, n) => s + (Number.isFinite(n) ? n : 0), 0);
  const total = Number((String(logLine).match(/\[этапы:[^\]]*итого\s*([\d.]+)/) || [])[1] || 0);
  if (total > 0 && modesMin > 0) {
    const diff = Math.abs(modesMin - total) / total;
    if (diff > 0.1) {
      findings.push(`сумма режимов ${Math.round(modesMin * 10) / 10} мин расходится с итогом ${total} мин на ${Math.round(diff * 100)}% (>10%)`);
    }
  }
  return findings;
}
