# 交接：orchestrator-panel → React + Vite（TypeScript）

> 给写代码的模型看：照这份把设计稿做成真页面。设计稿就是源码——每屏一个 HTML，样式在 tokens.css 等样式表里；元素上的行内 `style="…"` 多半是用户在工作台里手调的，值以它为准（做成组件时并进组件的样式）。先读源文件（现在的，别照你之前写过的内容），截图只用来对照，别凭截图猜数值。

## 做什么

- 设计目录：`D:\Study\Code\meal-provisioning-ai\provisions\orchestrator-panel`（21 屏，web 1280×800）
- 响应式设备（CSS px）：1440x900、1024x720。同一屏适配所选设备，逐个检查滚动、换行和导航。
- 做到：`D:\Study\Code\meal-provisioning-ai\provisions\orchestrator-panel-app`（新建项目：`npm create vite@latest orchestrator-panel-app -- --template react-ts`，在 `D:\Study\Code\meal-provisioning-ai\provisions` 里跑）
- 框架：React + Vite（TypeScript）
- 生成时间：2026-12-17 22:32（UTC+3）

## 屏幕和路由

| 屏 | 设计文件 | 建议路由 | 截图（handoff/shots/） | 跳到 |
| --- | --- | --- | --- | --- |
| Каркас панели · Оркестратор | 01-shell.html | `/01-shell` | 01-shell-1.jpg、01-shell-mobile.jpg | 02-board、04-metrics、05-journal、06-settings、08-notifications |
| Доска · Оркестратор | 02-board.html | `/02-board` | 02-board-1.jpg、02-board-mobile.jpg | 01-shell、04-metrics、05-journal、06-settings、08-notifications、11-new-card、03-card-drawer、12-tick-report |
| Доска — тёмная тема · Оркестратор | 02-board-dark.html | `/02-board-dark` | 02-board-dark-1.jpg、02-board-dark-mobile.jpg | 01-shell、02-board、04-metrics、05-journal、06-settings、08-notifications、11-new-card、03-card-drawer-dark、12-tick-report |
| Карточка k4687 · Оркестратор | 03-card-drawer.html | `/03-card-drawer` | 03-card-drawer-1.jpg、03-card-drawer-mobile.jpg | 02-board、09-epic-stack |
| Карточка k4687 — тёмная тема · Оркестрат | 03-card-drawer-dark.html | `/03-card-drawer-dark` | 03-card-drawer-dark-1.jpg、03-card-drawer-dark-mobile.jpg | 02-board-dark、09-epic-stack |
| Метрики · Оркестратор | 04-metrics.html | `/04-metrics` | 04-metrics-1.jpg、04-metrics-2.jpg、04-metrics-3.jpg、04-metrics-mobile.jpg · （还有 1 段没截） | 01-shell、02-board、05-journal、06-settings、08-notifications、03-card-drawer |
| Журнал · Оркестратор | 05-journal.html | `/05-journal` | 05-journal-1.jpg、05-journal-2.jpg、05-journal-mobile.jpg | 01-shell、02-board、04-metrics、06-settings、08-notifications、03-card-drawer |
| Настройки · Оркестратор | 06-settings.html | `/06-settings` | 06-settings-1.jpg、06-settings-mobile.jpg | 02-board、06b-roles-soul、13-model-wizard |
| Боковая панель · Оркестратор | 07-sidebar.html | `/07-sidebar` | 07-sidebar-1.jpg、07-sidebar-2.jpg、07-sidebar-mobile.jpg | 02-board、11-new-card、03-card-drawer |
| Уведомления · Оркестратор | 08-notifications.html | `/08-notifications` | 08-notifications-1.jpg、08-notifications-mobile.jpg | 03-card-drawer、09-epic-stack、02-board |
| Стек эпика · Оркестратор | 09-epic-stack.html | `/09-epic-stack` | 09-epic-stack-1.jpg、09-epic-stack-2.jpg、09-epic-stack-mobile.jpg | 11-new-card、03-card-drawer |
| Служебные состояния · Оркестратор | 10-states.html | `/10-states` | 10-states-1.jpg、10-states-mobile.jpg | 11-new-card |
| Роли и Соул · Оркестратор | 06b-roles-soul.html | `/06b-roles-soul` | 第 2 批截 | 06-settings、02-board、06c-roles-history |
| Роли и Соул — тёмная тема · Оркестратор | 06b-roles-soul-dark.html | `/06b-roles-soul-dark` | 第 2 批截 | 06-settings、02-board-dark、06c-roles-history-dark |
| История версий · Оркестратор | 06c-roles-history.html | `/06c-roles-history` | 第 2 批截 | 06b-roles-soul |
| Новая карточка · Оркестратор | 11-new-card.html | `/11-new-card` | 第 2 批截 | 02-board |
| Отчёт тика · Оркестратор | 12-tick-report.html | `/12-tick-report` | 第 2 批截 | 02-board、05-journal |
| История версий — тёмная тема · Оркестрат | 06c-roles-history-dark.html | `/06c-roles-history-dark` | 第 2 批截 | 06b-roles-soul-dark |
| Добавить модель в пул · Оркестратор | 13-model-wizard.html | `/13-model-wizard` | 第 2 批截 | 06-settings |
| Доска и боковая панель · Оркестратор | index.html | `/` | 第 2 批截 | — |
| Карточка k4687 · Оркестратор | card.html | `/card` | 第 2 批截 | — |

## 设计变量

`tokens.css` 里 111 个变量（颜色 58 个：`--bg: #F7F8FA`、`--surface: #FFFFFF`、`--surface-2: #F1F3F6`、`--text: #1B1F24`、`--text-muted: #6B7280`、`--text-dim: #5E6672`、`--border: #E5E7EB`、`--border-strong: #D2D7DE`、`--accent: #2F6FED`、`--accent-soft: #E8F0FF` …）。

- 把 tokens.css 原样放进项目的全局样式（如 `src/styles/tokens.css`）并在入口引入；组件样式里一律用 `var(--…)`，别写死色值、字号。
- 别的样式表：`app.css`、`card.css`（公共样式，拆进对应组件或全局样式）

## 几屏共用的部分（做成组件）

- `.btn`：19 屏都有（02-board、02-board-dark、03-card-drawer、03-card-drawer-dark、04-metrics、05-journal、06-settings、07-sidebar、08-notifications、10-states、06b-roles-soul、06b-roles-soul-dark、06c-roles-history、11-new-card、12-tick-report、06c-roles-history-dark、13-model-wizard、index、card）→ `Btn` 组件
- `.page-under`：11 屏都有（03-card-drawer、03-card-drawer-dark、06-settings、06b-roles-soul、06b-roles-soul-dark、06c-roles-history、11-new-card、12-tick-report、06c-roles-history-dark、13-model-wizard、card）→ `PageUnder` 组件
- `.modal`：8 屏都有（06-settings、06b-roles-soul、06b-roles-soul-dark、06c-roles-history、11-new-card、12-tick-report、06c-roles-history-dark、13-model-wizard）→ `Modal` 组件
- `.is-active`：7 屏都有（02-board、02-board-dark、04-metrics、06-settings、11-new-card、index、card）→ `IsActive` 组件
- `.seg`：7 屏都有（02-board、02-board-dark、04-metrics、06-settings、11-new-card、index、card）→ `Seg` 组件
- `.select-wrap`：7 屏都有（02-board、02-board-dark、05-journal、06-settings、11-new-card、13-model-wizard、index）→ `SelectWrap` 组件
- `.app-bell`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppBell` 组件
- `.app-brand`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppBrand` 组件
- `.app-header`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppHeader` 组件
- `.app-profile-id`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppProfileId` 组件
- `.app-profile-link`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppProfileLink` 组件
- `.app-profile-menu`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppProfileMenu` 组件
- `.app-project`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppProject` 组件
- `.app-tab`：6 屏都有（01-shell、02-board、02-board-dark、04-metrics、05-journal、index）→ `AppTab` 组件

## 组件

- 每个组件实现为一个代码文件，多个路由引用同一个组件文件，别每屏复制。

### AppHeader

- 设计文件 `components/app-header.html` → 组件文件 `components/AppHeader.tsx`
- 参数 `active`（选填，默认 `"board"`）
- 插槽 无
- `data-status` 无
- `data-variant` 无
- 用在 `01-shell.html`、`02-board.html`、`02-board-dark.html`、`04-metrics.html`、`05-journal.html`
- 读取 mock 字段 无

### TaskCard

- 设计文件 `components/task-card.html` → 组件文件 `components/TaskCard.tsx`
- 参数 `href`（选填，默认 `"03-card-drawer.html"`）、`type`（选填，默认 `"feat"`）、`priority`（选填，默认 `"P2"`）、`status`（选填，默认 `"waiting"`）、`epic`（选填，默认 `""`）、`epicrole`（选填，默认 `""`）、`id`（必填）、`title`（必填）、`size`（选填，默认 `"C1"`）、`reason`（选填，默认 `""`）、`agent`（必填）、`time`（必填）、`unread`（选填，默认 `""`）、`stack`（选填，默认 `""`）
- 插槽 无
- `data-status` `blocked`、`running`、`waiting`
- `data-variant` 无
- 用在 `02-board.html`、`02-board-dark.html`、`07-sidebar.html`、`09-epic-stack.html`
- 读取 mock 字段 无

## 交互和状态

- 02-board.html：27 个输入控件（做成受控组件、加校验和出错状态）
- 02-board-dark.html：27 个输入控件（做成受控组件、加校验和出错状态）
- 03-card-drawer.html：3 个输入控件（做成受控组件、加校验和出错状态）
- 03-card-drawer-dark.html：3 个输入控件（做成受控组件、加校验和出错状态）
- 05-journal.html：5 个输入控件（做成受控组件、加校验和出错状态）
- 06-settings.html：110 个输入控件（做成受控组件、加校验和出错状态）
- 03-card-drawer.html 有 5 个状态：`description`（Описание）·默认，样式 2 处；`comments`（Комментарии），样式 6 处；`history`（История），样式 2 处；`attachments`（Вложения），样式 3 处；`attachments-empty`（Вложения — пусто），样式 3 处。是同一个页面的几种样子：做成一个组件 + 状态（如 `status: 'description' | 'comments' | 'history' | 'attachments' | 'attachments-empty'`），按 `[data-state="…"]` 那几条样式显示 / 隐藏，别拆成几个页面；会切状态的链接：03-card-drawer.html → description、03-card-drawer.html → comments、03-card-drawer.html → history、03-card-drawer.html → attachments。
- 03-card-drawer-dark.html 有 5 个状态：`description`（Описание）·默认，样式 2 处；`comments`（Комментарии），样式 6 处；`history`（История），样式 2 处；`attachments`（Вложения），样式 3 处；`attachments-empty`（Вложения — пусто），样式 3 处。是同一个页面的几种样子：做成一个组件 + 状态（如 `status: 'description' | 'comments' | 'history' | 'attachments' | 'attachments-empty'`），按 `[data-state="…"]` 那几条样式显示 / 隐藏，别拆成几个页面；会切状态的链接：03-card-drawer-dark.html → description、03-card-drawer-dark.html → comments、03-card-drawer-dark.html → history、03-card-drawer-dark.html → attachments。
- 04-metrics.html 有 2 个状态：`default`（Метрики）·默认；`error`（Локальная ошибка блока），样式 3 处。是同一个页面的几种样子：做成一个组件 + 状态（如 `status: 'default' | 'error'`），按 `[data-state="…"]` 那几条样式显示 / 隐藏，别拆成几个页面。
- 06-settings.html 有 8 个状态：`models`（Модели и лимиты）·默认，样式 3 处；`access`（Доступ），样式 3 处；`board`（Доска），样式 3 处；`flow`（Флоу и типы），样式 3 处；`release`（Релиз и проверки），样式 3 处；`automation`（Автоматизация），样式 3 处；`notifications`（Уведомления），样式 3 处；`experiments`（Эксперименты），样式 3 处。是同一个页面的几种样子：做成一个组件 + 状态（如 `status: 'models' | 'access' | 'board' | 'flow' | 'release' | 'automation' | 'notifications' | 'experiments'`），按 `[data-state="…"]` 那几条样式显示 / 隐藏，别拆成几个页面；会切状态的链接：06-settings.html → models、06-settings.html → access、06-settings.html → board、06-settings.html → flow、06-settings.html → release、06-settings.html → automation、06-settings.html → notifications、06-settings.html → experiments。
- 07-sidebar.html 有 4 个状态：`collapsed`（Свёрнуто）·默认；`triage`（Triage），样式 10 处；`done`（Done），样式 12 处；`archive`（Archive），样式 16 处。是同一个页面的几种样子：做成一个组件 + 状态（如 `status: 'collapsed' | 'triage' | 'done' | 'archive'`），按 `[data-state="…"]` 那几条样式显示 / 隐藏，别拆成几个页面；会切状态的链接：07-sidebar.html → triage、07-sidebar.html → done、07-sidebar.html → archive、07-sidebar.html → collapsed。
- 悬停 / 聚焦 / 按下的样式 123 处：照搬，别丢。
- 有深色样式：项目里也要能切（跟系统，或 `<html data-theme="dark">`）。

## 图片和字体

- 没有单独的图片、字体文件（图形都写在 HTML / SVG 里）。

## 做法和验收

1. 搭骨架：新建项目 `npm create vite@latest orchestrator-panel-app -- --template react-ts`，装好依赖和 react-router-dom；把 tokens.css（和公共样式表）搬进去。
2. 一屏一个页面，路由照上面的表；先抽几屏共用的组件，再拼页面。
3. 结构、文案、数字、图标照设计稿的 HTML 搬；class 名可以改成项目的习惯，样式值（间距、字号、颜色、圆角、阴影）一律用设计变量。
4. 每做完一屏：把开发服务器跑起来，调 `compare_design`（screen 填设计文件名，url 填这一屏在开发服务器上的地址），照差异图把不一样的地方改掉，直到差异在 3% 以内，或者剩下的差别说得出理由（比如真实数据、系统字体）。
5. 全部做完：每屏再对一遍；告诉用户做了哪些页面、怎么跑起来（命令和地址）、还有哪里和设计稿不一样。

别做：改设计（配色、文案、布局）、加设计稿里没有的功能、引入新的 UI 组件库（项目已经在用的除外）。
