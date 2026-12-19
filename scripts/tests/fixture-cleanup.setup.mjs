// k5922: уборка переиспользуемых каталогов фикстур scripts-тестов после прогона vitest.
// В worker-потоках vitest process.on('exit') из fixture-dir не срабатывает, поэтому
// единый teardown на уровне прогона удаляет tmp/test-fixtures целиком (только этот каталог).
import fs from 'node:fs';
import path from 'node:path';

export async function setup() {}

export async function teardown() {
  const root = path.resolve(process.cwd(), 'tmp', 'test-fixtures');
  const tmpRoot = path.resolve(process.cwd(), 'tmp');
  // Страховка: удаляем только tmp/test-fixtures внутри tmp проекта.
  if (path.dirname(root) !== tmpRoot || path.basename(root) !== 'test-fixtures') return;
  try {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch { /* лучшая попытка: не роняем прогон из-за занятого файла */ }
}
