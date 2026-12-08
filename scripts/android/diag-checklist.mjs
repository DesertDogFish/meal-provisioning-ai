import { chromium } from '@playwright/test';

const BASE='http://localhost', API='http://localhost:8080/api/v1';
const b = await chromium.connectOverCDP('http://127.0.0.1:9222');
const pages = b.contexts().flatMap(c=>c.pages());
const page = pages.find(p=>p.url().startsWith(BASE)) || pages[0];
const s = await page.context().newCDPSession(page);
await s.send('Network.enable');
const reqs = [];
s.on('Network.requestWillBeSent', e => { if (e.request.url.includes('/checklist-bought')) reqs.push({phase:'req', method:e.request.method, url:e.request.url, body:e.request.postData}); });
s.on('Network.responseReceived', e => { if (e.response.url.includes('/checklist-bought')) reqs.push({phase:'res', status:e.response.status, url:e.response.url}); });
s.on('Network.loadingFailed', e => { if ((e.requestId||'') && reqs.length) reqs.push({phase:'fail', err:e.errorText}); });
const consoleLogs = [];
s.on('Runtime.consoleAPICalled', e => consoleLogs.push(e.args.map(a=>a.value??a.description).join(' ')));
await s.send('Runtime.enable');

const token = await page.evaluate(() => new Promise(r => { const o=indexedDB.open('ProvisionDB'); o.onsuccess=()=>{const g=o.result.transaction('auth','readonly').objectStore('auth').get('tokens'); g.onsuccess=()=>r(g.result?.accessToken);};}));
const api = (p, m='GET', body) => fetch(API+p, { method:m, headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'}, body: body?JSON.stringify(body):undefined }).then(async r => ({status:r.status, body: await r.text()}));

console.log('fixture reset', JSON.stringify(await api('/trips/31/checklist-bought','PUT',{items:[]})));
await page.goto(BASE+'/trips/31?stage=store', { waitUntil:'domcontentloaded' });
await page.waitForSelector('label.check-hit', { timeout: 20000 });
await page.waitForTimeout(1500);

const row = page.locator('[data-testid^="bought-checkbox-"]:not(:checked)').first();
const id = (await row.getAttribute('data-testid')).replace('bought-checkbox-','');
await s.send('Network.emulateNetworkConditions', { offline:true, latency:0, downloadThroughput:0, uploadThroughput:0 });
await row.locator('xpath=ancestor::label[contains(@class,"check-hit")]').click();
await page.waitForTimeout(1200);
const q1 = await page.evaluate(() => new Promise(r => { const o=indexedDB.open('ProvisionDB'); o.onsuccess=()=>{const g=o.result.transaction('syncQueue','readonly').objectStore('syncQueue').getAll(); g.onsuccess=()=>r(g.result.map(x=>({t:x.entityType,a:x.action,p:x.payload})));};}));
const d1 = await page.evaluate(() => new Promise(r => { const o=indexedDB.open('ProvisionDB'); o.onsuccess=()=>{const g=o.result.transaction('dirtyFlags','readonly').objectStore('dirtyFlags').getAll(); g.onsuccess=()=>r(g.result);};}));
console.log('after offline click: id', id, 'queue', JSON.stringify(q1), 'dirty', JSON.stringify(d1));
await s.send('Network.emulateNetworkConditions', { offline:false, latency:0, downloadThroughput:-1, uploadThroughput:-1 });
await page.evaluate(() => window.dispatchEvent(new Event('online')));
const fr = await page.evaluate(() => (typeof window.__provisionForceSync==='function') ? window.__provisionForceSync() : 'no hook');
console.log('forceSync', JSON.stringify(fr));
await page.waitForTimeout(4000);
console.log('network events', JSON.stringify(reqs, null, 1));
console.log('console', JSON.stringify(consoleLogs.slice(-15), null, 1));
const q2 = await page.evaluate(() => new Promise(r => { const o=indexedDB.open('ProvisionDB'); o.onsuccess=()=>{const g=o.result.transaction('syncQueue','readonly').objectStore('syncQueue').count(); g.onsuccess=()=>r(g.result);};}));
console.log('queue last', q2, 'server', JSON.stringify(await api('/trips/31/checklist-bought')));
await b.close();
