import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const html = await readFile(
  new URL("../dashboard.html", import.meta.url),
  "utf8",
).catch(() => "");
const source = await readFile(
  new URL("../dashboard.js", import.meta.url),
  "utf8",
).catch(() => "");
let model;
try {
  model = require("../dashboard-model.js");
} catch {
  model = null;
}

const now = new Date(2026, 11, 5, 12, 0, 0);
const account = (changes = {}) => ({
  accountId: "a1",
  label: "Tài khoản A",
  identity: { id: "a1", email: "a@example.test" },
  status: "ready",
  busy: false,
  enabled: false,
  spinPending: false,
  lastCheckedAt: now.toISOString(),
  usageCheckedAt: now.toISOString(),
  dashboard: {
    profile: { balance: 50 },
    usage: { actual_cost: 0.4, total_cost: 2.5 },
    checkin: { claimed_today: true },
    lottery: { available_tickets: 0 },
  },
  ...changes,
});
const state = (accounts = []) => ({
  accounts,
  history: [],
  alerts: [],
  alertSettings: {
    desktop: false,
    lowBalance: null,
    quietStart: 22,
    quietEnd: 7,
  },
  queue: { running: false, stopping: false },
});
const flush = async () => {
  for (let i = 0; i < 16; i += 1) await Promise.resolve();
};
const deferred = () => {
  let resolve;
  const promise = new Promise((yes) => {
    resolve = yes;
  });
  return { promise, resolve };
};

class TestElement {
  constructor(tagName, attributes = {}, ownerDocument = null) {
    this.tagName = tagName.toUpperCase();
    this.attributes = { ...attributes };
    this.ownerDocument = ownerDocument;
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this.dataset = {};
    this.ownText = "";
    this.hidden = Object.hasOwn(attributes, "hidden");
    this.disabled = Object.hasOwn(attributes, "disabled");
    this.checked = Object.hasOwn(attributes, "checked");
    this.value = attributes.value || "";
    this.type = attributes.type || "";
    this.selected = false;
  }
  get id() {
    return this.attributes.id || "";
  }
  set id(value) {
    this.attributes.id = String(value);
  }
  get className() {
    return this.attributes.class || "";
  }
  set className(value) {
    this.attributes.class = String(value);
  }
  get textContent() {
    return (
      this.ownText + this.children.map((child) => child.textContent).join("")
    );
  }
  set textContent(value) {
    this.ownText = String(value);
    for (const child of this.children) child.parentNode = null;
    this.children = [];
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  setAttribute(name, value) {
    this.attributes[name] = String(value);
  }
  getAttribute(name) {
    return this.attributes[name] ?? null;
  }
  removeAttribute(name) {
    delete this.attributes[name];
  }
  addEventListener(type, listener) {
    const list = this.listeners.get(type) || [];
    list.push(listener);
    this.listeners.set(type, list);
  }
  dispatch(type, fields = {}) {
    const event = {
      type,
      target: this,
      currentTarget: this,
      preventDefault() {},
      ...fields,
    };
    for (const listener of this.listeners.get(type) || []) listener(event);
    return event;
  }
  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }
  append(...elements) {
    for (const element of elements) this.appendChild(element);
  }
  appendChild(element) {
    element.remove();
    element.parentNode = this;
    element.ownerDocument = this.ownerDocument;
    this.children.push(element);
    return element;
  }
  replaceChildren(...elements) {
    for (const child of this.children) child.parentNode = null;
    this.children = [];
    this.ownText = "";
    this.append(...elements);
  }
  insertBefore(element, before) {
    element.remove();
    const index = before ? this.children.indexOf(before) : this.children.length;
    this.children.splice(index < 0 ? this.children.length : index, 0, element);
    element.parentNode = this;
    return element;
  }
  remove() {
    if (!this.parentNode) return;
    const siblings = this.parentNode.children;
    const index = siblings.indexOf(this);
    if (index >= 0) siblings.splice(index, 1);
    this.parentNode = null;
  }
  contains(element) {
    return (
      this === element || this.children.some((child) => child.contains(element))
    );
  }
  matches(selector) {
    if (selector.startsWith("."))
      return this.className.split(/\s+/).includes(selector.slice(1));
    if (selector.startsWith("#")) return this.id === selector.slice(1);

    return this.tagName.toLowerCase() === selector.toLowerCase();
  }
  querySelectorAll(selector) {
    const found = [];
    for (const child of this.children) {
      if (child.matches(selector)) found.push(child);
      found.push(...child.querySelectorAll(selector));
    }
    return found;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  cloneNode(deep = false) {
    const clone = new TestElement(
      this.tagName,
      this.attributes,
      this.ownerDocument,
    );
    clone.ownText = this.ownText;
    clone.value = this.value;
    clone.checked = this.checked;
    if (deep)
      for (const child of this.children)
        clone.appendChild(child.cloneNode(true));
    return clone;
  }
}

function documentFromHtml(markup) {
  const document = new TestElement("document");
  document.ownerDocument = document;
  document.visibilityState = "visible";
  document.createElement = (tagName) => new TestElement(tagName, {}, document);
  const stack = [document];
  const tokens = markup.match(/<!--[\s\S]*?-->|<![^>]*>|<[^>]+>|[^<]+/g) || [];
  const voidTags = new Set(["meta", "link", "input", "br", "hr", "img"]);
  for (const token of tokens) {
    if (token.startsWith("<!--") || token.startsWith("<!")) continue;
    if (token.startsWith("</")) {
      if (stack.length > 1) stack.pop();
      continue;
    }
    if (!token.startsWith("<")) {
      stack.at(-1).ownText += token;
      continue;
    }
    const [, tagName] = token.match(/^<([\w-]+)/) || [];
    if (!tagName) continue;
    const attributes = {};
    const raw = token.slice(tagName.length + 1, -1);
    for (const [, name, doubleQuoted, singleQuoted, bare] of raw.matchAll(
      /([\w-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g,
    )) {
      attributes[name] = doubleQuoted ?? singleQuoted ?? bare ?? "";
    }
    const element = new TestElement(tagName, attributes, document);
    stack.at(-1).appendChild(element);
    if (!voidTags.has(tagName.toLowerCase())) stack.push(element);
  }
  document.getElementById = (id) =>
    document.querySelectorAll("*").find((element) => element.id === id) ||
    findById(document, id);
  document.addEventListener = document.addEventListener.bind(document);
  return document;
}
function findById(root, id) {
  for (const child of root.children) {
    if (child.id === id) return child;
    const nested = findById(child, id);
    if (nested) return nested;
  }
  return null;
}

function runDashboard({
  initial = state(),
  permission = async () => true,
  confirm = () => true,
  handle,
} = {}) {
  const document = documentFromHtml(html);
  const window = new TestElement("window", {}, document);
  window.confirm = confirm;
  const messages = [];
  const runtimeListeners = [];
  const permissionCalls = [];
  const openPopupCalls = [];
  const chrome = {
    runtime: {
      id: "dashboard-test-extension",
      async sendMessage(message) {
        messages.push(structuredClone(message));
        return handle ? handle(message, initial) : { ok: true, state: initial };
      },
      onMessage: {
        addListener(listener) {
          runtimeListeners.push(listener);
        },
      },
    },
    permissions: {
      request(details) {
        permissionCalls.push(details);
        return permission(details);
      },
    },
    action: {
      openPopup: async () => {
        openPopupCalls.push({});
      },
    },
    storage: new Proxy(
      {},
      {
        get() {
          throw new Error("Dashboard must not read extension storage");
        },
      },
    ),
  };
  const sandbox = vm.createContext({
    document,
    window,
    chrome,
    Intl,
    Date,
    console: { error() {} },
  });
  sandbox.XingchiDashboardModel = model;
  vm.runInContext(source, sandbox, { filename: "dashboard.js" });
  return {
    document,
    window,
    messages,
    permissionCalls,
    openPopupCalls,
    el: (id) => document.getElementById(id),
    publish(next) {
      for (const listener of runtimeListeners)
        listener(
          { type: "state:changed", state: next },
          { id: chrome.runtime.id },
        );
    },
  };
}

test("dashboard page is Vietnamese, accessible, self-hosted, and manages accounts in-page without a popup tab", () => {
  assert.match(html, /<html[^>]*lang="vi"/i);
  assert.match(html, /<main\b/i);
  assert.match(html, /id="account-search"/);
  assert.match(html, /id="account-filter"/);
  assert.match(html, /id="account-sort"/);
  assert.ok(
    !html.includes('href="popup.html"') && !html.includes("href='popup.html'"),
    "dashboard must not tab-navigate to popup.html",
  );
  for (const id of [
    "manage-accounts",
    "manage-footer",
    "add-account",
    "add-account-empty",
    "manage-panel",
    "manage-close",
  ])
    assert.ok(html.includes(`id="${id}"`), id);
  assert.match(html, /dashboard-model\.js/);
  assert.match(html, /dashboard\.js/);
  assert.doesNotMatch(html, /<input[^>]+type="password"/i);
  assert.doesNotMatch(html, /<input[^>]+(?:token|mật khẩu)/i);
  assert.doesNotMatch(
    html,
    /<script(?![^>]+\bsrc=)[^>]*>/i,
    "MV3 scripts must be external",
  );
  assert.doesNotMatch(
    html,
    /https?:\/\//i,
    "Dashboard must not load external assets",
  );
});

test("model searches identity fields and filters each account state without mutating the source", () => {
  assert.ok(model, "dashboard-model.js must be available");
  const rows = [
    account({ label: "Alpha", identity: { email: "alpha@sample.test" } }),
    account({
      accountId: "b2",
      label: "Expired",
      status: "expired",
      identity: { id: "b2", email: "expired@sample.test" },
      spinPending: true,
    }),
    account({
      accountId: "c3",
      label: "Ticket user",
      identity: { email: "tickets@sample.test" },
      dashboard: {
        checkin: { claimed_today: false },
        lottery: { available_tickets: 3 },
        profile: {},
        usage: {},
      },
    }),
  ];
  const alerts = [{ accountId: "b2", code: "LOGIN_EXPIRED" }];
  assert.deepEqual(
    model
      .filterAccounts(
        rows,
        { query: "alpha@sample.test", filter: "all" },
        alerts,
      )
      .map((item) => item.accountId),
    ["a1"],
  );
  assert.deepEqual(
    model
      .filterAccounts(rows, { query: "b2", filter: "all" }, alerts)
      .map((item) => item.accountId),
    ["b2"],
  );
  assert.deepEqual(
    model
      .filterAccounts(rows, { filter: "attention" }, alerts)
      .map((item) => item.accountId),
    ["b2"],
  );
  assert.deepEqual(
    model
      .filterAccounts(rows, { filter: "expired" }, alerts)
      .map((item) => item.accountId),
    ["b2"],
  );
  assert.deepEqual(
    model
      .filterAccounts(rows, { filter: "not-checked-in" }, alerts)
      .map((item) => item.accountId),
    ["c3"],
  );
  assert.deepEqual(
    model
      .filterAccounts(rows, { filter: "tickets" }, alerts)
      .map((item) => item.accountId),
    ["c3"],
  );
  assert.equal(
    rows.length,
    3,
    "filtering must not mutate the original account list",
  );
});

test("model sorting keeps missing numbers last and aggregates only covered, current-day actual costs", () => {
  assert.ok(model, "dashboard-model.js must be available");
  const rows = [
    account({
      accountId: "missing",
      label: "Missing",
      lastCheckedAt: now.toISOString(),
      dashboard: { profile: {}, usage: {}, checkin: {}, lottery: {} },
    }),
    account({
      accountId: "older",
      label: "Older",
      lastCheckedAt: new Date(2026, 11, 4, 23, 59).toISOString(),
      usageCheckedAt: new Date(2026, 11, 4, 23, 59).toISOString(),
      dashboard: {
        profile: { balance: 0 },
        usage: { actual_cost: 9, total_cost: 20 },
        checkin: {},
        lottery: {},
      },
    }),
    account({
      accountId: "today",
      label: "Today",
      lastCheckedAt: now.toISOString(),
      dashboard: {
        profile: { balance: 50 },
        usage: { actual_cost: 0.4, total_cost: 2.5 },
        checkin: {},
        lottery: {},
      },
    }),
  ];
  assert.deepEqual(
    model.sortAccounts(rows, "balance-desc").map((item) => item.accountId),
    ["today", "older", "missing"],
  );
  assert.deepEqual(
    model.sortAccounts(rows, "cost-desc", now).map((item) => item.accountId),
    ["today", "missing", "older"],
    "stale costs sort with missing values, not as current-day costs",
  );
  const summary = model.summarize(rows, [], now);
  assert.equal(summary.accountCount, 3);
  assert.equal(
    summary.balance.total,
    50,
    "known zero is valid but missing is not coerced to zero",
  );
  assert.equal(summary.balance.count, 2);
  assert.equal(
    summary.todayActualCost.total,
    0.4,
    "stale yesterday actual cost must not enter today total",
  );
  assert.equal(summary.todayActualCost.count, 1);
  assert.equal(summary.todayActualCost.groups[0].kind, "source");
});

test("model keeps explicitly different cost currencies in separate groups", () => {
  assert.ok(model, "dashboard-model.js must be available");
  const rows = [
    account({
      accountId: "usd",
      dashboard: {
        profile: {},
        usage: { actual_cost: 1.25, actual_cost_currency: "USD" },
      },
    }),
    account({
      accountId: "eur",
      dashboard: {
        profile: {},
        usage: { actual_cost: 2, actual_cost_currency: "EUR" },
      },
    }),
  ];
  const result = model.summarize(rows, [], now).todayActualCost;
  assert.equal(result.groups.length, 2);
  assert.deepEqual(result.groups.map((group) => group.currency).sort(), [
    "EUR",
    "USD",
  ]);
  assert.deepEqual(result.groups.map((group) => group.count).sort(), [1, 1]);
});

test("a checkin or spin today cannot make yesterday usage count as current spending", () => {
  const stale = account({
    lastCheckedAt: now.toISOString(),
    usageCheckedAt: new Date(2026, 11, 4, 23, 59).toISOString(),
  });
  assert.equal(model.actualCostToday(stale, now), null);
  assert.equal(model.summarize([stale], [], now).todayActualCost.count, 0);
  assert.equal(
    model.actualCostToday(account({ usageCheckedAt: null }), now),
    null,
  );
});

test("unsaved alert settings are preserved when worker state changes", async () => {
  const app = runDashboard({ initial: state([account()]) });
  await flush();
  app.el("low-balance").value = "25";
  app.el("low-balance").dispatch("input");
  app.el("desktop-alerts").checked = true;
  app.el("desktop-alerts").dispatch("change");
  app.publish({
    ...state([account()]),
    history: [
      {
        id: "a",
        at: now.toISOString(),
        action: "refresh",
        outcome: "refreshed",
      },
    ],
  });
  assert.equal(app.el("low-balance").value, "25");
  assert.equal(app.el("desktop-alerts").checked, true);
});

test("quiet hours wrap midnight and equal endpoints disable the quiet period", () => {
  assert.ok(model, "dashboard-model.js must be available");
  const settings = { quietStart: 22, quietEnd: 7 };
  assert.equal(model.isQuietTime(settings, new Date(2026, 11, 5, 23, 0)), true);
  assert.equal(model.isQuietTime(settings, new Date(2026, 11, 5, 6, 30)), true);
  assert.equal(
    model.isQuietTime(settings, new Date(2026, 11, 5, 12, 0)),
    false,
  );
  assert.equal(
    model.isQuietTime(
      { quietStart: 9, quietEnd: 9 },
      new Date(2026, 11, 5, 12, 0),
    ),
    false,
  );
});

test("model filters journal by account and outcome and keeps newest first", () => {
  assert.ok(model, "dashboard-model.js must be available");
  const history = [
    {
      id: "older",
      at: "2026-12-04T12:00:00.000Z",
      accountId: "a1",
      outcome: "error",
    },
    {
      id: "queue",
      at: "2026-12-05T11:00:00.000Z",
      accountId: null,
      outcome: "completed",
    },
    {
      id: "newer",
      at: "2026-12-05T10:00:00.000Z",
      accountId: "a1",
      outcome: "refreshed",
    },
  ];
  assert.deepEqual(
    model.filterHistory(history, "a1", "all").map((entry) => entry.id),
    ["newer", "older"],
  );
  assert.deepEqual(
    model.filterHistory(history, "queue", "completed").map((entry) => entry.id),
    ["queue"],
  );
  assert.deepEqual(
    model.filterHistory(history, "a1", "error").map((entry) => entry.id),
    ["older"],
  );
});

test("DOM renders safe identity text and filtering, and manual refresh never wakes automation", async () => {
  assert.ok(
    html && source && model,
    "dashboard HTML, script and model must be implemented",
  );
  const hostile = "<img src=x onerror=alert(1)> <script>evil()</script>";
  const app = runDashboard({
    initial: state([
      account({ label: hostile }),
      account({
        accountId: "b2",
        label: "Expired account",
        status: "expired",
        dashboard: {
          profile: { balance: 100 },
          usage: {},
          checkin: {},
          lottery: {},
        },
      }),
      account({
        accountId: "c3",
        label: "No balance",
        dashboard: { profile: {}, usage: {}, checkin: {}, lottery: {} },
      }),
    ]),
  });
  await flush();
  assert.deepEqual(
    app.messages.map((item) => item.type),
    ["state:get"],
  );
  assert.match(
    app.el("account-list").textContent,
    /<img src=x onerror=alert\(1\)>/,
  );
  assert.equal(
    app.el("account-list").querySelector("img"),
    null,
    "untrusted label must be text, not markup",
  );
  assert.equal(
    app.el("account-list").querySelectorAll(".account-card").length,
    3,
  );
  app.el("account-filter").value = "expired";
  app.el("account-filter").dispatch("change");
  assert.equal(
    app.el("account-list").querySelectorAll(".account-card").length,
    1,
  );
  app.el("account-search").value = "nobody";
  app.el("account-search").dispatch("input");
  assert.equal(
    app.el("account-list").querySelectorAll(".account-card").length,
    0,
  );
  app.el("account-search").value = "";
  app.el("account-search").dispatch("input");
  assert.equal(
    app.el("account-list").querySelectorAll(".account-card").length,
    1,
  );
  app.el("account-filter").value = "all";
  app.el("account-filter").dispatch("change");
  app.el("account-sort").value = "balance-desc";
  app.el("account-sort").dispatch("change");
  assert.equal(
    app.el("account-list").children[0].textContent.includes("Expired account"),
    true,
  );
  assert.equal(
    app.el("account-list").children.at(-1).textContent.includes("No balance"),
    true,
    "missing balance sorts last rather than as zero",
  );
  app.el("refresh-all").dispatch("click");
  await flush();
  assert.ok(app.messages.some((item) => item.type === "accounts:refresh"));
  assert.equal(
    app.messages.some((item) => item.type === "automation:wake"),
    false,
  );
});

test("history filters update the DOM by account and result", async () => {
  assert.ok(
    html && source && model,
    "dashboard HTML, script and model must be implemented",
  );
  const accounts = [
    account(),
    account({ accountId: "b2", label: "Second account" }),
  ];
  const initial = {
    ...state(accounts),
    history: [
      {
        id: "one",
        at: "2026-12-05T12:00:00.000Z",
        accountId: "a1",
        action: "refresh",
        outcome: "refreshed",
        source: "manual",
        count: null,
        errorCode: null,
      },
      {
        id: "two",
        at: "2026-12-05T11:00:00.000Z",
        accountId: "b2",
        action: "refresh",
        outcome: "error",
        source: "manual",
        count: null,
        errorCode: "REQUEST_FAILED",
      },
      {
        id: "queue",
        at: "2026-12-05T10:00:00.000Z",
        accountId: null,
        action: "queue",
        outcome: "completed",
        source: "automation",
        count: 2,
        errorCode: null,
      },
    ],
  };
  const app = runDashboard({ initial });
  await flush();
  assert.equal(
    app.el("history-list").querySelectorAll(".history-entry").length,
    3,
  );
  app.el("history-account").value = "b2";
  app.el("history-account").dispatch("change");
  assert.equal(
    app.el("history-list").querySelectorAll(".history-entry").length,
    1,
  );
  assert.match(app.el("history-list").textContent, /Second account/);
  app.el("history-outcome").value = "refreshed";
  app.el("history-outcome").dispatch("change");
  assert.equal(
    app.el("history-list").querySelectorAll(".history-entry").length,
    0,
  );
  assert.equal(app.el("history-empty").hidden, false);
});

test("queue stop remains available while a GET-only refresh-all operation is in flight", async () => {
  assert.ok(
    html && source && model,
    "dashboard HTML, script and model must be implemented",
  );
  const initial = state([account()]);
  const refresh = deferred();
  const app = runDashboard({
    initial,
    handle: (message) =>
      message.type === "accounts:refresh"
        ? refresh.promise
        : { ok: true, state: initial },
  });
  await flush();
  app.el("refresh-all").dispatch("click");
  await flush();
  assert.ok(app.messages.some((item) => item.type === "accounts:refresh"));
  app.publish({ ...initial, queue: { running: true, stopping: false } });
  assert.equal(
    app.el("stop-queue").disabled,
    false,
    "stop should remain usable during an active refresh queue",
  );
  app.el("stop-queue").dispatch("click");
  await flush();
  assert.ok(app.messages.some((item) => item.type === "queue:stop"));
  refresh.resolve({ ok: true, state: initial });
  await flush();
});

test("history displays safe mapped errors and requires confirmation before clearing", async () => {
  assert.ok(
    html && source && model,
    "dashboard HTML, script and model must be implemented",
  );
  const app = runDashboard({
    initial: {
      ...state([account()]),
      history: [
        {
          id: "h1",
          at: now.toISOString(),
          accountId: "a1",
          action: "refresh",
          outcome: "error",
          source: "manual",
          count: null,
          errorCode: "PRIVATE-RAW-DETAIL",
        },
      ],
    },
    confirm: () => false,
  });
  await flush();
  assert.equal(
    app.el("history-list").textContent.includes("PRIVATE-RAW-DETAIL"),
    false,
  );
  app.el("clear-history").dispatch("click");
  await flush();
  assert.equal(
    app.messages.some((item) => item.type === "history:clear"),
    false,
  );
  app.window.confirm = () => true;
  app.el("clear-history").dispatch("click");
  await flush();
  assert.equal(
    app.messages.filter((item) => item.type === "history:clear").length,
    1,
  );
});

test("denied notification permission saves other alert settings with desktop disabled", async () => {
  assert.ok(
    html && source && model,
    "dashboard HTML, script and model must be implemented",
  );
  const initial = state([account()]);
  const app = runDashboard({ initial, permission: async () => false });
  await flush();
  app.el("desktop-alerts").checked = true;
  app.el("low-balance").value = "12.5";
  app.el("quiet-start").value = "23";
  app.el("quiet-end").value = "6";
  app.el("alert-settings-form").dispatch("submit");
  assert.equal(app.permissionCalls.length, 1);
  assert.deepEqual(Array.from(app.permissionCalls[0].permissions), [
    "notifications",
  ]);
  await flush();
  const configure = app.messages.find(
    (item) => item.type === "alerts:configure",
  );
  assert.ok(configure);
  assert.deepEqual(configure, {
    type: "alerts:configure",
    desktop: false,
    lowBalance: 12.5,
    quietStart: 23,
    quietEnd: 6,
  });
  assert.match(app.el("feedback").textContent, /quyền|thông báo|cảnh báo/i);
});

test("transport and account errors never render raw details", async () => {
  assert.ok(
    html && source && model,
    "dashboard HTML, script and model must be implemented",
  );
  const app = runDashboard({
    initial: state([
      account({ error: { code: "API_ERROR", message: "token-raw-secret" } }),
    ]),
  });
  await flush();
  assert.equal(app.document.textContent.includes("token-raw-secret"), false);
  assert.equal(
    app.el("feedback").textContent.includes("token-raw-secret"),
    false,
  );
});

test("management opens the in-page panel (not the popup) and the management card offers switch/remove", async () => {
  const app = runDashboard({ initial: state([account({ enabled: true })]) });
  await flush();
  const panel = app.el("manage-panel");
  assert.equal(panel.hidden, true, "panel starts hidden");
  app.el("manage-accounts").dispatch("click");
  assert.equal(panel.hidden, false, "header opens the panel");
  assert.equal(app.openPopupCalls.length, 0, "never opens the real popup");
  assert.equal(
    app.el("manage-list").querySelectorAll(".account-card").length,
    1,
    "panel lists the account",
  );
  const card = app.el("manage-list").querySelector(".account-card");
  assert.ok(
    card.textContent.includes("Chuyển tài khoản"),
    "management card offers switch",
  );
  assert.ok(
    card.textContent.includes("Xóa tài khoản"),
    "management card offers remove",
  );
  app.el("manage-footer").dispatch("click");
  assert.equal(panel.hidden, false, "footer opens the panel too");
  assert.equal(
    app.messages.some(
      (m) => m.type === "account:toggle" || m.type === "account:automation",
    ),
    false,
    "opening management must not toggle accounts",
  );
});

test("add account from the dashboard posts account:add", async () => {
  const app = runDashboard({ initial: state([account()]) });
  await flush();
  app.el("add-account").dispatch("click");
  await flush();
  assert.ok(
    app.messages.some((m) => m.type === "account:add"),
    "add-account posts account:add",
  );
  app.el("add-account-empty").dispatch("click");
  await flush();
  assert.equal(
    app.messages.filter((m) => m.type === "account:add").length,
    2,
    "empty-state add also posts account:add",
  );
});

test("pending add: capture then confirm with label, and manual token posts the right messages", async () => {
  const base = {
    accounts: [],
    history: [],
    alerts: [],
    queue: { running: false },
  };
  const awaitingCapture = {
    ...base,
    pending: {
      tabId: "t1",
      accountId: null,
      identity: null,
      status: "awaiting-capture",
      expiresAt: Date.now() + 60000,
    },
  };
  const awaitingConfirm = {
    ...base,
    pending: {
      tabId: "t1",
      accountId: "c1",
      identity: { email: "new@example.test", username: "newuser" },
      status: "awaiting-confirmation",
      expiresAt: Date.now() + 60000,
    },
  };
  const done = {
    ...base,
    pending: null,
    accounts: [account({ accountId: "c1", label: "Tài khoản mới" })],
  };
  const app = runDashboard({
    initial: awaitingCapture,
    handle: (message) => {
      if (message.type === "account:capture")
        return { ok: true, state: awaitingConfirm };
      if (message.type === "account:confirm") return { ok: true, state: done };
      if (message.type === "account:manual")
        return { ok: true, state: awaitingConfirm };
      return { ok: true, state: awaitingCapture };
    },
  });
  await flush();
  assert.equal(
    app.el("pending-panel").hidden,
    false,
    "pending panel visible while awaiting capture",
  );
  assert.ok(
    app.el("pending-content").textContent.includes("Xác minh đăng nhập"),
    "prompts to verify login",
  );
  const captureBtn = [
    ...app.el("pending-content").querySelectorAll("button"),
  ].find((b) => b.textContent.includes("Xác minh đăng nhập"));
  captureBtn.dispatch("click");
  await flush();
  assert.ok(
    app.messages.some((m) => m.type === "account:capture"),
    "capture posts account:capture",
  );
  assert.ok(
    app.el("pending-content").textContent.includes("Xác nhận tài khoản mới"),
    "show confirmation step",
  );
  const labelInput = app.el("pending-content").querySelector(".pending-label");
  assert.ok(labelInput, "label input present");
  labelInput.value = "Tài khoản mới";
  labelInput.dispatch("input");
  const confirmBtn = [
    ...app.el("pending-content").querySelectorAll("button"),
  ].find((b) => b.textContent.includes("Xác nhận thêm tài khoản"));
  assert.ok(confirmBtn, "confirm button present");
  confirmBtn.dispatch("click");
  await flush();
  const confirm = app.messages.find((m) => m.type === "account:confirm");
  assert.ok(confirm, "confirm posts account:confirm");
  assert.equal(confirm.accountId, "c1");
  assert.equal(confirm.label, "Tài khoản mới");
  // manual token path
  const app2 = runDashboard({
    initial: awaitingCapture,
    handle: (message) =>
      message.type === "account:manual"
        ? { ok: true, state: awaitingConfirm }
        : { ok: true, state: awaitingCapture },
  });
  await flush();
  const manualInput = app2.el("pending-content").querySelector("input");
  assert.ok(manualInput, "manual token input present");
  manualInput.value = "tok-123";
  manualInput.dispatch("input");
  const manualBtn = [
    ...app2.el("pending-content").querySelectorAll("button"),
  ].find((b) => b.textContent.includes("Dán token"));
  manualBtn.dispatch("click");
  await flush();
  const manual = app2.messages.find((m) => m.type === "account:manual");
  assert.ok(manual, "manual posts account:manual");
  assert.equal(manual.token, "tok-123");
});

test("inline quick actions post checkin:run, spin:resume, and timezone resetTimezone", async () => {
  const app = runDashboard({
    initial: state([account({ enabled: true, spinPending: true })]),
  });
  await flush();
  const card = () => app.el("account-list").querySelector(".account-card");
  const buttons = () => [...card().querySelectorAll("button")];
  const runBtn = buttons().find((b) =>
    b.textContent.includes("Điểm danh ngay"),
  );
  assert.ok(
    runBtn && !runBtn.disabled,
    "run checkin enabled for an enabled ready account",
  );
  runBtn.dispatch("click");
  await flush();
  assert.ok(
    app.messages.some((m) => m.type === "checkin:run" && m.accountId === "a1"),
    "run posts checkin:run",
  );
  const resume = buttons().find((b) => b.textContent.includes("Tiếp tục spin"));
  assert.ok(resume, "resume spin shown when spinPending");
  resume.dispatch("click");
  await flush();
  assert.ok(
    app.messages.some((m) => m.type === "spin:resume" && m.accountId === "a1"),
    "resume posts spin:resume",
  );
  const tz = card().querySelector(".timezone-select");
  assert.ok(tz, "timezone select rendered");
  tz.value = "UTC";
  tz.dispatch("change");
  await flush();
  assert.ok(
    app.messages.some(
      (m) =>
        m.type === "account:automation" &&
        m.resetTimezone === "UTC" &&
        m.accountId === "a1",
    ),
    "timezone posts resetTimezone",
  );
});

test("attention banner offers the right primary action per account", async () => {
  const app = runDashboard({
    initial: state([
      account({ accountId: "e1", label: "Hết phiên", status: "expired" }),
      account(),
    ]),
  });
  await flush();
  const banner = app.el("attention-banner");
  assert.equal(banner.hidden, false, "banner shown when attention exists");
  assert.ok(app.el("attention-list").textContent.includes("Hết phiên"));
  const relogin = [...app.el("attention-list").querySelectorAll("button")].find(
    (b) => b.textContent.includes("Đăng nhập lại"),
  );
  assert.ok(relogin, "relogin action for expired account");
  relogin.dispatch("click");
  await flush();
  assert.ok(
    app.messages.some(
      (m) => m.type === "account:relogin" && m.accountId === "e1",
    ),
    "relogin posts account:relogin",
  );
});

test("account cards toggle auto checkin and spin inline through the worker", async () => {
  const app = runDashboard({ initial: state([account()]) });
  await flush();
  const cardToggles = () => {
    const card = app.el("account-list").querySelectorAll(".account-card")[0];
    const items = card.querySelectorAll(".toggle-item");
    return [items[0].querySelector("input"), items[1].querySelector("input")];
  };
  let [enableInput, spinInput] = cardToggles();
  assert.equal(enableInput.checked, false);
  assert.equal(spinInput.checked, false);
  enableInput.checked = true;
  enableInput.dispatch("change");
  await flush();
  const toggle = app.messages.find((m) => m.type === "account:toggle");
  assert.ok(toggle);
  assert.equal(toggle.enabled, true);
  assert.equal(toggle.accountId, "a1");
  [enableInput, spinInput] = cardToggles();
  spinInput.checked = true;
  spinInput.dispatch("change");
  await flush();
  const spin = app.messages.find((m) => m.type === "account:automation");
  assert.ok(spin);
  assert.equal(spin.spinEnabled, true);
  assert.equal(spin.accountId, "a1");
});
