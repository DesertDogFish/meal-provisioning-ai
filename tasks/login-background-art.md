# Задача: вернуть фон-арт на экран входа

Status: READY
Created: 2026-12-07
Closed:
Источник: вопрос владельца 07.12.2026 «где фоновая картинка на экране логина, которая была?».

## Что было в оригинале
- Ассет: `src/assets/atmosphere/sea-login.webp` (море, кадр целиком).
- Разметка: `<div class="login-art" style={{backgroundImage: url(seaLogin)}}/>` + `<div class="login-art-veil"/>`,
  контент поверх — `.login-content` с `z-index: 1`.
- Стили `src/styles/atmosphere.css`:
  `.login-art` — `position:absolute; inset:-12% 0; background-size:cover; background-position:center 38%;`
  Ken Burns: `animation: login-kenburns 44s var(--ease) infinite alternate` (scale 1 → 1.07, сдвиг −1.2%).
  `.login-art-veil` — градиент от 30% к 90% `--bg-0`; в светлой теме вуаль плотнее.
  При `prefers-reduced-motion` анимация выключается.

## Почему пропало в макете
В `login-web.html` и `m-login.html` я поставил только радиальный градиент, ассет не копировал.

## Что сделать
- [ ] 1. Скопировать `sea-login.webp` в `provisions/design-lab/assets/`.
- [ ] 2. Перенести `.login-art` / `.login-art-veil` / `.login-content` и Ken Burns в общий CSS макетов.
- [ ] 3. Подключить на веб- и мобильном экране входа; вуаль по теме, отключение анимации при reduced-motion.
- [ ] 4. Проверить контраст формы поверх арта (карточка формы — на `--bg-1`, AA).

## Результаты (заполнить при закрытии)
