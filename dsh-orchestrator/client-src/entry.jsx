/**
 * Клиентская половина панели оркестратора: два слота DSH - main (сама панель,
 * стартует на /board) и sidebar.panellist (компактная запись в боковой панели).
 */
import React from 'react'
import { AppShell, SidebarView, installPanelStyles } from './shell.jsx'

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
  },
}

export default plugin
export { AppShell, SidebarView }
