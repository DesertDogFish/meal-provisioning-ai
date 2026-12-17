import { isKnownKind } from './schema.mjs';

const isCount = (v) => Number.isInteger(v) && v >= 0;
const isFilled = (v) => typeof v === 'string' && v.trim().length > 0;
const hasArtifacts = (v) => Array.isArray(v) && v.length > 0;

/**
 * Правила приёмки события оркестратором (k4638): что делать с сообщением потока.
 *  - accept   - принимаем: ready_for_accept с numbers.failed = 0 и непустыми artifacts,
 *               blocked с причиной, корректные started/stage/done;
 *  - return   - возвращаем потоку: у ready_for_accept нет numbers, failed > 0 или
 *               пустые artifacts; у любого kind - failed > 0 (сигнал о падениях
 *               молча не принимается);
 *  - escalate - решает оркестратор: неизвестный kind или blocked без reason.
 * Правила «нет numbers» и «пустые artifacts» касаются ready_for_accept: только там
 * эти поля обязательны (schema.mjs -> REQUIRED_BY_KIND).
 */
export function acceptanceOf(event) {
  const kind = event?.kind;
  if (!isKnownKind(kind)) return 'escalate';
  if (kind === 'blocked') return isFilled(event.reason) ? 'accept' : 'escalate';
  if (kind === 'ready_for_accept') {
    const numbers = event.numbers;
    if (!numbers || !isCount(numbers.passed) || !isCount(numbers.failed)) return 'return';
    if (numbers.failed > 0) return 'return';
    return hasArtifacts(event.artifacts) ? 'accept' : 'return';
  }
  const failed = event.numbers?.failed;
  return isCount(failed) && failed > 0 ? 'return' : 'accept';
}
