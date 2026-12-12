/**
 * k1681 (аудит офлайн-флоу, п.7): единственная копия неотправленных правок лежит
 * в IndexedDB, а браузер вправе её вытеснить (особенно iOS/Safari). Просим
 * `navigator.storage.persist()` один раз на старте: это не гарантия, но без
 * запроса шансов ноль. Ошибки и отсутствие API не должны ломать приложение.
 */
export async function requestPersistentStorage(): Promise<boolean> {
  try {
    const storage = typeof navigator !== 'undefined' ? navigator.storage : undefined;
    if (!storage?.persist) return false;
    if (await storage.persisted?.()) return true;
    return await storage.persist();
  } catch {
    return false;
  }
}
