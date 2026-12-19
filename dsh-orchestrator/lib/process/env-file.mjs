import fs from 'node:fs';

/**
 * Догружает .env (UTF-8) в process.env: строки KEY=VALUE, кавычки вокруг значения,
 * строки-комментарии. Уже заданные переменные не перезаписываются; нет файла - ничего не делает.
 */
export function loadEnvFile(file = '.env') {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code === 'ENOENT') return;
    throw e;
  }
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=\s][^#=]*?)\s*=\s*(.*)$/);
    if (!m) continue;
    const key = m[1].trim();
    let value = m[2].trim();
    if (/^(['"]).*\1$/.test(value)) value = value.slice(1, -1);
    if (!(key in process.env)) process.env[key] = value;
  }
}
