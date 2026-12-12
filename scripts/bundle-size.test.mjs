import { describe, expect, it } from 'vitest';

import { classifyBundleFile, exceedsLimit, isPwaArtifact, summarizeSizes } from './bundle-size.mjs';

describe('bundle-size: PWA отдельно от приложения', () => {
  it('PWA-артефакты опознаются, код приложения - нет', () => {
    for (const f of ['sw.js', 'pwa/workbox-window.js', 'workbox-abc123.js', 'registerSW.js', 'manifest.webmanifest', 'assets\\sw.js']) {
      expect(isPwaArtifact(f), f).toBe(true);
    }
    for (const f of ['assets/index-CQj6pPGa.js', 'assets/DatePickerLibrary-uAXausFI.js', 'assets/react-DIDNX9px.js']) {
      expect(isPwaArtifact(f), f).toBe(false);
    }
  });

  it('classifyBundleFile: app | pwa', () => {
    expect(classifyBundleFile('assets/index.js')).toBe('app');
    expect(classifyBundleFile('sw.js')).toBe('pwa');
    expect(classifyBundleFile('pwa/runtime.js')).toBe('pwa');
  });

  it('summarizeSizes: PWA не входит в число приложения, но видна отдельно', () => {
    const rows = [
      { file: 'assets/index.js', gzip: 1024 },
      { file: 'assets/react.js', gzip: 2048 },
      { file: 'sw.js', gzip: 512 },
      { file: 'pwa/runtime.js', gzip: 256 },
    ];
    const s = summarizeSizes(rows);
    expect(s.app).toBe(3); // 3072 B
    expect(s.pwa).toBe(0.75); // 768 B
    expect(s.total).toBe(3.75);
    expect(s.appFiles).toBe(2);
    expect(s.pwaFiles).toEqual(['sw.js', 'pwa/runtime.js']);
  });

  it('exceedsLimit: только код приложения, порог baseline*1.05', () => {
    expect(exceedsLimit(376.08, 358.17)).toEqual({ limit: 376.08, over: false });
    expect(exceedsLimit(376.09, 358.17).over).toBe(true);
    // PWA-вес не участвует: его просто не передают в appKb
    expect(exceedsLimit(300, 358.17).over).toBe(false);
  });
});
