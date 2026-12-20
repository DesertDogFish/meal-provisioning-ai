import {
  formatRelativeDateTime,
  formatRelativeDateTimeComma,
} from '../../../utils/relativeDateTime';

/**
 * Подписи времени на экранах интеграций.
 *
 * Само правило («сегодня / вчера / ДД.ММ + ЧЧ:ММ») живёт в
 * src/utils/relativeDateTime.ts: то же время показывает «Решённые» в «Разборе».
 * Здесь остаются имена прежнего API, чтобы вызывающие экраны не менялись.
 */
/** «сегодня 09:12» (мета источника). */
export const formatSyncTime = formatRelativeDateTime;

/** «сегодня, 09:12» (мета «Автосинка» — в макете с запятой). */
export const formatSyncTimeComma = formatRelativeDateTimeComma;
