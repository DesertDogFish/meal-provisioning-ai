# k1211 — «Отметить всё купленным» (#ov-markall)

## Сделано
- Новая `MarkAllConfirmModal.tsx` (trip-web #ov-markall): `.modal` 440,
  title 17/700 «Отметить всё купленным?» / «Снять все отметки?», sub с числом позиций,
  текст 14/1.55, foot «Отмена» soft / «Подтвердить» primary 44.
- `TripShopTab`: кнопка «Отметить всё купленным / Снять все отметки» теперь открывает
  подтверждение, а не меняет всё сразу; подтверждение вызывает прежний `onSetAll`.
- Общий `Modal`: overlay 72% + blur 6, z120, Esc/клик вне; автофокус на «Отмена».

## Замеры (Playwright, stage=store)
```
modal: 440×204
кнопки: 87×44 и 137×44
текст: font-size 14px, line-height 21.7px (1.55)
focus: «Отмена»
```

## Гейты
typecheck чисто · lint 0 errors / 484 warnings · build ok.