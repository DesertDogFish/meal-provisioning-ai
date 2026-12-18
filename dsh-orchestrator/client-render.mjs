// k5770: Node-вход в чистые функции клиента для тестов без DOM.
//
// client.js теперь React-бандл панели, а прежний lazy-CJS клиент сохранён в client.legacy.js:
// его чистые функции и проверяет этот адаптер через test-harness. В браузерный бандл файл не входит.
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
