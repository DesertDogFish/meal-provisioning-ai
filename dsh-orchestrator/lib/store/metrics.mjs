import { queryMetric, METRIC_QUERIES } from '../process/metrics/queries.mjs';

/**
 * k5912: read-only доступ сервисов к SQL-метрикам store (lib/process/metrics/queries.mjs).
 * Соединение SQLite наружу не отдаётся: наружу - только именованный запрос метрики.
 */
export function createMetricsRepository(db) {
  return Object.freeze({
    names: Object.freeze(Object.keys(METRIC_QUERIES)),
    query: (name, options = {}) => queryMetric(db, name, options),
  });
}
