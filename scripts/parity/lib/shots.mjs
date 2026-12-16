/**
 * k4008: опциональные скриншоты mock/app и пиксельный smoke.
 * Сравнение PNG — через canvas в том же Chromium, без новых зависимостей.
 */
import fs from 'node:fs';
import path from 'node:path';

const SHOT_OPTS = { animations: 'disabled', caret: 'hide' };

async function applyMasks(page, maskSelectors) {
  if (!maskSelectors || !maskSelectors.length) return null;
  const css = maskSelectors.map((s) => s + '{visibility:hidden!important}').join('\n');
  return page.addStyleTag({ content: css }).catch(() => null);
}

async function pixelDiff(ctx, bufA, bufB) {
  const page = await ctx.newPage();
  try {
    const res = await page.evaluate(async ({ a, b }) => {
      const load = (src) => new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error('PNG не декодирован'));
        img.src = src;
      });
      const [ia, ib] = await Promise.all([load(a), load(b)]);
      const w = Math.max(ia.width, ib.width);
      const h = Math.max(ia.height, ib.height);
      const get = (img) => {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        return g.getImageData(0, 0, w, h).data;
      };
      const da = get(ia);
      const db = get(ib);
      const out = document.createElement('canvas');
      out.width = w; out.height = h;
      const og = out.getContext('2d');
      const outData = og.createImageData(w, h);
      const total = w * h;
      let diffPixels = 0;
      for (let i = 0; i < total; i += 1) {
        const o = i * 4;
        const d = Math.abs(da[o] - db[o]) + Math.abs(da[o + 1] - db[o + 1]) + Math.abs(da[o + 2] - db[o + 2]) + Math.abs(da[o + 3] - db[o + 3]);
        if (d > 24) {
          diffPixels += 1;
          outData.data[o] = 255; outData.data[o + 1] = 40; outData.data[o + 2] = 40; outData.data[o + 3] = 255;
        } else {
          const g = Math.round((da[o] * 0.3 + da[o + 1] * 0.59 + da[o + 2] * 0.11) * 0.25 + 210 * 0.75);
          outData.data[o] = g; outData.data[o + 1] = g; outData.data[o + 2] = g; outData.data[o + 3] = 255;
        }
      }
      og.putImageData(outData, 0, 0);
      return {
        width: w, height: h, diffPixels, totalPixels: total,
        percent: +((diffPixels / total) * 100).toFixed(2),
        diffUrl: out.toDataURL('image/png'),
      };
    }, { a: bufA.toString('base64').replace(/^/, 'data:image/png;base64,'), b: bufB.toString('base64').replace(/^/, 'data:image/png;base64,') });
    return res;
  } finally {
    await page.close().catch(() => {});
  }
}

/**
 * Снимает верх/полный экран макета и приложения, считает пиксельный smoke.
 * Возвращает пути к файлам и процент (информационный сигнал, не критерий приёмки).
 */
export async function captureShots({ mockPage, appPage, outDir, slug, maskSelectors = [] }) {
  fs.mkdirSync(outDir, { recursive: true });
  const maskA = await applyMasks(mockPage, maskSelectors);
  const maskB = await applyMasks(appPage, maskSelectors);
  try {
    const files = {
      mockTop: path.join(outDir, 'mock-top.png'),
      mockFull: path.join(outDir, 'mock-full.png'),
      appTop: path.join(outDir, 'app-top.png'),
      appFull: path.join(outDir, 'app-full.png'),
    };
    const mockTopBuf = await mockPage.screenshot({ path: files.mockTop, fullPage: false, ...SHOT_OPTS });
    await mockPage.screenshot({ path: files.mockFull, fullPage: true, ...SHOT_OPTS });
    const appTopBuf = await appPage.screenshot({ path: files.appTop, fullPage: false, ...SHOT_OPTS });
    await appPage.screenshot({ path: files.appFull, fullPage: true, ...SHOT_OPTS });
    const diff = await pixelDiff(appPage.context(), mockTopBuf, appTopBuf);
    const diffPath = path.join(outDir, 'pixel-diff.png');
    const base64 = String(diff.diffUrl || '').split(',')[1] || '';
    if (base64) fs.writeFileSync(diffPath, Buffer.from(base64, 'base64'));
    return {
      dir: outDir,
      slug,
      files,
      pixel: {
        percent: diff.percent,
        diffPixels: diff.diffPixels,
        totalPixels: diff.totalPixels,
        width: diff.width,
        height: diff.height,
        diffPath,
        informational: true,
      },
    };
  } finally {
    if (maskA) await maskA.evaluate((el) => el.remove()).catch(() => {});
    if (maskB) await maskB.evaluate((el) => el.remove()).catch(() => {});
  }
}

/** Одиночный скриншот макета (для mock-digest --shots): верх и полный экран. */
export async function capturePageShots(page, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  const top = path.join(outDir, 'shot-top.png');
  const full = path.join(outDir, 'shot-full.png');
  await page.screenshot({ path: top, fullPage: false, ...SHOT_OPTS });
  await page.screenshot({ path: full, fullPage: true, ...SHOT_OPTS });
  return { top, full };
}
