/**
 * k761: CSP задаётся в nginx.conf (3 блока, envsubst-шаблон), meta в index.html
 * (плейсхолдер + Vite-трансформ) и vercel.json (явный Render/Vercel-профиль).
 * Этот гейт рендерит шаблоны тем же значением, что и сборка
 * (`CSP_CONNECT_SRC` из окружения, по умолчанию — прод-дефолт), и проверяет,
 * что таргеты не разъехались и захардкоженного Render-origin не осталось.
 *
 * Запуск: npm run check:csp (в CI после lint).
 */
import { readFileSync } from 'node:fs';

import {
  CSP_CONNECT_SRC_PLACEHOLDER,
  DEFAULT_CSP_CONNECT_SRC,
  cspConnectSrcFromEnv,
  normalizeCsp,
} from './csp-shared.mjs';

const renderPolicy = (policy, connectSrc) =>
  normalizeCsp(
    policy
      .replaceAll('${CSP_CONNECT_SRC}', connectSrc)
      .replaceAll(CSP_CONNECT_SRC_PLACEHOLDER, connectSrc),
  );

const errors = [];
const fail = (message) => errors.push(message);

const nginx = readFileSync('nginx.conf', 'utf8');
const nginxPolicies = [...nginx.matchAll(/Content-Security-Policy "([^"]+)"/g)].map((m) => m[1]);

const html = readFileSync('index.html', 'utf8');
const metaMatch = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/);

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
const vercelPolicies = (vercel.headers ?? [])
  .flatMap((h) => h.headers ?? [])
  .filter((h) => h.key === 'Content-Security-Policy')
  .map((h) => h.value);

const connectSrc = cspConnectSrcFromEnv();
const literalOrigin = 'https://meal-provisioning-ai.onrender.com';

if (nginxPolicies.length !== 3) {
  fail(`nginx.conf: ожидалось 3 блока CSP, найдено ${nginxPolicies.length}`);
}
if (!metaMatch) fail('index.html: meta Content-Security-Policy не найден');
if (vercelPolicies.length !== 1) {
  fail(`vercel.json: ожидался 1 заголовок CSP, найдено ${vercelPolicies.length}`);
}
if (nginx.includes(literalOrigin)) {
  fail('nginx.conf: захардкожен Render-origin — используйте ${CSP_CONNECT_SRC}');
}
if (html.includes(literalOrigin)) {
  fail(`index.html: захардкожен Render-origin — используйте ${CSP_CONNECT_SRC_PLACEHOLDER}`);
}
for (const policy of nginxPolicies) {
  if (!policy.includes('${CSP_CONNECT_SRC}')) fail('nginx.conf: в CSP нет ${CSP_CONNECT_SRC}');
}
if (metaMatch && !metaMatch[1].includes(CSP_CONNECT_SRC_PLACEHOLDER)) {
  fail(`index.html: в connect-src нет ${CSP_CONNECT_SRC_PLACEHOLDER}`);
}

const rendered = [
  ...nginxPolicies.map((policy) => renderPolicy(policy, connectSrc)),
  ...(metaMatch ? [renderPolicy(metaMatch[1], connectSrc)] : []),
];
const unique = [...new Set(rendered)];
if (unique.length > 1) {
  fail('CSP разъехался между nginx.conf и index.html:');
  unique.forEach((u) => fail('  - ' + u));
}
if (rendered.some((policy) => policy.includes('${') || policy.includes(CSP_CONNECT_SRC_PLACEHOLDER))) {
  fail('CSP: после подстановки остался плейсхолдер');
}

// Vercel — самостоятельный Render-профиль: он обязан совпадать с прод-дефолтом.
const defaultPolicy = renderPolicy(nginxPolicies[0] ?? metaMatch?.[1] ?? '', DEFAULT_CSP_CONNECT_SRC);
if (vercelPolicies.length === 1) {
  const actual = renderPolicy(vercelPolicies[0], DEFAULT_CSP_CONNECT_SRC);
  if (actual !== defaultPolicy) {
    fail('vercel.json: CSP не совпадает с прод-дефолтом');
    fail('  ожидалось: ' + defaultPolicy);
    fail('  фактически: ' + actual);
  }
}

// Dockerfile — envsubst-подстановка при сборке; дефолты обязаны совпадать.
const dockerfile = readFileSync('Dockerfile.frontend', 'utf8');
const dockerDefaults = [...dockerfile.matchAll(/^(?:ARG|ENV) CSP_CONNECT_SRC="([^"]+)"/gm)]
  .map((m) => normalizeCsp(m[1]));
if (dockerDefaults.length === 0) {
  fail('Dockerfile.frontend: нет CSP_CONNECT_SRC с дефолтом');
}
for (const value of dockerDefaults) {
  if (value !== DEFAULT_CSP_CONNECT_SRC) {
    fail('Dockerfile.frontend: дефолт CSP_CONNECT_SRC не совпадает с прод-дефолтом');
  }
}
if (!dockerfile.includes("envsubst '${CSP_CONNECT_SRC}'")) {
  fail('Dockerfile.frontend: nginx.conf не подставляется через envsubst');
}

// process-14.12: script-src без unsafe-inline/unsafe-eval — гейт против возврата.
for (const policy of [...rendered, ...vercelPolicies.map((p) => renderPolicy(p, connectSrc))]) {
  const scriptSrc = policy.split(';').map((s) => s.trim()).find((s) => s.startsWith('script-src')) ?? '';
  if (scriptSrc.includes("'unsafe-inline'") || scriptSrc.includes("'unsafe-eval'")) {
    fail('CSP: script-src содержит unsafe-inline/unsafe-eval — inline-скриптов в сборке нет, верни строгий self');
  }
}

if (errors.length > 0) {
  console.error('CSP check failed:');
  errors.forEach((message) => console.error('- ' + message));
  process.exit(1);
}

const profile = connectSrc === DEFAULT_CSP_CONNECT_SRC ? 'default (Render/Vercel)' : 'custom (CSP_CONNECT_SRC)';
console.log(`CSP согласован (${rendered.length} вхождений nginx/meta; профиль ${profile}): ${connectSrc}`);
console.log('vercel.json: Render-профиль совпадает с прод-дефолтом');

