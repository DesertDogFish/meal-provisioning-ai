/// <reference types="vitest/globals" />
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const { pending, put, toast } = vi.hoisted(() => ({
  pending: vi.fn(), put: vi.fn(),
  // стабильные функции тоста: новые идентичности на каждый render гоняли effect-цикл
  toast: { showError: vi.fn(), showSuccess: vi.fn(), showInfo: vi.fn() },
}));

vi.mock('../../api/resolution', () => ({
  applyResolution: vi.fn(),
  deleteResolutionDecision: vi.fn(),
  getAllProducts: vi.fn(async () => []),
  getProductCategories: vi.fn(async () => []),
  getResolutionDecisions: vi.fn(async () => []),
  getResolutionReport: vi.fn(async () => ({ items: [] })),
  putResolutionDecision: (...args: unknown[]) => put(...args),
  runResolution: vi.fn(),
}));

vi.mock('../../db/resolutionDecisions', () => ({
  dropDecisionRow: vi.fn(),
  markDecisionSynced: vi.fn(),
  mergeServerDecisions: vi.fn(),
  migrateLegacyDecisionKeys: vi.fn(async () => {}),
  pendingDecisions: (...args: unknown[]) => pending(...args),
  purgeLegacyTasteDecisions: vi.fn(async () => 0),
  readLocalDecisions: vi.fn(async () => ({ REJECTED: new Set(), DEFERRED: new Set() })),
  saveLocalDecision: vi.fn(),
  tombstoneLocalDecision: vi.fn(),
}));

vi.mock('../../components/ToastProvider', () => ({ useToast: () => toast }));

import { useResolutionPage } from './useResolutionPage';

afterEach(() => {
  vi.clearAllMocks();
});

describe('k2116: возврат в онлайн досылает очередь решений', () => {
  it('офлайн → решение в очереди → online → очередь пуста и решение отправлено', async () => {
    let online = false;
    let queued: Array<{ nameNorm: string; externalName: string; decision: string; syncStatus: string }> = [
      { nameNorm: 'x', externalName: 'X', decision: 'DEFERRED', syncStatus: 'pending' },
    ];
    pending.mockImplementation(async () => queued);
    put.mockImplementation(async () => {
      if (!online) throw new Error('offline');
      queued = [];
    });

    renderHook(() => useResolutionPage());
    // загрузка экрана уже пыталась дослать: офлайн - не вышло, строка осталась
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(queued).toHaveLength(1);

    online = true;
    window.dispatchEvent(new Event('online'));

    await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(queued).toEqual([]));
  });
});
