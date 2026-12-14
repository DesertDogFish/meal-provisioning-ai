/* eslint-disable @typescript-eslint/no-explicit-any -- граница mock: тело/ответ как есть */
const seen = new Map<string, { stagingId: number; name: string; imageUrl: string }>();
let nextId = 700;

/** k694: mock импорта рецепта по URL — отчёт с matched/unresolved/warnings. */
export function handleRecipeDraftImport(method: string, path: string, body?: unknown): unknown {
  const payload = body as { url?: unknown } | undefined;
  if (path === '/admin/recipes/import' && method === 'POST') {
    const url = String(payload?.url ?? '').trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      throw { status: 400, title: 'Validation Error', detail: 'VALIDATION_ERROR: нужен http(s)-адрес страницы с рецептом' };
    }
    const existing = seen.get(url);
    if (existing) {
      return {
        status: 'duplicate', stagingId: existing.stagingId, importStatus: 'PENDING', url,
        name: existing.name, imageUrl: existing.imageUrl, sourceUrl: url, sourceName: 'example.com',
        matched: [], unresolved: [],
        warnings: ['Этот адрес уже импортирован — черновик в тамбуре'],
      };
    }
    if (url.includes('unreachable')) {
      return { status: 'failed', stagingId: null, importStatus: 'FAILED', url, name: null, imageUrl: null, sourceUrl: url, matched: [], unresolved: [], warnings: ['Страница не скачалась'] };
    }
    const stagingId = nextId++;
    const name = 'Импортированное блюдо';
    const imageUrl = 'https://example.com/recipe.jpg';
    seen.set(url, { stagingId, name, imageUrl });
    return {
      status: 'queued', stagingId, importStatus: 'PENDING', url, name, imageUrl,
      sourceUrl: url, sourceName: 'example.com', steps: '1. Подготовить\n2. Приготовить',
      matched: [
        { line: 'Курица 500 г', ingredientId: 'ing1', ingredientName: 'Курица', unit: 'кг', amount: 0.5, vague: false },
        { line: 'Соль по вкусу', ingredientId: 'ing2', ingredientName: 'Соль', unit: 'PCS', amount: null, vague: true },
      ],
      unresolved: [{ line: 'Щепотка шафрана', reason: 'продукт не найден в каталоге' }],
      warnings: ['Дубль в составе «соль» объединён'],
    };
  }
  throw { status: 404, message: 'Not found', detail: `Recipe import route ${path} not implemented` };
}
