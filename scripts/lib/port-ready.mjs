import net from 'node:net';

/**
 * TCP-проба порта: слушает ли кто-то. Ошибка соединения - тоже «не готов»:
 * порт может быть закрыт файрволом или прокси, а не только свободен.
 */
export function portOpen(port, host = '127.0.0.1', timeout = 800) {
  return new Promise((resolve) => {
    const s = net.connect({ port, host });
    const done = (v) => {
      s.destroy();
      resolve(v);
    };
    s.setTimeout(timeout);
    s.on('connect', () => done(true));
    s.on('timeout', () => done(false));
    s.on('error', () => done(false));
  });
}

/** Честная строка готовности: «готов» - только после реальной пробы порта. */
export function frontReadiness(listening, { port = 5173 } = {}) {
  return listening
    ? `готов (порт ${port} слушает)`
    : `не поднят: подними сам (\`npm run dev\`) или проверь стенд (порт ${port} не слушает)`;
}

/** Проба фронт-дев-сервера и её вердикт одной строкой. */
export async function checkFront({ port = 5173, host = '127.0.0.1', timeout = 800 } = {}) {
  return frontReadiness(await portOpen(port, host, timeout), { port });
}
