import { describe, expect, it } from 'vitest';
import { ToolError } from '../errors';
import { runOptimistic, type OptimisticAction } from '../optimistic';

function storeOf(initial: number) {
  let state = initial;
  const errors: unknown[] = [];
  return {
    get state() { return state; },
    errors,
    ports: {
      get: () => state,
      set: (next: number) => { state = next; },
      onError: (error: unknown) => { errors.push(error); },
    },
  };
}

describe('runOptimistic', () => {
  it('applies the patch, reconciles with the result and returns it', async () => {
    const store = storeOf(1);
    const action: OptimisticAction<number, number> = {
      id: 'demo',
      patch: (value) => value + 1,
      run: async () => 10,
      reconcile: (value, result) => value + result,
    };
    await expect(runOptimistic(action, store.ports)).resolves.toBe(10);
    expect(store.state).toBe(12);
  });

  it('rolls back to the snapshot before the patch on error', async () => {
    const store = storeOf(1);
    const failure = new ToolError({ code: 'validation', message: 'нельзя' });
    const action: OptimisticAction<number, never> = {
      id: 'demo',
      patch: (value) => value + 5,
      run: async () => { throw failure; },
    };
    await expect(runOptimistic(action, store.ports)).rejects.toBe(failure);
    expect(store.state).toBe(1);
    expect(store.errors).toEqual([failure]);
  });

  it('refuses before the patch when the guard says no', async () => {
    const store = storeOf(1);
    const refusal = new ToolError({ code: 'offline', message: 'нет связи' });
    let ran = false;
    const action: OptimisticAction<number, void> = {
      id: 'demo',
      patch: (value) => value + 1,
      run: async () => { ran = true; },
    };
    await expect(runOptimistic(action, { ...store.ports, canRun: () => refusal })).rejects.toBe(refusal);
    expect(store.state).toBe(1);
    expect(ran).toBe(false);
  });
});
