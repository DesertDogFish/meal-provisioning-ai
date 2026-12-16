/**
 * k1687/k4008: сид и уборка ручных позиций для гейта паритета (вынесено из full-diff).
 */

/**
 * k1687: часть ролей карты data-зависима (например `manual-*` — ручные позиции
 * мобильного меню). Макет нарисован с позициями, а эталонный полигон 37 пуст,
 * поэтому гейт сравнивал «форму с данными» и «форму без данных»
 * (skills/design-parity.md §12) и вечно показывал 5 пропусков, хотя компонент
 * их рисует. Экран со `seedManualItems: true` в карте готовит одну позицию дня
 * через тот же API, что и UI, перед замером и удаляет её после: состояние данных
 * совпадает с макетом, полигон остаётся в эталоне (никаких правок `--reset`).
 */
export async function seedManualItem(page, tripId) {
  return page.evaluate(async (trip) => {
    const token = localStorage.getItem('accessToken');
    const headers = { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) };
    const get = async (path) => {
      try {
        const res = await fetch(path, { headers, signal: AbortSignal.timeout(10000) });
        return res.ok ? await res.json() : null;
      } catch { return null; }
    };
    const tripData = await get('/api/v1/trips/' + trip);
    if (String(tripData?.name || '').startsWith('MOCK PARITY')) {
      return { skipped: 'фикстура: ручные позиции уже в данных' };
    }
    if (!String(tripData?.name || '').startsWith('AGENT TEST')) {
      return { error: 'поход не полигон («AGENT TEST …») — сид не создаю' };
    }
    const existing = (await get('/api/v1/trips/' + trip + '/manual-items')) || [];
    for (const item of Array.isArray(existing) ? existing : []) {
      await fetch('/api/v1/trips/' + trip + '/manual-items/' + item.id, {
        method: 'DELETE',
        headers,
        signal: AbortSignal.timeout(10000),
      }).catch(() => {});
    }
    const dayId = tripData?.days?.[0]?.id;
    if (dayId == null) return { error: 'у похода нет дней' };
    const recipes = await get('/api/v1/trips/' + trip + '/recipes');
    const recipeId = Array.isArray(recipes) && recipes[0] ? recipes[0].id : null;
    if (recipeId == null) return { error: 'у похода нет рецептов (нет продукта для позиции)' };
    const recipe = await get('/api/v1/recipes/' + recipeId);
    const ingredientId = recipe?.ingredients?.[0]?.ingredientId;
    if (ingredientId == null) return { error: 'в рецепте нет продуктов' };
    try {
      const res = await fetch('/api/v1/trips/' + trip + '/manual-items', {
        method: 'POST', headers,
        body: JSON.stringify({ dayId, ingredientId, amount: 0.2 }),
      });
      if (!res.ok) return { error: 'POST manual-items → ' + res.status };
      const body = await res.json().catch(() => null);
      return body?.id != null ? { id: String(body.id) } : { error: 'ответ без id' };
    } catch (e) { return { error: String(e && e.message || e) }; }
  }, tripId);
}


/**
 * Страховочная уборка сида из Node, а не из браузера: в браузере у mock-страницы
 * другой origin и токен может отсутствовать, из-за чего DELETE молча не проходил
 * и позиции копились (наблюдались id 32, 35, 86). Логин — те же PARITY_EMAIL/PASSWORD,
 * что у гейта; удаляются только ручные позиции указанного похода.
 */
export async function dropManualItemsNode(tripId) {
  try {
    const api = process.env.PARITY_API || 'http://localhost:8080/api/v1';
    const login = await fetch(api + '/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: process.env.PARITY_EMAIL || 'review@provision.app',
        password: process.env.PARITY_PASSWORD || 'review12345',
      }),
    });
    if (!login.ok) return;
    const token = (await login.json());
    const auth = { Authorization: 'Bearer ' + (token.accessToken || token.token) };
    const list = await (await fetch(api + '/trips/' + tripId + '/manual-items', { headers: auth })).json();
    for (const item of Array.isArray(list) ? list : []) {
      const del = await fetch(api + '/trips/' + tripId + '/manual-items/' + item.id, { method: 'DELETE', headers: auth });
      if (del.status >= 400 && del.status !== 404) {
        console.error('[seed] node-уборка ' + item.id + ' → ' + del.status);
      }
    }
  } catch (e) {
    console.error('[seed] node-уборка не удалась: ' + (e && e.message || e));
  }
}

export async function dropManualItem(page, tripId, itemId) {
  for (let attempt = 1; attempt <= 2; attempt += 1) {
    try {
      const status = await page.evaluate(async ({ trip, id }) => {
        const token = localStorage.getItem('accessToken');
        const res = await fetch('/api/v1/trips/' + trip + '/manual-items/' + id, {
          method: 'DELETE',
          headers: token ? { Authorization: 'Bearer ' + token } : {},
          signal: AbortSignal.timeout(10000),
        });
        return res.status;
      }, { trip: tripId, id: itemId });
      if (status === 204 || status === 200 || status === 404) return;
      console.error('[seed] DELETE manual-items ' + itemId + ' → ' + status + ' (попытка ' + attempt + ')');
    } catch (e) {
      console.error('[seed] не удалось убрать ручную позицию ' + itemId + ': ' + (e && e.message || e));
    }
  }
}
