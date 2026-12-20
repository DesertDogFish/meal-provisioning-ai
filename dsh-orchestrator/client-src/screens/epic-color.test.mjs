// k5936: цвет рамки эпика детерминирован по id, палитра - токены --epic-*.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import EPIC_FRAME_CSS from '../styles/epic-frame-css.js'
import { EPIC_TONES, epicTone } from './epic-color.js'

test('epicTone: стабилен для одного id и меняется между эпиками', () => {
  for (const id of ['k20', 'k40', 'k5936', 'epic-1']) {
    assert.equal(epicTone(id), epicTone(id), 'тон одного id стабилен: ' + id)
    assert.ok(EPIC_TONES.includes(epicTone(id)), 'тон из палитры: ' + id)
  }
  const tones = new Set(['k20', 'k21', 'k22', 'k40', 'k50', 'k60', 'k70'].map((id) => epicTone(id)))
  assert.ok(tones.size >= 3, 'разные эпики получают разные цвета, а не один mint: ' + [...tones].join(','))
  assert.equal(epicTone(''), epicTone(''))
})

test('рамки эпиков: цвет по data-epic, ребёнок - пунктир того же цвета', () => {
  for (const tone of EPIC_TONES) {
    assert.ok(EPIC_FRAME_CSS.includes('[data-epic="' + tone + '"]'), 'нет тона ' + tone)
  }
  assert.ok(EPIC_FRAME_CSS.includes('border-color: var(--epic-color)'), 'рамка эпика берёт цвет тона')
  assert.ok(
    /data-epic-role="child"[\s\S]*?border-style:\s*dashed/.test(EPIC_FRAME_CSS),
    'рамка ребёнка эпика пунктирная',
  )
  assert.ok(EPIC_FRAME_CSS.includes('.d1-epic-child-card[data-epic]'), 'ребёнок в стеке тоже получает тон эпика')
})
