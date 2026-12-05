import { describe, it, expect, vi } from 'vitest';

import { registerServiceWorker, type ServiceWorkerEnv } from './registerServiceWorker';

/**
 * Задача 05.12.2026: регистрация воркера — единственная точка, через которую
 * офлайн вообще включается. Проверяем: dev не регистрирует, прод регистрирует
 * один файл /sw.js с обходом HTTP-кэша и без падений при сбое.
 */
function fakeContainer(register: ServiceWorkerEnv['serviceWorker']) {
  return register as ServiceWorkerContainer;
}

const okRegistration = () => ({ update: vi.fn(async () => undefined) }) as unknown as ServiceWorkerRegistration;

describe('registerServiceWorker', () => {
  it('в dev не регистрируется (HMR-модули не кэшируются)', async () => {
    const register = vi.fn();
    const result = await registerServiceWorker({ isProd: false, serviceWorker: fakeContainer({ register } as never) });
    expect(result).toBeNull();
    expect(register).not.toHaveBeenCalled();
  });

  it('в прод регистрирует /sw.js и просит обновление без HTTP-кэша', async () => {
    const registration = okRegistration();
    const register = vi.fn(async () => registration);
    const result = await registerServiceWorker({
      isProd: true,
      serviceWorker: fakeContainer({ register } as never),
    });
    expect(result).toBe(registration);
    expect(register).toHaveBeenCalledWith('/sw.js', { updateViaCache: 'none' });
    expect(registration.update).toHaveBeenCalled();
  });

  it('сбой регистрации не ломает приложение (возвращает null)', async () => {
    const register = vi.fn(async () => { throw new Error('SecurityError'); });
    const result = await registerServiceWorker({
      isProd: true,
      serviceWorker: fakeContainer({ register } as never),
    });
    expect(result).toBeNull();
  });

  it('без navigator.serviceWorker (старый браузер) — молча без регистрации', async () => {
    const result = await registerServiceWorker({ isProd: true, serviceWorker: null });
    expect(result).toBeNull();
  });

  it('сбой update() не превращает успешную регистрацию в ошибку', async () => {
    const registration = { update: vi.fn(async () => { throw new Error('no net'); }) } as unknown as ServiceWorkerRegistration;
    const result = await registerServiceWorker({
      isProd: true,
      serviceWorker: fakeContainer({ register: vi.fn(async () => registration) } as never),
    });
    expect(result).toBe(registration);
  });
});
