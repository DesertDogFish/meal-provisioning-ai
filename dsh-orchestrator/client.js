window.__ModuleLoader__.load({id:'@local/dsh-orchestrator',factory(require){var module={exports:{}};var exports=module.exports;
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// client-src/entry.jsx
var entry_exports = {};
__export(entry_exports, {
  AppShell: () => AppShell,
  SidebarView: () => SidebarView,
  default: () => entry_default
});
module.exports = __toCommonJS(entry_exports);
var import_react5 = __toESM(require("react"), 1);

// client-src/shell.jsx
var import_react3 = __toESM(require("react"), 1);
var import_react4 = require("react");

// client-src/board.jsx
var import_react = __toESM(require("react"), 1);
var import_react2 = require("react");

// client-src/transport.js
var PANEL_BASE = "/api/orchestrator";
var NOT_CONNECTED = "NOT_CONNECTED";
var ToolError = class extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ToolError";
    this.code = code;
  }
};
var ROUTES = Object.freeze({
  board: Object.freeze({ method: "GET", path: "/board" }),
  card: Object.freeze({ method: "GET", path: "/card" }),
  move: Object.freeze({ method: "POST", path: "/card/move" }),
  comment: Object.freeze({ method: "POST", path: "/card/comment" }),
  ack: Object.freeze({ method: "POST", path: "/card/ack" }),
  attach: Object.freeze({ method: "POST", path: "/card/attach" }),
  detach: Object.freeze({ method: "POST", path: "/card/detach" }),
  flowEvent: Object.freeze({ method: "POST", path: "/flow/event" }),
  metrics: Object.freeze({ method: "GET", path: "/metrics" }),
  journal: Object.freeze({ method: "GET", path: "/journal" }),
  settings: Object.freeze({ method: "GET", path: "/settings" }),
  soul: Object.freeze({ method: "GET", path: "/soul" })
});
function notConnected(tool) {
  return new ToolError(NOT_CONNECTED, "Инструмент «" + tool + "» не подключён к панели: у него нет роута " + PANEL_BASE);
}
function isNotConnected(error) {
  return error instanceof ToolError && error.code === NOT_CONNECTED;
}
function workspaceOf(location) {
  try {
    return new URLSearchParams(location?.search ?? "").get("workspaceId") ?? "";
  } catch {
    return "";
  }
}
function toQuery(args) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(args ?? {})) {
    if (value === void 0 || value === null || value === "") continue;
    if (Array.isArray(value)) {
      if (value.length) params.set(name, value.join(","));
      continue;
    }
    params.set(name, String(value));
  }
  return params;
}
function createTransport({ fetchImpl, baseUrl = PANEL_BASE, location = globalThis.location } = {}) {
  const doFetch = fetchImpl ?? ((input, init) => globalThis.fetch(input, init));
  function urlOf(route, args) {
    const params = toQuery(args);
    const workspace = workspaceOf(location);
    if (workspace) params.set("workspaceId", workspace);
    const query = params.toString();
    return baseUrl + route.path + (query ? "?" + query : "");
  }
  async function call(tool, args = {}) {
    const route = ROUTES[tool];
    if (route === void 0) throw notConnected(tool);
    const init = { method: route.method, credentials: "same-origin", headers: { accept: "application/json" } };
    if (route.method === "POST") {
      init.headers["content-type"] = "application/json";
      init.body = JSON.stringify(args ?? {});
    }
    let response;
    try {
      response = await doFetch(urlOf(route, route.method === "GET" ? args : {}), init);
    } catch (cause) {
      throw new ToolError("OFFLINE", "Нет связи с панелью оркестратора: " + (cause?.message ?? cause));
    }
    const text = await response.text();
    let value;
    try {
      value = text ? JSON.parse(text) : {};
    } catch {
      throw new ToolError("MALFORMED", "Ответ панели - не JSON (HTTP " + response.status + ")");
    }
    if (value?.ok === false) throw new ToolError(value.code ?? "ERROR", value.message ?? "Панель отказала без описания");
    if (!response.ok) throw new ToolError("HTTP_" + response.status, "Панель ответила HTTP " + response.status);
    return value;
  }
  return Object.freeze({
    call,
    board: () => call("board"),
    card: (id) => call("card", { id }),
    move: (params) => call("move", params),
    comment: (id, content) => call("comment", { id, content }),
    ack: (id, commentId) => call("ack", { id, commentId }),
    attach: (params) => call("attach", params),
    detach: (id, attachmentId) => call("detach", { id, attachmentId }),
    flowEvent: (params) => call("flowEvent", params),
    metrics: (params = {}) => call("metrics", params),
    journal: (params = {}) => call("journal", params),
    settings: () => call("settings"),
    soul: (role) => call("soul", { role })
  });
}

// client-src/board.jsx
var CARD_TYPES = Object.freeze(["feat", "bug", "process", "ci", "docs", "tech"]);
var CARD_STATUSES = Object.freeze(["running", "suspended", "blocked", "waiting", "done", "failed"]);
var COMMENT_MAX_LENGTH = 2e3;
function useResource(load, deps) {
  const loadRef = (0, import_react2.useRef)(load);
  loadRef.current = load;
  const [state, setState] = (0, import_react2.useState)({ status: "loading", data: null, error: null });
  const [revision, setRevision] = (0, import_react2.useState)(0);
  (0, import_react2.useEffect)(() => {
    let alive = true;
    setState((prev) => ({ status: "loading", data: prev.data, error: null }));
    Promise.resolve().then(() => loadRef.current()).then((data) => {
      if (alive) setState({ status: "ready", data, error: null });
    }).catch((error) => {
      if (alive) setState({ status: "error", data: null, error });
    });
    return () => {
      alive = false;
    };
  }, [...deps, revision]);
  const reload = (0, import_react2.useCallback)(() => setRevision((value) => value + 1), []);
  return { ...state, reload };
}
function describeError(error) {
  if (isNotConnected(error)) return { title: "Раздел не подключён", text: error.message };
  if (error instanceof ToolError) return { title: "Ошибка панели · " + error.code, text: error.message };
  return { title: "Ошибка панели", text: String(error?.message ?? error) };
}
function formatTime(ts) {
  if (!ts) return "—";
  const date = new Date(ts);
  if (Number.isNaN(date.getTime())) return String(ts);
  return date.toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}
function formatBytes(size) {
  const value = Number(size);
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1024) return value + " Б";
  if (value < 1024 * 1024) return (value / 1024).toFixed(1) + " КБ";
  return (value / (1024 * 1024)).toFixed(1) + " МБ";
}
function StateView({ kind = "loading", title, text, action = null }) {
  const fallback = { loading: "Загрузка…", error: "Не удалось загрузить", empty: "Пусто" }[kind];
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-state orch-state--" + kind, role: kind === "error" ? "alert" : "status" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-state-mark", "aria-hidden": "true" }, kind === "loading" ? "…" : kind === "error" ? "!" : "∅"), /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-state-title" }, title ?? fallback), text ? /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-state-text" }, text) : null, action);
}
function matches(card, filters, search) {
  if (filters.column && card.columnId !== filters.column) return false;
  if (filters.type && card.type !== filters.type) return false;
  if (filters.status && card.status !== filters.status) return false;
  const query = search.trim().toLowerCase();
  if (!query) return true;
  const haystack = [card.id, card.title, card.agent ?? "", card.model ?? "", ...card.tags ?? []].join(" ").toLowerCase();
  return haystack.includes(query);
}
function groupCards(columns, cards) {
  const groups = columns.map((column) => ({ column, cards: [] }));
  const byId = new Map(groups.map((group) => [group.column.id, group]));
  const orphan = { column: { id: "__orphan", title: "Без колонки", cards: 0, wipLimit: null }, cards: [] };
  for (const card of cards) {
    const group = byId.get(card.columnId);
    if (group) group.cards.push(card);
    else orphan.cards.push(card);
  }
  if (orphan.cards.length) groups.push(orphan);
  return groups;
}
function BoardColumn({ column, cards, onOpen }) {
  const total = Number.isFinite(column.cards) ? column.cards : cards.length;
  const wip = Number.isFinite(column.wipLimit) && column.wipLimit > 0 ? column.wipLimit : null;
  const over = wip !== null && total > wip;
  return /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-column", "aria-label": column.title }, /* @__PURE__ */ import_react.default.createElement("header", { className: "orch-column-head" }, /* @__PURE__ */ import_react.default.createElement("h2", { className: "orch-column-title" }, column.title), /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-count", title: "Карточек в колонке" }, total), wip !== null ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-wip" + (over ? " is-over" : ""), title: over ? "WIP превышен" : "WIP-лимит" }, total, " / ", wip) : null, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-column-id" }, column.id)), /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-column-body" }, cards.length ? cards.map((card) => /* @__PURE__ */ import_react.default.createElement(TaskCard, { key: card.id, card, onOpen })) : /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-column-empty" }, "Нет карточек")));
}
function TaskCard({ card, onOpen }) {
  return /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      className: "orch-card",
      type: "button",
      onClick: () => onOpen(card.id),
      "data-type": card.type ?? "none",
      "data-status": card.status ?? "waiting",
      "aria-label": card.id + ": " + card.title
    },
    /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-card-top" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-card-id" }, card.id), card.priority ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-badge orch-badge--priority" }, card.priority) : null, card.complexity ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-badge" }, "C", card.complexity) : null, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-status-dot", "data-status": card.status ?? "waiting", title: "Статус: " + (card.status ?? "waiting"), "aria-hidden": "true" })),
    /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-card-title" }, card.title),
    /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-card-meta" }, card.type ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-type", "data-type": card.type }, card.type) : null, card.agent ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-agent" }, card.agent) : null, card.tags?.length ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-tags" }, card.tags.slice(0, 3).map((tag) => "#" + tag).join(" ")) : null)
  );
}
function useEscape(handler) {
  const handlerRef = (0, import_react2.useRef)(handler);
  handlerRef.current = handler;
  (0, import_react2.useEffect)(() => {
    const onKey = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      handlerRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
}
async function fileToBase64(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  const chunk = 32768;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}
function BoardView({ transport, search = "", onSearch }) {
  const [filters, setFilters] = (0, import_react2.useState)({ column: "", type: "", status: "" });
  const [openId, setOpenId] = (0, import_react2.useState)(null);
  const board = useResource(() => transport.board(), [transport]);
  const columns = board.data?.columns ?? [];
  const cards = board.data?.cards ?? [];
  const visible = (0, import_react2.useMemo)(() => cards.filter((card) => matches(card, filters, search)), [cards, filters, search]);
  const groups = (0, import_react2.useMemo)(() => groupCards(columns, visible), [columns, visible]);
  const activeFilters = filters.column !== "" || filters.type !== "" || filters.status !== "" || search.trim() !== "";
  const setFilter = (name) => (event) => setFilters((prev) => ({ ...prev, [name]: event.target.value }));
  const clearFilters = () => {
    setFilters({ column: "", type: "", status: "" });
    onSearch?.("");
  };
  if (board.status === "loading" && !board.data) {
    return /* @__PURE__ */ import_react.default.createElement(StateView, { kind: "loading", title: "Загружаем доску…", text: "GET /api/orchestrator/board" });
  }
  if (board.status === "error") {
    const { title, text } = describeError(board.error);
    return /* @__PURE__ */ import_react.default.createElement(StateView, { kind: "error", title, text, action: /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn", type: "button", onClick: board.reload }, "Повторить") });
  }
  if (cards.length === 0) {
    return /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-surface", "aria-label": "Доска оркестратора" }, /* @__PURE__ */ import_react.default.createElement(StateView, { kind: "empty", title: "На доске нет карточек", text: "Карточка появится здесь, как только оркестратор создаст её в store.", action: /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn", type: "button", onClick: board.reload }, "Обновить") }));
  }
  return /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-surface orch-board", "aria-label": "Доска оркестратора", "aria-busy": board.status === "loading" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-toolbar" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-toolbar-group" }, /* @__PURE__ */ import_react.default.createElement("label", { className: "orch-field" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-field-label" }, "Колонка"), /* @__PURE__ */ import_react.default.createElement("select", { className: "orch-select", value: filters.column, onChange: setFilter("column") }, /* @__PURE__ */ import_react.default.createElement("option", { value: "" }, "Все"), columns.map((column) => /* @__PURE__ */ import_react.default.createElement("option", { key: column.id, value: column.id }, column.title)))), /* @__PURE__ */ import_react.default.createElement("label", { className: "orch-field" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-field-label" }, "Тип"), /* @__PURE__ */ import_react.default.createElement("select", { className: "orch-select", value: filters.type, onChange: setFilter("type") }, /* @__PURE__ */ import_react.default.createElement("option", { value: "" }, "Все"), CARD_TYPES.map((type) => /* @__PURE__ */ import_react.default.createElement("option", { key: type, value: type }, type)))), /* @__PURE__ */ import_react.default.createElement("label", { className: "orch-field" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-field-label" }, "Статус"), /* @__PURE__ */ import_react.default.createElement("select", { className: "orch-select", value: filters.status, onChange: setFilter("status") }, /* @__PURE__ */ import_react.default.createElement("option", { value: "" }, "Любой"), CARD_STATUSES.map((status) => /* @__PURE__ */ import_react.default.createElement("option", { key: status, value: status }, status))))), /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-toolbar-group" }, activeFilters ? /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn orch-btn--ghost", type: "button", onClick: clearFilters }, "Сбросить") : null, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-toolbar-count", "aria-live": "polite" }, visible.length, " из ", cards.length), /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn", type: "button", onClick: board.reload, disabled: board.status === "loading" }, board.status === "loading" ? "Обновляется…" : "Обновить"))), activeFilters && search.trim() ? /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-filter-chips", "aria-label": "Активный поиск" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-chip" }, "Поиск: ", search, /* @__PURE__ */ import_react.default.createElement("button", { type: "button", className: "orch-chip-x", onClick: () => onSearch?.(""), "aria-label": "Очистить поиск" }, "×"))) : null, /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-board-viewport" }, groups.map((group) => /* @__PURE__ */ import_react.default.createElement(BoardColumn, { key: group.column.id, column: group.column, cards: group.cards, onOpen: setOpenId }))), openId ? /* @__PURE__ */ import_react.default.createElement(
    CardDrawer,
    {
      key: openId,
      transport,
      cardId: openId,
      columns,
      onOpenCard: setOpenId,
      onClose: () => setOpenId(null),
      onChanged: board.reload
    }
  ) : null);
}
function CardDrawer({ transport, cardId, columns, onOpenCard, onClose, onChanged }) {
  const [revision, setRevision] = (0, import_react2.useState)(0);
  const card = useResource(() => transport.card(cardId), [transport, cardId, revision]);
  const refresh = (0, import_react2.useCallback)(() => setRevision((value) => value + 1), []);
  const headingRef = (0, import_react2.useRef)(null);
  useEscape(onClose);
  (0, import_react2.useEffect)(() => {
    headingRef.current?.focus?.();
  }, [cardId]);
  return /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-drawer-layer", role: "presentation", onMouseDown: onClose }, /* @__PURE__ */ import_react.default.createElement(
    "aside",
    {
      className: "orch-drawer",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": "Карточка " + cardId,
      "aria-busy": card.status === "loading",
      onMouseDown: (event) => event.stopPropagation()
    },
    /* @__PURE__ */ import_react.default.createElement("header", { className: "orch-drawer-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-card-id" }, cardId), /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-icon-btn", type: "button", onClick: onClose, "aria-label": "Закрыть карточку" }, "×")),
    /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-drawer-body" }, card.status === "loading" && !card.data ? /* @__PURE__ */ import_react.default.createElement(StateView, { kind: "loading", title: "Загружаем карточку…" }) : null, card.status === "error" ? /* @__PURE__ */ import_react.default.createElement(
      StateView,
      {
        kind: "error",
        ...describeError(card.error),
        action: /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn", type: "button", onClick: card.reload }, "Повторить")
      }
    ) : null, card.data ? /* @__PURE__ */ import_react.default.createElement(
      CardDetails,
      {
        transport,
        card: card.data,
        columns,
        headingRef,
        onChanged,
        onRefresh: refresh,
        onOpenCard
      }
    ) : null)
  ));
}
function CardDetails({ transport, card, columns, headingRef, onChanged, onRefresh, onOpenCard }) {
  const [target, setTarget] = (0, import_react2.useState)("");
  const [doneConfirmed, setDoneConfirmed] = (0, import_react2.useState)(false);
  const [commentText, setCommentText] = (0, import_react2.useState)("");
  const [busy, setBusy] = (0, import_react2.useState)("");
  const [actionError, setActionError] = (0, import_react2.useState)(null);
  const run = async (key, action) => {
    setBusy(key);
    setActionError(null);
    try {
      await action();
      onRefresh();
      onChanged?.();
    } catch (error) {
      setActionError(error);
    } finally {
      setBusy("");
    }
  };
  const targetColumn = columns.find((column) => column.id === target);
  const targetDone = targetColumn !== void 0 && targetColumn.title.trim().toLowerCase() === "done";
  const moveDisabled = !target || Boolean(busy) || targetDone && !doneConfirmed;
  const flow = card.flow ?? null;
  const actionProblem = actionError ? describeError(actionError) : null;
  return /* @__PURE__ */ import_react.default.createElement(import_react.default.Fragment, null, /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-drawer-title-row" }, /* @__PURE__ */ import_react.default.createElement("h2", { className: "orch-drawer-title", ref: headingRef, tabIndex: -1 }, card.title), /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-status", "data-status": card.status }, card.status)), actionProblem ? /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-alert", role: "alert" }, actionProblem.title, ": ", actionProblem.text) : null, /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "Действия" }, /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-move" }, /* @__PURE__ */ import_react.default.createElement("label", { className: "orch-field" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-field-label" }, "Колонка"), /* @__PURE__ */ import_react.default.createElement("select", { className: "orch-select", value: target, onChange: (event) => {
    setTarget(event.target.value);
    setDoneConfirmed(false);
  } }, /* @__PURE__ */ import_react.default.createElement("option", { value: "" }, "Куда перенести…"), columns.filter((column) => column.id !== card.columnId).map((column) => /* @__PURE__ */ import_react.default.createElement("option", { key: column.id, value: column.id }, column.title)))), /* @__PURE__ */ import_react.default.createElement(
    "button",
    {
      className: "orch-btn orch-btn--primary",
      type: "button",
      disabled: moveDisabled,
      onClick: () => run("move", async () => {
        await transport.move({ id: card.id, columnId: target, ...targetDone ? { confirm: true } : {} });
        setTarget("");
        setDoneConfirmed(false);
      })
    },
    busy === "move" ? "Переношу…" : "Перенести"
  )), targetDone ? /* @__PURE__ */ import_react.default.createElement("label", { className: "orch-check" }, /* @__PURE__ */ import_react.default.createElement("input", { type: "checkbox", checked: doneConfirmed, onChange: (event) => setDoneConfirmed(event.target.checked) }), "Подтвердить перенос в Done") : null), /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "Поля карточки" }, /* @__PURE__ */ import_react.default.createElement("h3", { className: "orch-section-title" }, "Поля"), /* @__PURE__ */ import_react.default.createElement("dl", { className: "orch-meta" }, /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Колонка"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.column ?? card.columnId)), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Статус"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.status, card.statusReason ? " · " + card.statusReason : "")), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Тип"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.type ?? "—")), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Приоритет"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.priority ?? "—")), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Сложность"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.complexity ? "C" + card.complexity : "—")), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Агент"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.agent ?? "—", card.model ? " · " + card.model : "")), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Релиз"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.release ?? "—")), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Эпик"), /* @__PURE__ */ import_react.default.createElement("dd", null, card.parent ?? "—")), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Создана"), /* @__PURE__ */ import_react.default.createElement("dd", null, formatTime(card.createdAt))), /* @__PURE__ */ import_react.default.createElement("div", null, /* @__PURE__ */ import_react.default.createElement("dt", null, "Обновлена"), /* @__PURE__ */ import_react.default.createElement("dd", null, formatTime(card.updatedAt)))), card.tags?.length ? /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-tags orch-tags--drawer" }, card.tags.map((tag) => "#" + tag).join(" ")) : null), card.note ? /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "Описание" }, /* @__PURE__ */ import_react.default.createElement("h3", { className: "orch-section-title" }, "Описание"), /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-note" }, card.note)) : null, flow ? /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "Этап флоу" }, /* @__PURE__ */ import_react.default.createElement("h3", { className: "orch-section-title" }, "Этап флоу"), /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-flow-line" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-badge orch-badge--flow" }, flow.stage), flow.owner ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-muted" }, "решение за владельцем") : /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-muted" }, "переходы этапа")), /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-actions" }, (flow.transitions ?? []).map((event) => flow.owner ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-flow-group", key: event }, /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn orch-btn--small", type: "button", disabled: Boolean(busy), onClick: () => run("flow:" + event + ":yes", () => transport.flowEvent({ card: card.id, event, decision: true })) }, event, " · принять"), /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn orch-btn--small orch-btn--danger", type: "button", disabled: Boolean(busy), onClick: () => run("flow:" + event + ":no", () => transport.flowEvent({ card: card.id, event, decision: false })) }, event, " · вернуть")) : /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn orch-btn--small", key: event, type: "button", disabled: Boolean(busy), onClick: () => run("flow:" + event, () => transport.flowEvent({ card: card.id, event })) }, event)))) : null, card.children?.length ? /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "Дочерние карточки" }, /* @__PURE__ */ import_react.default.createElement("h3", { className: "orch-section-title" }, "Дочерние карточки ", /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-count" }, card.children.length)), /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-chip-row" }, card.children.map((child) => /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-chip orch-chip--button", type: "button", key: child.id, onClick: () => onOpenCard(child.id) }, child.id, " · ", child.title)))) : null, /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "Комментарии" }, /* @__PURE__ */ import_react.default.createElement("h3", { className: "orch-section-title" }, "Комментарии ", /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-count" }, card.comments?.length ?? 0)), card.comments?.length ? /* @__PURE__ */ import_react.default.createElement("ul", { className: "orch-comments" }, card.comments.map((comment) => {
    const acks = comment.acks ?? [];
    const acked = acks.some((ack) => ack.agent === "user");
    return /* @__PURE__ */ import_react.default.createElement("li", { className: "orch-comment", key: comment.id }, /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-comment-head" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-comment-author" }, comment.author), /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-muted" }, formatTime(comment.createdAt)), comment.requiresAck ? acked ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-badge orch-badge--ok" }, "прочитано") : /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn orch-btn--small", type: "button", disabled: Boolean(busy), onClick: () => run("ack:" + comment.id, () => transport.ack(card.id, comment.id)) }, "Подтвердить") : null), /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-comment-text" }, comment.text), acks.length ? /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-muted" }, "Прочитали: ", acks.map((ack) => ack.agent).join(", ")) : null);
  })) : /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-muted" }, "Комментариев нет"), /* @__PURE__ */ import_react.default.createElement(
    "form",
    {
      className: "orch-composer",
      onSubmit: (event) => {
        event.preventDefault();
        const text = commentText.trim();
        if (!text) return;
        run("comment", async () => {
          await transport.comment(card.id, text);
          setCommentText("");
        });
      }
    },
    /* @__PURE__ */ import_react.default.createElement(
      "textarea",
      {
        className: "orch-textarea",
        value: commentText,
        onChange: (event) => setCommentText(event.target.value),
        maxLength: COMMENT_MAX_LENGTH,
        rows: 3,
        placeholder: "Комментарий…",
        "aria-label": "Новый комментарий"
      }
    ),
    /* @__PURE__ */ import_react.default.createElement("div", { className: "orch-composer-foot" }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-muted" }, commentText.length, " / ", COMMENT_MAX_LENGTH), /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-btn orch-btn--primary", type: "submit", disabled: Boolean(busy) || !commentText.trim() }, "Отправить"))
  )), /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "Вложения" }, /* @__PURE__ */ import_react.default.createElement("h3", { className: "orch-section-title" }, "Вложения ", /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-count" }, card.attachments?.length ?? 0)), card.attachments?.length ? /* @__PURE__ */ import_react.default.createElement("ul", { className: "orch-attachments" }, card.attachments.map((attachment) => /* @__PURE__ */ import_react.default.createElement("li", { className: "orch-attachment", key: attachment.id }, /* @__PURE__ */ import_react.default.createElement("a", { className: "orch-attachment-name", href: attachment.url, target: "_blank", rel: "noreferrer" }, attachment.name), /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-muted" }, formatBytes(attachment.size)), /* @__PURE__ */ import_react.default.createElement("button", { className: "orch-icon-btn", type: "button", disabled: Boolean(busy), onClick: () => run("detach:" + attachment.id, () => transport.detach(card.id, attachment.id)), "aria-label": "Удалить вложение " + attachment.name }, "×")))) : /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-muted" }, "Вложений нет"), /* @__PURE__ */ import_react.default.createElement("label", { className: "orch-btn orch-btn--small orch-attach-label" }, "Прикрепить файл", /* @__PURE__ */ import_react.default.createElement(
    "input",
    {
      className: "orch-visually-hidden",
      type: "file",
      onChange: (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;
        run("attach", async () => {
          const dataBase64 = await fileToBase64(file);
          await transport.attach({ id: card.id, name: file.name, dataBase64 });
        });
      }
    }
  ))), /* @__PURE__ */ import_react.default.createElement("section", { className: "orch-section", "aria-label": "События карточки" }, /* @__PURE__ */ import_react.default.createElement("h3", { className: "orch-section-title" }, "События ", /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-count" }, card.events?.length ?? 0)), card.events?.length ? /* @__PURE__ */ import_react.default.createElement("ol", { className: "orch-events" }, card.events.map((event) => /* @__PURE__ */ import_react.default.createElement("li", { className: "orch-event", key: event.id }, /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-mono" }, formatTime(event.ts)), /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-badge" }, event.kind), /* @__PURE__ */ import_react.default.createElement("span", null, event.agent ?? event.actor ?? "система"), event.reason ? /* @__PURE__ */ import_react.default.createElement("span", { className: "orch-muted" }, "· ", event.reason) : null))) : /* @__PURE__ */ import_react.default.createElement("p", { className: "orch-muted" }, "Событий нет")));
}

// client-src/shell.jsx
var PANEL_ID = "@local/dsh-orchestrator";
var PROJECT_NAME = "meal-provisioning";
var THEME_KEY = "dsh-orchestrator:theme";
var TABS = Object.freeze([
  { id: "board", path: "/board", label: "Доска" }
]);
var PANEL_CSS = `
@scope (.orch-panel-root) {
  :scope {
    --orch-bg: #F7F8FA;
    --orch-surface: #FFFFFF;
    --orch-surface-2: #F1F3F6;
    --orch-surface-3: #E8EBEF;
    --orch-text: #1B1F24;
    --orch-muted: #6B7280;
    --orch-dim: #5E6672;
    --orch-border: #E5E7EB;
    --orch-border-strong: #D2D7DE;
    --orch-accent: #2F6FED;
    --orch-accent-soft: #E8F0FF;
    --orch-accent-ink: #1D4FBF;
    --orch-success: #16A34A;
    --orch-warning: #D97706;
    --orch-danger: #DC2626;
    --orch-overlay: rgba(16, 24, 40, .35);
    --orch-shadow: 0 1px 2px rgba(16, 24, 40, .05), 0 4px 12px rgba(16, 24, 40, .08);
    --orch-radius: var(--dsw-radius-lg, 14px);
    --orch-radius-md: var(--dsw-radius-md, 10px);
    --orch-radius-sm: var(--dsw-radius-xs, 6px);
    --orch-focus: var(--dsw-focus-ring-color, rgba(47, 111, 237, .55));
    --orch-font: system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    --orch-mono: var(--dsw-font-mono, ui-monospace, "Cascadia Code", Consolas, monospace);
    --orch-type-feat: #15803D;
    --orch-type-bug: #B91C1C;
    --orch-type-process: #1D4ED8;
    --orch-type-ci: #C2410C;
    --orch-type-docs: #4B5563;
    --orch-type-tech: #6D28D9;

    position: relative;
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
    overflow: hidden;
    background: var(--orch-bg);
    color: var(--orch-text);
    font: 14px/20px var(--orch-font);
    color-scheme: light;
  }

  :scope[data-theme="dark"] {
    --orch-bg: #0B0D10;
    --orch-surface: #14171C;
    --orch-surface-2: #1B1F26;
    --orch-surface-3: #232830;
    --orch-text: #E6E8EB;
    --orch-muted: #9AA3AE;
    --orch-dim: #AAB2BD;
    --orch-border: #232830;
    --orch-border-strong: #343C47;
    --orch-accent: #4C8DFF;
    --orch-accent-soft: #16233B;
    --orch-accent-ink: #8FB6FF;
    --orch-success: #4ADE80;
    --orch-warning: #FBBF24;
    --orch-danger: #F87171;
    --orch-overlay: rgba(0, 0, 0, .45);
    --orch-shadow: 0 1px 2px rgba(0, 0, 0, .28), 0 4px 12px rgba(0, 0, 0, .35);
    --orch-type-feat: #4ADE80;
    --orch-type-bug: #F87171;
    --orch-type-process: #93C5FD;
    --orch-type-ci: #FDBA74;
    --orch-type-docs: #D1D5DB;
    --orch-type-tech: #C4B5FD;
    color-scheme: dark;
  }

  *, *::before, *::after { box-sizing: border-box; }
  :focus-visible { outline: 2px solid var(--orch-focus); outline-offset: 1px; }
  button, input, select, textarea { font: inherit; color: inherit; }

  /* ---------- шапка ---------- */
  .orch-header { flex: none; display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 16px; background: var(--orch-surface); border-bottom: 1px solid var(--orch-border); }
  .orch-brand { display: inline-flex; align-items: center; gap: 8px; color: var(--orch-text); text-decoration: none; font-weight: 600; white-space: nowrap; }
  .orch-brand-mark { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 8px; background: var(--orch-accent-soft); color: var(--orch-accent); }
  .orch-search { display: flex; align-items: center; gap: 6px; width: 230px; min-width: 140px; height: 32px; padding: 0 8px; border: 1px solid var(--orch-border); border-radius: 8px; background: var(--orch-bg); color: var(--orch-muted); }
  .orch-search input { flex: 1; min-width: 0; border: 0; background: transparent; color: var(--orch-text); font-size: 13px; outline: none; }
  .orch-search-clear { border: 0; background: transparent; color: var(--orch-muted); cursor: pointer; font-size: 15px; line-height: 1; padding: 0 2px; }
  .orch-tabs { display: flex; align-items: center; gap: 2px; margin: 0 auto; }
  .orch-tab { display: inline-flex; align-items: center; height: 32px; padding: 0 10px; border-radius: 8px; color: var(--orch-muted); text-decoration: none; font-size: 13px; font-weight: 500; white-space: nowrap; }
  .orch-tab:hover { background: var(--orch-surface-2); color: var(--orch-text); }
  .orch-tab[aria-current="page"] { background: var(--orch-accent-soft); color: var(--orch-accent-ink); }
  .orch-header-right { display: flex; align-items: center; gap: 4px; }
  .orch-project { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 8px; border-radius: 8px; color: var(--orch-muted); font-size: 12px; white-space: nowrap; }
  .orch-icon-btn { display: inline-grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 8px; background: transparent; color: var(--orch-muted); cursor: pointer; font-size: 16px; }
  .orch-icon-btn:hover { background: var(--orch-surface-2); color: var(--orch-text); }
  .orch-avatar { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--orch-accent); color: #fff; font-size: 11px; font-weight: 600; cursor: pointer; list-style: none; }
  .orch-pop { position: relative; }
  .orch-pop > summary { list-style: none; }
  .orch-pop > summary::-webkit-details-marker { display: none; }
  .orch-pop-menu { position: absolute; right: 0; top: calc(100% + 6px); z-index: 30; width: 260px; padding: 12px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-surface); box-shadow: var(--orch-shadow); display: grid; gap: 6px; }
  .orch-pop-title { margin: 0; font-weight: 600; font-size: 13px; }
  .orch-menu-item { text-align: left; border: 0; background: transparent; padding: 6px 8px; border-radius: 6px; color: var(--orch-text); font-size: 13px; cursor: pointer; }
  .orch-menu-item:hover { background: var(--orch-surface-2); }

  /* ---------- контент ---------- */
  .orch-content { flex: 1; min-height: 0; display: flex; padding: 16px; overflow: hidden; }
  .orch-content > * { flex: 1; min-width: 0; min-height: 0; }
  .orch-surface { display: flex; flex-direction: column; min-height: 0; overflow: hidden; background: var(--orch-surface); border: 1px solid var(--orch-border); border-radius: var(--orch-radius); }
  .orch-scroll { overflow: auto; padding: 16px; display: grid; gap: 12px; align-content: start; }
  .orch-surface-head { display: flex; align-items: center; gap: 10px; padding: 12px 16px; border-bottom: 1px solid var(--orch-border); }
  .orch-h1 { margin: 0; font-size: 16px; line-height: 22px; }
  .orch-muted { color: var(--orch-muted); }
  .orch-mono { font-family: var(--orch-mono); font-size: 12px; }
  .orch-visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0; }

  /* ---------- состояния ---------- */
  .orch-state { display: grid; justify-items: center; gap: 6px; padding: 32px 16px; text-align: center; margin: auto; }
  .orch-state-mark { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: var(--orch-surface-2); color: var(--orch-muted); font-weight: 700; }
  .orch-state--error .orch-state-mark { background: color-mix(in srgb, var(--orch-danger) 14%, transparent); color: var(--orch-danger); }
  .orch-state-title { margin: 0; font-weight: 600; }
  .orch-state-text { margin: 0; color: var(--orch-muted); max-width: 560px; overflow-wrap: anywhere; font-size: 13px; }

  /* ---------- кнопки, поля ---------- */
  .orch-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 12px; border: 1px solid var(--orch-border); border-radius: 8px; background: var(--orch-surface); color: var(--orch-text); font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; cursor: pointer; text-decoration: none; }
  .orch-btn:hover:not(:disabled) { border-color: var(--orch-border-strong); background: var(--orch-surface-2); }
  .orch-btn:disabled { opacity: .55; cursor: not-allowed; }
  .orch-btn--primary { background: var(--orch-accent); border-color: var(--orch-accent); color: #fff; }
  .orch-btn--primary:hover:not(:disabled) { background: color-mix(in srgb, var(--orch-accent) 86%, #000); border-color: transparent; }
  .orch-btn--ghost { background: transparent; }
  .orch-btn--danger { color: var(--orch-danger); }
  .orch-btn--small { height: 26px; padding: 0 8px; font-size: 12px; }
  .orch-field { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--orch-muted); }
  .orch-field-label { white-space: nowrap; }
  .orch-select { height: 30px; padding: 0 8px; border: 1px solid var(--orch-border); border-radius: 8px; background: var(--orch-surface); color: var(--orch-text); font-size: 13px; }

  /* ---------- доска ---------- */
  .orch-toolbar { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-bottom: 1px solid var(--orch-border); }
  .orch-toolbar-group { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
  .orch-toolbar-count { font-size: 12px; color: var(--orch-muted); font-variant-numeric: tabular-nums; }
  .orch-filter-chips { display: flex; flex-wrap: wrap; gap: 6px; padding: 8px 12px 0; }
  .orch-chip { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border-radius: 999px; background: var(--orch-accent-soft); color: var(--orch-accent-ink); font-size: 12px; }
  .orch-chip--button { border: 0; cursor: pointer; font-family: var(--orch-font); }
  .orch-chip-x { border: 0; background: transparent; color: inherit; cursor: pointer; font-size: 13px; line-height: 1; padding: 0; }
  .orch-chip-row { display: flex; flex-wrap: wrap; gap: 6px; }
  .orch-board-viewport { flex: 1; min-height: 0; overflow: auto; display: flex; align-items: flex-start; gap: 12px; padding: 12px; }
  .orch-column { flex: 0 0 280px; display: flex; flex-direction: column; max-height: 100%; min-height: 120px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-bg); }
  .orch-column-head { display: flex; align-items: center; gap: 6px; padding: 8px 10px; border-bottom: 1px solid var(--orch-border); }
  .orch-column-title { margin: 0; font-size: 12px; font-weight: 600; letter-spacing: .02em; text-transform: uppercase; color: var(--orch-muted); }
  .orch-count { display: inline-grid; place-items: center; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 999px; background: var(--orch-surface-2); color: var(--orch-muted); font-size: 11px; font-weight: 600; }
  .orch-wip { margin-left: auto; font-size: 11px; color: var(--orch-muted); font-variant-numeric: tabular-nums; }
  .orch-wip.is-over { color: var(--orch-danger); font-weight: 600; }
  .orch-column-id { font-family: var(--orch-mono); font-size: 11px; color: var(--orch-dim); opacity: .7; }
  .orch-column-body { display: flex; flex-direction: column; gap: 8px; padding: 8px; overflow: auto; min-height: 60px; }
  .orch-column-empty { margin: 0; padding: 12px 4px; color: var(--orch-dim); font-size: 12px; text-align: center; }

  /* ---------- карточка ---------- */
  .orch-card { position: relative; display: grid; gap: 6px; width: 100%; padding: 9px 10px 9px 13px; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-surface); color: var(--orch-text); text-align: left; cursor: pointer; overflow: hidden; }
  .orch-card::before { content: ""; position: absolute; left: 0; top: 0; bottom: 0; width: 3px; background: var(--orch-type-color, var(--orch-border-strong)); }
  .orch-card:hover { border-color: var(--orch-border-strong); box-shadow: var(--orch-shadow); }
  .orch-card-top { display: flex; align-items: center; gap: 6px; }
  .orch-card-id { font-family: var(--orch-mono); font-size: 11px; color: var(--orch-muted); }
  .orch-card-title { font-size: 13px; line-height: 17px; font-weight: 500; overflow-wrap: anywhere; }
  .orch-card-meta { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--orch-muted); }
  .orch-badge { display: inline-flex; align-items: center; height: 18px; padding: 0 5px; border-radius: 5px; background: var(--orch-surface-2); color: var(--orch-muted); font-size: 10.5px; font-weight: 600; white-space: nowrap; }
  .orch-badge--priority { background: var(--orch-accent-soft); color: var(--orch-accent-ink); }
  .orch-badge--ok { background: color-mix(in srgb, var(--orch-success) 14%, transparent); color: var(--orch-success); }
  .orch-badge--flow { background: var(--orch-accent-soft); color: var(--orch-accent-ink); }
  .orch-status-dot { width: 8px; height: 8px; border-radius: 50%; margin-left: auto; flex: none; background: var(--orch-muted); }
  .orch-status-dot[data-status="running"], .orch-status-dot[data-status="done"] { background: var(--orch-success); }
  .orch-status-dot[data-status="blocked"] { background: var(--orch-warning); }
  .orch-status-dot[data-status="failed"] { background: var(--orch-danger); }
  .orch-type { padding: 0 5px; border-radius: 5px; background: color-mix(in srgb, var(--orch-type-color, var(--orch-muted)) 14%, transparent); color: var(--orch-type-color, var(--orch-muted)); font-weight: 600; }
  .orch-agent { font-family: var(--orch-mono); }
  .orch-tags { color: var(--orch-dim); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .orch-tags--drawer { margin: 0; white-space: normal; }
  [data-type="feat"] { --orch-type-color: var(--orch-type-feat); }
  [data-type="bug"] { --orch-type-color: var(--orch-type-bug); }
  [data-type="process"] { --orch-type-color: var(--orch-type-process); }
  [data-type="ci"] { --orch-type-color: var(--orch-type-ci); }
  [data-type="docs"] { --orch-type-color: var(--orch-type-docs); }
  [data-type="tech"] { --orch-type-color: var(--orch-type-tech); }

  /* ---------- drawer ---------- */
  .orch-drawer-layer { position: absolute; inset: 0; z-index: 40; display: flex; justify-content: flex-end; background: var(--orch-overlay); }
  .orch-drawer { display: flex; flex-direction: column; width: min(560px, 94%); height: 100%; background: var(--orch-surface); border-left: 1px solid var(--orch-border); box-shadow: -12px 0 40px rgba(16, 24, 40, .18); animation: orch-slide-in 220ms cubic-bezier(.22, .61, .36, 1); }
  :scope[data-theme="dark"] .orch-drawer { box-shadow: -16px 0 48px rgba(0, 0, 0, .5); }
  @keyframes orch-slide-in { from { transform: translateX(24px); opacity: .6; } to { transform: none; opacity: 1; } }
  .orch-drawer-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border-bottom: 1px solid var(--orch-border); }
  .orch-drawer-body { flex: 1; min-height: 0; overflow: auto; padding: 14px; display: grid; gap: 16px; align-content: start; }
  .orch-drawer-title-row { display: flex; align-items: flex-start; gap: 8px; }
  .orch-drawer-title { flex: 1; margin: 0; font-size: 17px; line-height: 24px; overflow-wrap: anywhere; }
  .orch-drawer-title:focus { outline: none; }
  .orch-status { display: inline-flex; align-items: center; gap: 5px; height: 22px; padding: 0 8px; border-radius: 999px; background: var(--orch-surface-2); color: var(--orch-muted); font-size: 11px; font-weight: 600; white-space: nowrap; }
  .orch-status::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: currentColor; }
  .orch-status[data-status="running"], .orch-status[data-status="done"] { color: var(--orch-success); }
  .orch-status[data-status="blocked"] { color: var(--orch-warning); }
  .orch-status[data-status="failed"] { color: var(--orch-danger); }

  /* ---------- секции карточки ---------- */
  .orch-section { display: grid; gap: 8px; }
  .orch-section-title { margin: 0; display: flex; align-items: center; gap: 6px; font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--orch-muted); }
  .orch-meta { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 8px 12px; margin: 0; }
  .orch-meta div { display: grid; gap: 1px; min-width: 0; }
  .orch-meta dt { font-size: 11px; color: var(--orch-dim); }
  .orch-meta dd { margin: 0; font-size: 13px; overflow-wrap: anywhere; }
  .orch-note { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  .orch-move { display: flex; align-items: flex-end; flex-wrap: wrap; gap: 8px; }
  .orch-check { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--orch-muted); }
  .orch-alert { margin: 0; padding: 8px 10px; border-radius: 8px; background: color-mix(in srgb, var(--orch-danger) 12%, transparent); color: var(--orch-danger); font-size: 12px; }
  .orch-actions { display: flex; flex-wrap: wrap; gap: 6px; }
  .orch-flow-line { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 12px; }
  .orch-flow-group { display: inline-flex; gap: 4px; }
  .orch-comments { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
  .orch-comment { display: grid; gap: 4px; padding: 8px 10px; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-bg); }
  .orch-comment-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 11px; }
  .orch-comment-author { font-weight: 600; }
  .orch-comment-text { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; }
  .orch-composer { display: grid; gap: 6px; margin-top: 8px; }
  .orch-textarea { width: 100%; min-height: 64px; padding: 8px 10px; resize: vertical; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-surface); color: var(--orch-text); font: 13px/18px var(--orch-font); }
  .orch-composer-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .orch-attachments { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
  .orch-attachment { display: flex; align-items: center; gap: 8px; padding: 4px 6px 4px 10px; border: 1px solid var(--orch-border); border-radius: 8px; font-size: 12px; }
  .orch-attachment-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--orch-accent); }
  .orch-attach-label { justify-self: start; }
  .orch-events { list-style: none; margin: 0; padding: 0; display: grid; gap: 3px; max-height: 220px; overflow: auto; font-size: 12px; }
  .orch-event { display: flex; align-items: baseline; flex-wrap: wrap; gap: 6px; padding: 2px 0; border-bottom: 1px dashed var(--orch-border); }

  /* ---------- метрики ---------- */
  .orch-kpi-row { display: flex; flex-wrap: wrap; gap: 12px; padding: 16px; }
  .orch-metric { display: grid; gap: 2px; min-width: 140px; padding: 10px 14px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-bg); }
  .orch-metric-value { font-size: 22px; line-height: 26px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .orch-metric-label { font-size: 11px; color: var(--orch-muted); text-transform: uppercase; letter-spacing: .04em; }
  .orch-metric-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; padding: 0 16px 16px; }
  .orch-metric-block { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--orch-border); border-radius: 12px; background: var(--orch-bg); }
  .orch-bars { display: grid; gap: 5px; margin: 0; }
  .orch-bar-row { display: grid; grid-template-columns: minmax(80px, 140px) 1fr 32px; gap: 8px; align-items: center; }
  .orch-bar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--orch-mono); font-size: 11px; color: var(--orch-muted); }
  .orch-bar-track { height: 6px; border-radius: 999px; background: var(--orch-surface-2); overflow: hidden; }
  .orch-bar-fill { display: block; height: 100%; width: var(--orch-bar, 0%); border-radius: inherit; background: var(--orch-accent); }
  .orch-bar-value { text-align: right; font-size: 11px; font-variant-numeric: tabular-nums; }

  /* ---------- журнал ---------- */
  .orch-filter-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; padding: 12px 16px; border-bottom: 1px solid var(--orch-border); }
  .orch-journal { display: grid; }
  .orch-journal-row { display: grid; grid-template-columns: 110px 130px 80px 1fr; gap: 8px; align-items: baseline; padding: 6px 16px; border-bottom: 1px solid var(--orch-border); font-size: 12px; }
  .orch-journal-row:nth-child(even) { background: var(--orch-bg); }
  .orch-journal-head { color: var(--orch-muted); font-weight: 600; }

  /* ---------- настройки и Соул ---------- */
  .orch-split { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 16px; min-height: 0; }
  .orch-settings-list { display: grid; gap: 2px; margin: 0; }
  .orch-setting { display: grid; grid-template-columns: minmax(160px, 1fr) minmax(0, 1fr); gap: 8px; padding: 4px 0; border-bottom: 1px dashed var(--orch-border); }
  .orch-setting dt { color: var(--orch-muted); overflow-wrap: anywhere; }
  .orch-setting dd { margin: 0; overflow-wrap: anywhere; }
  .orch-soul { margin: 0; padding: 10px; max-height: 240px; overflow: auto; border: 1px solid var(--orch-border); border-radius: 10px; background: var(--orch-bg); font: 12px/17px var(--orch-mono); white-space: pre-wrap; overflow-wrap: anywhere; }
  .orch-list { margin: 0; padding-left: 18px; display: grid; gap: 4px; font-size: 13px; }

  /* ---------- адаптив ---------- */
  @media (max-width: 1100px) { .orch-project-name { display: none; } }
  @media (max-width: 900px) {
    .orch-search { width: 160px; }
    .orch-brand-name { display: none; }
    .orch-split { grid-template-columns: 1fr; }
    .orch-journal-row { grid-template-columns: 90px 1fr; }
    .orch-journal-row > :nth-child(3) { display: none; }
  }
}
`;
function installPanelStyles(doc = globalThis.document) {
  if (!doc?.head) return () => {
  };
  const existing = doc.querySelector('style[data-dsh-plugin="' + PANEL_ID + '"]');
  if (existing) return () => {
  };
  const style = doc.createElement("style");
  style.setAttribute("data-dsh-plugin", PANEL_ID);
  style.textContent = PANEL_CSS;
  doc.head.appendChild(style);
  return () => style.remove();
}
function currentPath(location = globalThis.location) {
  const path = String(location?.hash ?? "").replace(/^#/, "");
  return path.startsWith("/") ? path : "/board";
}
function useRoute() {
  const [path, setPath] = (0, import_react4.useState)(() => currentPath());
  (0, import_react4.useEffect)(() => {
    const onChange = () => setPath(currentPath());
    globalThis.addEventListener?.("hashchange", onChange);
    return () => globalThis.removeEventListener?.("hashchange", onChange);
  }, []);
  const navigate = (0, import_react4.useCallback)((next) => {
    if (globalThis.location) globalThis.location.hash = next;
    setPath(next);
  }, []);
  return [path, navigate];
}
function initialTheme() {
  try {
    const stored = globalThis.localStorage?.getItem(THEME_KEY);
    if (stored === "light" || stored === "dark") return stored;
  } catch {
  }
  const host = globalThis.document?.documentElement?.dataset?.theme;
  if (host === "dark" || host === "light") return host;
  try {
    if (globalThis.matchMedia?.("(prefers-color-scheme: dark)").matches) return "dark";
  } catch {
  }
  return "light";
}
function closeDetails(event) {
  const details = event.currentTarget.closest("details");
  if (details) details.open = false;
}
function BrandMark() {
  return /* @__PURE__ */ import_react3.default.createElement("svg", { width: "18", height: "18", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("circle", { cx: "12", cy: "12", r: "2.4" }), /* @__PURE__ */ import_react3.default.createElement("circle", { cx: "5", cy: "6", r: "1.8" }), /* @__PURE__ */ import_react3.default.createElement("circle", { cx: "19", cy: "6", r: "1.8" }), /* @__PURE__ */ import_react3.default.createElement("circle", { cx: "5", cy: "18", r: "1.8" }), /* @__PURE__ */ import_react3.default.createElement("circle", { cx: "19", cy: "18", r: "1.8" }), /* @__PURE__ */ import_react3.default.createElement("path", { d: "M6.6 7.3l3.3 2.9M17.4 7.3l-3.3 2.9M6.6 16.7l3.3-2.9M17.4 16.7l-3.3-2.9" }));
}
function SearchIcon() {
  return /* @__PURE__ */ import_react3.default.createElement("svg", { width: "15", height: "15", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("circle", { cx: "7", cy: "7", r: "4.5" }), /* @__PURE__ */ import_react3.default.createElement("path", { d: "M10.5 10.5L14 14" }));
}
function FolderIcon() {
  return /* @__PURE__ */ import_react3.default.createElement("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("path", { d: "M1.5 4.5A1.5 1.5 0 0 1 3 3h3l1.5 2H13a1.5 1.5 0 0 1 1.5 1.5v5A1.5 1.5 0 0 1 13 13H3a1.5 1.5 0 0 1-1.5-1.5z" }));
}
function SunIcon() {
  return /* @__PURE__ */ import_react3.default.createElement("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("circle", { cx: "8", cy: "8", r: "3" }), /* @__PURE__ */ import_react3.default.createElement("path", { d: "M8 1.5v1.6M8 12.9v1.6M1.5 8h1.6M12.9 8h1.6M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1" }));
}
function MoonIcon() {
  return /* @__PURE__ */ import_react3.default.createElement("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("path", { d: "M13 9.6A5.6 5.6 0 0 1 6.4 3a5.6 5.6 0 1 0 6.6 6.6z" }));
}
function BellIcon() {
  return /* @__PURE__ */ import_react3.default.createElement("svg", { width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement("path", { d: "M4 6.5a4 4 0 0 1 8 0c0 2.2.6 3.4 1.2 4.1.3.4 0 .9-.5.9H3.3c-.5 0-.8-.5-.5-.9.6-.7 1.2-1.9 1.2-4.1z" }), /* @__PURE__ */ import_react3.default.createElement("path", { d: "M6.4 13.2a1.7 1.7 0 0 0 3.2 0" }));
}
function SidebarView({ size = 16 }) {
  return /* @__PURE__ */ import_react3.default.createElement("svg", { width: size, height: size, viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true", focusable: "false" }, /* @__PURE__ */ import_react3.default.createElement("rect", { x: "2", y: "2.5", width: "12", height: "11", rx: "1.5" }), /* @__PURE__ */ import_react3.default.createElement("path", { d: "M2 6h12M6 6v7.5M10 6v7.5" }));
}
function AppShell({ transport: provided, initialSearch = "" }) {
  const transport = (0, import_react4.useMemo)(() => provided ?? createTransport(), [provided]);
  const [path, navigate] = useRoute();
  const [theme, setTheme] = (0, import_react4.useState)(initialTheme);
  const [search, setSearch] = (0, import_react4.useState)(initialSearch);
  const active = TABS.find((tab) => path === tab.path || path.startsWith(tab.path + "/")) ?? TABS[0];
  const toggleTheme = () => {
    setTheme((current) => {
      const next = current === "dark" ? "light" : "dark";
      try {
        globalThis.localStorage?.setItem(THEME_KEY, next);
      } catch {
      }
      return next;
    });
  };
  const renderTab = () => /* @__PURE__ */ import_react3.default.createElement(BoardView, { transport, search, onSearch: setSearch });
  return /* @__PURE__ */ import_react3.default.createElement("div", { className: "orch-panel-root", "data-theme": theme }, /* @__PURE__ */ import_react3.default.createElement("header", { className: "orch-header" }, /* @__PURE__ */ import_react3.default.createElement("a", { className: "orch-brand", href: "#/board", onClick: (event) => {
    event.preventDefault();
    navigate("/board");
  } }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "orch-brand-mark", "aria-hidden": "true" }, /* @__PURE__ */ import_react3.default.createElement(BrandMark, null)), /* @__PURE__ */ import_react3.default.createElement("span", { className: "orch-brand-name" }, "Оркестратор")), /* @__PURE__ */ import_react3.default.createElement("div", { className: "orch-search", role: "search" }, /* @__PURE__ */ import_react3.default.createElement(SearchIcon, null), /* @__PURE__ */ import_react3.default.createElement(
    "input",
    {
      type: "search",
      value: search,
      onChange: (event) => setSearch(event.target.value),
      onKeyDown: (event) => {
        if (event.key === "Enter") navigate("/board");
      },
      placeholder: "Поиск по доске",
      "aria-label": "Поиск по карточкам доски"
    }
  ), search ? /* @__PURE__ */ import_react3.default.createElement("button", { className: "orch-search-clear", type: "button", onClick: () => setSearch(""), "aria-label": "Очистить поиск" }, "×") : null), /* @__PURE__ */ import_react3.default.createElement("nav", { className: "orch-tabs", "aria-label": "Разделы оркестратора" }, TABS.map((tab) => /* @__PURE__ */ import_react3.default.createElement(
    "a",
    {
      key: tab.id,
      className: "orch-tab",
      href: "#" + tab.path,
      "aria-current": active.id === tab.id ? "page" : void 0,
      onClick: (event) => {
        event.preventDefault();
        navigate(tab.path);
      }
    },
    tab.label
  ))), /* @__PURE__ */ import_react3.default.createElement("div", { className: "orch-header-right" }, /* @__PURE__ */ import_react3.default.createElement("span", { className: "orch-project", title: "Проект" }, /* @__PURE__ */ import_react3.default.createElement(FolderIcon, null), /* @__PURE__ */ import_react3.default.createElement("span", { className: "orch-project-name" }, PROJECT_NAME)), /* @__PURE__ */ import_react3.default.createElement(
    "button",
    {
      className: "orch-icon-btn",
      type: "button",
      onClick: toggleTheme,
      "aria-label": "Переключить тему (сейчас " + (theme === "dark" ? "тёмная" : "светлая") + ")",
      title: "Тема: " + (theme === "dark" ? "тёмная" : "светлая")
    },
    theme === "dark" ? /* @__PURE__ */ import_react3.default.createElement(MoonIcon, null) : /* @__PURE__ */ import_react3.default.createElement(SunIcon, null)
  ), /* @__PURE__ */ import_react3.default.createElement("details", { className: "orch-pop" }, /* @__PURE__ */ import_react3.default.createElement("summary", { className: "orch-icon-btn", "aria-label": "Уведомления", title: "Уведомления" }, /* @__PURE__ */ import_react3.default.createElement(BellIcon, null)), /* @__PURE__ */ import_react3.default.createElement("div", { className: "orch-pop-menu" }, /* @__PURE__ */ import_react3.default.createElement("p", { className: "orch-pop-title" }, "Уведомления"), /* @__PURE__ */ import_react3.default.createElement("p", { className: "orch-muted" }, "Новых уведомлений нет."), /* @__PURE__ */ import_react3.default.createElement("button", { className: "orch-menu-item", type: "button", onClick: (event) => {
    closeDetails(event);
    navigate("/journal");
  } }, "Открыть журнал"))), /* @__PURE__ */ import_react3.default.createElement("details", { className: "orch-pop" }, /* @__PURE__ */ import_react3.default.createElement("summary", { className: "orch-avatar", "aria-label": "Профиль" }, "DD"), /* @__PURE__ */ import_react3.default.createElement("div", { className: "orch-pop-menu" }, /* @__PURE__ */ import_react3.default.createElement("p", { className: "orch-pop-title" }, "Владелец"), /* @__PURE__ */ import_react3.default.createElement("p", { className: "orch-muted" }, "DD · локальный режим"), /* @__PURE__ */ import_react3.default.createElement("button", { className: "orch-menu-item", type: "button", onClick: (event) => {
    closeDetails(event);
    navigate("/settings");
  } }, "Настройки оркестратора"), /* @__PURE__ */ import_react3.default.createElement("button", { className: "orch-menu-item", type: "button", onClick: (event) => {
    closeDetails(event);
    navigate("/journal");
  } }, "Журнал событий"))))), /* @__PURE__ */ import_react3.default.createElement("main", { className: "orch-content" }, renderTab()));
}

// client-src/entry.jsx
var plugin = {
  inject: ["slots"],
  apply(ctx) {
    ctx.effect(() => installPanelStyles(), "orchestrator: panel styles");
    ctx.effect(() => ctx.slots.inject("main", () => ctx.slots.register(
      { name: "main", key: "orchestrator" },
      AppShell
    )), "orchestrator: main panel");
    ctx.effect(() => ctx.slots.inject("sidebar.panellist", () => ctx.slots.register(
      { name: "sidebar.panellist", id: "orchestrator", order: 31, label: () => "Оркестратор" },
      SidebarView
    )), "orchestrator: sidebar entry");
  }
};
var entry_default = plugin;
return module.exports.default ?? module.exports;}});
