// Публичный фасад хранилища оркестратора (k4636): наружу отдаются только репозитории.
// Соединение SQLite не покидает scripts/lib/store/ - слой можно заменить на HTTP/MCP.
import { createReceiptsRepository, openDatabase, resolveDbPath, withTransaction } from './db.mjs';
import { createCardsRepository, createColumnsRepository, createReleasesRepository } from './cards.mjs';
import { createEventsRepository } from './events.mjs';
import { createAgentsRepository } from './agents.mjs';
import { createMeasurementsRepository } from './measurements.mjs';
import { createNotificationsRepository } from './notifications.mjs';
import { createHypothesesRepository } from './hypotheses.mjs';
import { createCiStatusRepository } from './ci-status.mjs';
import { createSettingsRepository } from './settings.mjs';

/** Открыть хранилище в файле (по умолчанию .dsh/orchestrator.db проекта) и собрать репозитории. */
export function openStore({ file = '', root } = {}) {
  const dbFile = resolveDbPath({ root, file });
  const db = openDatabase({ file: dbFile });
  let closed = false;
  return {
    file: dbFile,
    columns: createColumnsRepository(db),
    cards: createCardsRepository(db),
    releases: createReleasesRepository(db),
    events: createEventsRepository(db),
    agents: createAgentsRepository(db),
    measurements: createMeasurementsRepository(db),
    notifications: createNotificationsRepository(db),
    hypotheses: createHypothesesRepository(db),
    ciStatus: createCiStatusRepository(db),
    settings: createSettingsRepository(db),
    // Идемпотентность мутаций (P18, §6.4): тула берёт receipts.once вместо своей транзакции.
    receipts: createReceiptsRepository(db),
    transaction: (fn) => withTransaction(db, fn),
    close() {
      if (closed) return;
      closed = true;
      db.close();
    },
  };
}
