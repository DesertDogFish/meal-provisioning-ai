import dns from 'node:dns/promises';
import net from 'node:net';

/**
 * TCP-проба одного адреса: слушает ли порт. Ошибка соединения - тоже «не готов»:
 * порт может быть закрыт файрволом или прокси, а не только свободен.
 */
export function probeAddress(port, host = '127.0.0.1', timeout = 800) {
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

/**
 * Проба по списку адресов подряд: localhost резолвится и в ::1, и в 127.0.0.1,
 * а сервер часто слушает только один стек - первый отказ не значит «не поднят».
 */
export async function probeAddresses(port, addresses, timeout = 800) {
  for (const address of addresses) {
    if (await probeAddress(port, address, timeout)) return true;
  }
  return false;
}

/** IP-литерал пробуем как есть, имя - по всем адресам из dns.lookup (IPv4 и IPv6). */
export async function portOpen(port, host = '127.0.0.1', timeout = 800) {
  if (net.isIP(host)) return probeAddress(port, host, timeout);
  let addresses;
  try {
    addresses = (await dns.lookup(host, { all: true })).map((a) => a.address);
  } catch {
    return false;
  }
  return probeAddresses(port, addresses.length ? addresses : [host], timeout);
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
