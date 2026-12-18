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

    ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register(
      { name: 'main', key: 'orchestrator' },
      AppShell,
    )), 'orchestrator: main panel')

    ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
      { name: 'sidebar.panellist', id: 'orchestrator', order: 31, label: () => 'Оркестратор' },
      SidebarView,
    )), 'orchestrator: sidebar entry')
  },
}

export default plugin
export { AppShell, SidebarView }
