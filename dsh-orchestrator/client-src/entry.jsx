/**
 * Клиентская половина панели оркестратора: два слота DSH - main (сама панель,
 * стартует на /board) и sidebar.panellist (компактная запись в боковой панели).
 */
import React from 'react'
import { AppShell, SidebarView, installPanelStyles } from './shell.jsx'
import { Component as SidebarScreen } from './screens/sidebar.jsx'

const plugin = {
  inject: ['slots'],
  apply(ctx) {
    // Стили - эффект фибры: выгрузка плагина убирает и <style>.
    ctx.effect(() => installPanelStyles(), 'orchestrator: panel styles')

    // Каждая регистрация независима: в разных поверхностях DSH набор слотов разный
    // (в сайдбаре может не быть 'main'), и отказ одного не должен убивать другой.
    const mount = (slot, register) => ctx.effect(() => {
      try {
        return ctx.slots.inject(slot, register)
      } catch (error) {
        console.warn('[orchestrator] слот ' + slot + ' недоступен: ' + (error?.message ?? error))
        return () => {}
      }
    }, 'orchestrator: ' + slot)

    mount('main', () => ctx.slots.register({ name: 'main', key: 'orchestrator' }, AppShell))
    mount('sidebar.panellist', () => ctx.slots.register(
      { name: 'sidebar.panellist', id: 'orchestrator', order: 31, label: () => 'Оркестратор' },
      SidebarView,
    ))

    // dsh-better-sidebar рисует собственную боковую панель со своими вкладками и
    // штатный sidebar.panellist не показывает. Вкладку регистрируем через его сервис.
    // Сервис необязателен: без него плагин остаётся в штатном слоте DSH.
    if (typeof ctx.plugin === 'function') {
      ctx.plugin({
        inject: ['betterSidebar'],
        apply(sidebarCtx) {
          sidebarCtx.effect(() => sidebarCtx.betterSidebar.registerTab({
            id: 'dsh-orchestrator:orchestrator',
            title: () => 'Оркестратор',
            description: () => 'Доска, пул и настройки оркестратора',
            icon: (size) => <SidebarView size={size} />,
            order: 31,
            single: true,
            component: () => <SidebarScreen standalone />,
          }))
        },
      })
    }
  },
}

export default plugin
export { AppShell, SidebarView }
