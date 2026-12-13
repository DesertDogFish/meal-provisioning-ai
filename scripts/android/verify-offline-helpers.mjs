/** k1830: чистые хелперы CDP-проверки Android — без adb, покрыты юнит-тестами. */

/** Запрос PUT /checklist-bought — единственный, чей ответ мы ждём. */
export function isChecklistPutRequest(url, method) {
  return String(url).includes('/checklist-bought') && method === 'PUT';
}

/** Ответ на PUT: OPTIONS-предполёт тоже отвечает 200, но его method не PUT. */
export function isChecklistPutResponse(url, method) {
  return String(url).includes('/checklist-bought') && method === 'PUT';
}

/** Итог по накопленным событиям: 2xx-ответ PUT или null. */
export function findPutOk(events) {
  return (events ?? []).find((e) => e && e.phase === 'put-response' && e.status >= 200 && e.status < 300) ?? null;
}
