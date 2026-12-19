/**
 * 5A.14 · прочие маршруты панели: единый реестр вторичных экранов и страница
 * каркаса S1 (/shell) 1:1 из макета provisions/orchestrator-panel-app
 * (screens/raw/01-shell.html и styles/app.css .frame-*).
 *
 * Реестр - единственное место связи «путь -> компонент», чтобы shell.jsx
 * избавился от собственного набора if: он передаёт сюда path и transport.
 * Экраны уведомлений,
 * служебных состояний, стека эпика и формы новой карточки живут в своих
 * модулях; отчёт тика и мастер модели - отдельные карточки 5A.14 и попадут
 * в реестр, когда их экраны появятся.
 */
import React from 'react'

import ROUTES_CSS from '../styles/routes-css.js'
import { Component as EpicScreen } from './epic.jsx'
import { Component as NewCardScreen } from './new-card.jsx'
import { Component as NotificationsScreen } from './notifications.jsx'
import { Component as StatesScreen } from './states.jsx'

/** Страница S1: область контента каркаса и слот выбранной вкладки. */
export function ShellDesignScreen() {
  return (
    <section className="surface-panel frame-panel orch-shell-design" aria-labelledby="frame-title">
      <style>{ROUTES_CSS}</style>
      <div className="frame-head">
        <div>
          <span className="eyebrow">S1 · каркас панели</span>
          <h1 id="frame-title">Область контента</h1>
          <p>Шапка 56 px, табы по центру. Контент лежит на поверхности с радиусом 14 px и отступом 16 px от края панели — сюда подключается выбранная вкладка.</p>
        </div>
        <div className="frame-tags" aria-label="Параметры каркаса">
          <span className="tag">1440 × 900</span>
          <span className="tag">мин. 1024 × 720</span>
          <span className="tag">surface · 14</span>
        </div>
      </div>
      <div className="frame-slot">
        <span className="frame-slot-icon" aria-hidden="true"><i className="i i-layers" /></span>
        <h2 className="frame-slot-title">Слот выбранной вкладки</h2>
        <p className="frame-slot-text">Доска, метрики, журнал и настройки открываются здесь. Под табами — общий контейнер, фон панели остаётся <span className="mono">bg</span>.</p>
      </div>
    </section>
  )
}

/**
 * Вторичные маршруты 5A.14: путь, подпись и компонент экрана.
 * Порядок - порядок экранов в макете; пути уникальны.
 */
export const SECONDARY_ROUTES = Object.freeze([
  Object.freeze({ path: '/notifications', label: 'Уведомления', Component: NotificationsScreen }),
  Object.freeze({ path: '/states', label: 'Служебные состояния', Component: StatesScreen }),
  Object.freeze({ path: '/epic', label: 'Стек эпика', Component: EpicScreen }),
  Object.freeze({ path: '/new-card', label: 'Новая карточка', Component: NewCardScreen }),
  Object.freeze({ path: '/shell', label: 'Каркас панели', Component: ShellDesignScreen }),
])

/**
 * Маршрут по пути или null: '/epic' и '/epic/42' совпадают, '/epic-stack' - нет.
 * Хвост после '/' - подмаршрут экрана, поэтому граница проверяется явно.
 */
export function matchRoute(path) {
  const value = typeof path === 'string' ? path : ''
  return SECONDARY_ROUTES.find((route) => value === route.path || value.startsWith(route.path + '/')) ?? null
}

/** Содержимое прочего маршрута: экран из реестра или ничего (catch-all решает shell). */
export function RouteOutlet({ path, transport }) {
  const route = matchRoute(path)
  if (!route) return null
  const Screen = route.Component
  return <Screen transport={transport} />
}
