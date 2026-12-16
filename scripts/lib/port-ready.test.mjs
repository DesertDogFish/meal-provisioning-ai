import net from 'node:net';

import { describe, expect, it } from 'vitest';

import { checkFront, frontReadiness, portOpen } from './port-ready.mjs';

/** Поднять сервер на свободном порту и вернуть его вместе с номером. */
function listen() {
  const server = net.createServer();
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}
const close = (server) => new Promise((resolve) => server.close(resolve));

describe('port-ready: готовность фронта только по реальной пробе', () => {
  it('закрытый порт: проба false, строка «не поднят» с номером порта', async () => {
    const { server, port } = await listen();
    await close(server);
    expect(await portOpen(port, '127.0.0.1', 300)).toBe(false);
    const line = await checkFront({ port, timeout: 300 });
    expect(line).toContain('не поднят');
    expect(line).toContain(String(port));
    expect(line).not.toMatch(/готов/);
  });

  it('слушающий порт: проба true, строка «готов»', async () => {
    const { server, port } = await listen();
    try {
      expect(await portOpen(port, '127.0.0.1', 300)).toBe(true);
      const line = await checkFront({ port, timeout: 300 });
      expect(line).toMatch(/готов/);
      expect(line).not.toContain('не поднят');
    } finally {
      await close(server);
    }
  });

  it('по умолчанию речь о :5173, без пробы готовность не утверждается', () => {
    expect(frontReadiness(false)).toContain('5173');
    expect(frontReadiness(false)).toMatch(/не поднят/);
    expect(frontReadiness(true)).toMatch(/готов/);
  });
});
