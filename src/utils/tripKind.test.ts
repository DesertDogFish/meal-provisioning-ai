import { describe, expect, it } from 'vitest';

import { DEFAULT_TRIP_KIND, isHomeTrip, tripKind } from './tripKind';

describe('tripKind', () => {
  it('нет поля - HIKE (старые походы не меняются)', () => {
    expect(tripKind({})).toBe('HIKE');
    expect(tripKind(null)).toBe(DEFAULT_TRIP_KIND);
  });
  it('HOME распознаётся', () => {
    expect(tripKind({ kind: 'HOME' })).toBe('HOME');
    expect(isHomeTrip({ kind: 'HOME' })).toBe(true);
  });
  it('HIKE и undefined - не дом', () => {
    expect(isHomeTrip({ kind: 'HIKE' })).toBe(false);
    expect(isHomeTrip({})).toBe(false);
    expect(isHomeTrip(undefined)).toBe(false);
  });
});
