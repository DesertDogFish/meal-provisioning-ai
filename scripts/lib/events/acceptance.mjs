import { isKnownKind, VERDICTS_BY_KIND } from './schema.mjs';

const isCount = (v) => Number.isInteger(v) && v >= 0;
const isFilled = (v) => typeof v === 'string' && v.trim().length > 0;
const hasArtifacts = (v) => Array.isArray(v) && v.length > 0;

/** Виды события, которые intake отклоняет при непрочитанных обязательных комментариях (§10.5). */
const ACK_GATED_KINDS = Object.freeze(['ready_for_accept', 'review_verdict', 'test_verdict']);

/** Вердикт, который двигает событие вперёд; обратный - возврат потоку. */
const POSITIVE_VERDICT = Object.freeze({ review_verdict: 'approve', test_verdict: 'ok' });

/**
 * Правила приёмки события оркестратором (k4638): что делать с сообщением потока.
 *  - accept   - принимаем: ready_for_accept с numbers.failed = 0 и непустыми artifacts,
 *               blocked с причиной, вердикт approve/ok, корректные started/stage/done;
 *  - return   - возвращаем потоку: у ready_for_accept нет numbers, failed > 0 или
 *               пустые artifacts; у любого kind - failed > 0 (сигнал о падениях
 *               молча не принимается); вердикт reject/fail;
 *  - escalate - решает оркестратор: неизвестный kind, blocked без reason, started
 *               без полного readAck при pendingAck или сдача/вердикт при нём.
 * Правила «нет numbers» и «пустые artifacts» касаются ready_for_accept: только там
 * эти поля обязательны (schema.mjs -> REQUIRED_BY_KIND).
 *
 * opts.pendingAck - обязательные непрочитанные комментарии карточки на момент
 * события (§10.5): started обязан подтвердить их чтение в readAck, а ready_for_accept
 * и вердикты при непрочитанных intake не принимает.
 */
export function acceptanceOf(event, { pendingAck = [] } = {}) {
  const kind = event?.kind;
  if (!isKnownKind(kind)) return 'escalate';

  const pending = Array.isArray(pendingAck) ? pendingAck : [];
  if (pending.length > 0) {
    if (kind === 'started') {
      const ack = Array.isArray(event.readAck) ? event.readAck : [];
      if (pending.some((id) => !ack.includes(id))) return 'escalate';
    } else if (ACK_GATED_KINDS.includes(kind)) {
      return 'escalate';
    }
  }

  if (kind === 'blocked') return isFilled(event.reason) ? 'accept' : 'escalate';
  if (kind === 'ready_for_accept') {
    const numbers = event.numbers;
    if (!numbers || !isCount(numbers.passed) || !isCount(numbers.failed)) return 'return';
    if (numbers.failed > 0) return 'return';
    return hasArtifacts(event.artifacts) ? 'accept' : 'return';
  }
  if (Object.hasOwn(POSITIVE_VERDICT, kind)) {
    const verdicts = VERDICTS_BY_KIND[kind] ?? [];
    if (!verdicts.includes(event.verdict)) return 'escalate';
    return event.verdict === POSITIVE_VERDICT[kind] ? 'accept' : 'return';
  }
  const failed = event.numbers?.failed;
  return isCount(failed) && failed > 0 ? 'return' : 'accept';
}
