// k5770: Node-вход в чистые функции клиента для тестов без DOM.
//
// У DSH один рантайм-файл клиента - client.js (lazy-CJS, без относительных импортов),
// поэтому логика живёт в его фабрике, а этот адаптер материализует фабрику через
// test-harness и отдаёт namespace render. В браузерный бандл файл не входит.
import { loadClientExports } from './client/test-harness.mjs'

const client = await loadClientExports()

export const {
  groupBoard, panelState, cardSummary, eventLine, movePayload, commentPayload,
  notePayload, ackPayload, flowPayload, flowDecision, flowRefusal, commentAck, pickWorkspaceId,
  resourceState, settingSections, settingInput, settingPayload,
  soulSetPayload, soulInsertPayload, soulRestorePayload, soulVersionLine,
  metricsPath, metricView, journalPath, journalMerge, journalLine,
  attachmentList, attachmentPayload,
} = client.render
