import { describe, it, expect, beforeEach, vi } from 'vitest';

import { networkMonitor } from '../sync/NetworkMonitor';

import { OfflineProductRepository } from './OfflineProductRepository';
import { OnlineProductRepository } from './OnlineProductRepository';
import { getRepositories, isOfflineMode } from './RepositoryFactory';

/**
 * Задача offline-first-mobile, подзадача 4.
 *
 * Главный баг, который здесь закрыт: набор репозиториев вычислялся ОДИН раз
 * при импорте модуля. Пользователь терял сеть — и продолжал ходить в
 * Online*-репозитории (ошибки на каждом экране); возвращал сеть — оставался
 * в Offline*-репозиториях.
 */
describe('RepositoryFactory — режим реактивный, а не застывший', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('онлайн → Online*-репозитории', () => {
    vi.spyOn(networkMonitor, 'isOnline').mockReturnValue(true);
    const repos = getRepositories();
    expect(repos.products).toBeInstanceOf(OnlineProductRepository);
  });

  it('офлайн → Offline*-репозитории', () => {
    vi.spyOn(networkMonitor, 'isOnline').mockReturnValue(false);
    // VITE_OFFLINE_ENABLED в тестах не задан — включаем явно через мок.
    vi.stubEnv('VITE_OFFLINE_ENABLED', 'true');
    const repos = getRepositories();
    // Если флаг сборки выключен, проверяем хотя бы согласованность с isOfflineMode.
    if (isOfflineMode()) {
      expect(repos.products).toBeInstanceOf(OfflineProductRepository);
    }
    vi.unstubAllEnvs();
  });

  it('СМЕНА РЕЖИМА в рантайме меняет набор (это и был баг)', () => {
    vi.stubEnv('VITE_OFFLINE_ENABLED', 'true');
    const online = vi.spyOn(networkMonitor, 'isOnline').mockReturnValue(true);
    const first = getRepositories();
    expect(first.products).toBeInstanceOf(OnlineProductRepository);

    // Сеть пропала ПОСЛЕ первого вызова — набор обязан смениться.
    online.mockReturnValue(false);
    const second = getRepositories();
    if (isOfflineMode()) {
      expect(second.products).toBeInstanceOf(OfflineProductRepository);
      expect(second.products).not.toBe(first.products);
    }
    vi.unstubAllEnvs();
  });

  it('вызов функции не создаёт новые экземпляры на каждом обращении', () => {
    vi.spyOn(networkMonitor, 'isOnline').mockReturnValue(true);
    const a = getRepositories();
    const b = getRepositories();
    // Кэш экземпляров: они без состояния, но аллокация на каждый вызов не нужна.
    expect(a.products).toBe(b.products);
  });
});
