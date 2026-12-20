// k5936: рамки эпиков и их детей - один текст правил для BOARD_CSS (доска) и
// EPIC_CSS (стек эпика): цвет - токен --epic-* по data-epic (тон из epicTone(id)),
// у ребёнка та же рамка пунктиром. Правила вставляются внутрь @scope своего корня.
export default `
  [data-epic="mint"] { --epic-color: var(--epic-mint); }
  [data-epic="blue"] { --epic-color: var(--epic-blue); }
  [data-epic="yellow"] { --epic-color: var(--epic-yellow); }
  [data-epic="pink"] { --epic-color: var(--epic-pink); }
  [data-epic="violet"] { --epic-color: var(--epic-violet); }
  [data-epic="orange"] { --epic-color: var(--epic-orange); }
  .task-card[data-epic] .task-card__surface { padding-right: 6px; border-width: 4px; border-color: var(--epic-color); }
  .task-card[data-epic] .tc-layer { border-color: var(--epic-color); }
  .task-card[data-epic][data-epic-role="child"] .task-card__surface { border-width: 3px; border-style: dashed; box-shadow: none; }
  .d1-epic-child-card[data-epic] { border-color: var(--epic-color); border-style: dashed; }
`
