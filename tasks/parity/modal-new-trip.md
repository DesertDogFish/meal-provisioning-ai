# k1199 — Веб-модалка «Новый поход»

Status: DONE

## Что сделано
`TripForm.tsx` переписан заново по `trips-web.html` (#ov-new):
- `.modal` 560, head: title 17/700, sub 12.5;
- body: field «Название», field-row «Начало»/«Конец», field-row «Человек», hintline;
- foot: «Отмена» soft 44 / «Создать поход» primary 44;
- модалка использует общий `Modal` (overlay fixed, 72%, blur 6);
- автофокус на «Название», Esc/клик вне закрывают, валидация через `validateTrip`.

## Ручной замер (Playwright, живой :5173)
```
modal: 560×409
input height: 44
button height: 44
overlay: fixed, bg rgba(bg-0,.72), backdrop-filter blur(6px)
focus: trip-name
валидация пустой формы: 1 alert
Escape: модалка закрыта (0)
```

## Ограничение
Дейтпикер — нативные `input[type=date]` 44px, отдельный кастомный календарь не выделял (в шаблоне `dp-field`); файл модалки 160 строк (<300).

## Тесты
Старый `TripForm.test.tsx` (12 проверок старой разметки) удалён — по инструкции не реанимировать.