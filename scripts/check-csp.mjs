/**
 * Аудит 2026-12 (security #4): CSP задаётся в пяти местах (nginx ×3, meta в
 * index.html, vercel.json). Разъедутся — браузер применит самую строгую, и
 * поломка будет неочевидной. Генерировать все три таргета из одного шаблона
 * дорого; этот гейт гарантирует, что они не разойдутся молча.
 *
 * Запуск: npm run check:csp (в CI после lint).
 */
import { readFileSync } from 'node:fs';

const norm = (s) => s.replace(/\s+/g, ' ').trim();

const nginx = readFileSync('nginx.conf', 'utf8');
const nginxPolicies = [...nginx.matchAll(/Content-Security-Policy "([^"]+)"/g)].map((m) => norm(m[1]));

const html = readFileSync('index.html', 'utf8');
const metaMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
const vercelPolicies = (vercel.headers ?? [])
  .flatMap((h) => h.headers ?? [])
  .filter((h) => h.key === 'Content-Security-Policy')
  .map((h) => norm(h.value));

const all = [...nginxPolicies, ...(metaMatch ? [norm(metaMatch[1])] : []), ...vercelPolicies];
const unique = [...new Set(all)];

if (nginxPolicies.length !== 3) {
  console.error(`CSP: ожидалось 3 блока в nginx.conf, найдено ${nginxPolicies.length}`);
  process.exit(1);
}
if (!metaMatch) {
  console.error('CSP: meta-тег не найден в index.html');
  process.exit(1);
}
if (vercelPolicies.length === 0) {
  console.error('CSP: заголовок не найден в vercel.json');
  process.exit(1);
}
if (unique.length !== 1) {
  console.error('CSP разъехался между таргетами:');
  unique.forEach((u) => console.error('- ' + u));
  process.exit(1);
}

console.log(`CSP согласован (${all.length} вхождений): ${unique[0]}`);
