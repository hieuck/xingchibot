import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';

const workerPath = new URL('../service-worker.js', import.meta.url);
const bridgePath = new URL('../site-bridge.js', import.meta.url);
const clone = (value) => structuredClone(value);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const tokenKey = (accountId) => `xingchi.token.${accountId}`;
const withoutTokens = (data) => Object.fromEntries(Object.entries(data).filter(([key]) => !key.startsWith('xingchi.token.')));
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

function event() {
  const listeners = [];
  const calls = [];
  const emit = (...args) => { calls.push(args); return Promise.resolve(); };
  return { listeners, calls, emit, addListener: (listener) => listeners.push(listener), removeListener: (listener) => { const index = listeners.indexOf(listener); if (index >= 0) listeners.splice(index, 1); } };
}

function storageArea(initial = {}) {
  const data = clone(initial);
  const levels = [];
  const writes = [];
  return {
    data, levels, writes,
    async get(keys) {
      if (keys == null) return clone(data);
      const selected = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys);
      return Object.fromEntries(selected.filter((key) => key in data).map((key) => [key, clone(data[key])]));
    },
    async set(values) { writes.push(clone(values)); Object.assign(data, clone(values)); },
    async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete data[key]; },
    async setAccessLevel(options) { levels.push(clone(options)); },
  };
}

async function harness({ local = {}, session = {}, tabs: initialTabs = [], alarms: initialAlarms = [], route, timeoutRequests = false, localAccessLevel = true, sessionAccessLevel = true, notificationsGranted = false, initialTime = '2026-11-27T09:00:00Z', deferTabLoad = false, legacyAuthToken = null } = {}) {
  let now = Date.parse(initialTime);
  let nextTab = 10;
  const requests = [];
  const broadcasts = [];
  const notices = [];
  const badges = [];
  const registerStarts = [];
  const reloads = [];
    const updates = [];
    const injected = [];
    const actions = [];
  const tabs = new Map(initialTabs.map((tab) => [tab.id, clone(tab)]));
  nextTab = Math.max(nextTab, ...initialTabs.map((tab) => tab.id + 1));
  const alarms = new Map(initialAlarms.map((alarm) => [alarm.name, clone(alarm)]));
  const profiles = new Map();
  const claimed = new Map();
  const lottery = new Map();
  const extensionURL = 'chrome-extension://synthetic-extension/';
  const chrome = {
    runtime: {
      id: 'synthetic-extension',
      getURL: (path) => extensionURL + path,
      onMessage: event(), onInstalled: event(), onStartup: event(),
      async sendMessage(message) { broadcasts.push(clone(message)); },
    },
    storage: { local: storageArea(local), session: storageArea(session), onChanged: event() },
    action: { async setBadgeText(value) { badges.push(clone(value)); }, async setBadgeBackgroundColor() {} },
    permissions: { granted: notificationsGranted, async contains() { return this.granted; } },
    notifications: {
      onClicked: event(),
      async create(id, options) { notices.push({ id, ...clone(options) }); return id; },
      async clear() {},
    },
    webRequest: { onCompleted: event() },
    tabs: {
      onRemoved: event(), onUpdated: event(),
      async create(options) {
        const tab = { id: nextTab++, url: options.url, token: null, status: deferTabLoad ? 'loading' : 'complete', store: new Map() };
        tabs.set(tab.id, tab);
        if (options.url.includes('/register') && legacyAuthToken) {
          // A pre-existing session lives in this tab; the site bounces /register to /login.
          tab.store.set('auth_token', legacyAuthToken);
        }
        applySiteRedirect(tab);
        return clone(tab);
      },
      async get(id) { if (!tabs.has(id)) throw new Error('No tab'); return clone(tabs.get(id)); },
      async update(id, options) {
        const tab = tabs.get(id);
        if (!tab) throw new Error('No tab');
        if (options?.url) { tab.url = options.url; tab.token = null; tab.refreshToken = null; }
        if (options?.url) applySiteRedirect(tab);
        updates.push(tab.url);
        actions.push(`update:${id}:${tab.url}`);
        if (options?.url) completeNavigation(tab);
        return clone(tab);
      },
      async reload(id) {
        if (!tabs.has(id)) throw new Error('No tab');
        reloads.push(id); actions.push(`reload:${id}`);
        completeNavigation(tabs.get(id));
      },
      async query(queryInfo) {
        const pattern = queryInfo?.url;
        return [...tabs.values()]
          .filter((tab) => {
            if (!pattern) return true;
            if (pattern.endsWith('/*')) return (tab.url || '').startsWith(pattern.slice(0, -1));
            return tab.url === pattern;
          })
          .map(clone);
      },
      async sendMessage(id, message, options) {
        const tab = tabs.get(id);
        assert.equal(options.frameId, 0);
        if (message.type === 'register:start') {
          registerStarts.push({ email: message.email, password: message.password, invite: message.invite, tabId: id });
          return { ok: true };
        }
        assert.equal(message.type, 'site:capture');
                return { ok: true, nonce: message.nonce, token: tab.token, refreshToken: tab.refreshToken };
      },
    },
    scripting: {
      async executeScript(injection) {
        injected.push(injection);
        actions.push(`inject:${injection.target?.tabId}`);
        // Simulate the page context: the injected function runs against the target tab's
        // localStorage so a removed auth_token actually persists (drives the site redirect).
        const fn = injection.func;
        if (typeof fn === 'function') {
          const tab = tabs.get(injection.target?.tabId);
          const store = tab?.store ?? new Map();
          const sandbox = { localStorage: {
            getItem: (k) => (store.has(k) ? store.get(k) : null),
            setItem: (k, v) => { store.set(k, v); if (k === 'auth_token' || k === 'refresh_token') actions.push(`auth-write:${tab.id}`); },
            removeItem: (k) => { store.delete(k); if (k === 'auth_token' || k === 'refresh_token') actions.push(`auth-clear:${tab.id}`); },
            clear: () => store.clear(),
          } };
          const fnAsText = fn.toString();
          const runner = new Function('localStorage', 'location', 'sessionStorage', `"use strict"; return (${fnAsText});`);
          const tabSession = tab.sessionStore ??= new Map();
          const sessionStorage = {
            getItem: (k) => tabSession.get(k) ?? null,
            setItem: (k, v) => tabSession.set(k, String(v)),
            removeItem: (k) => tabSession.delete(k),
            clear: () => tabSession.clear(),
          };
          const result = runner(sandbox.localStorage, new URL(tab?.url || 'https://example.invalid'), sessionStorage)(...(injection.args || []));
          return [{ result, ...(tab.documentId ? { documentId: tab.documentId } : {}) }];
        }
        return [{ result: undefined }];
      },
    },
    alarms: {
      onAlarm: event(),
      async get(name) { return clone(alarms.get(name)); },
      async create(name, settings) { alarms.set(name, { name, ...clone(settings) }); },
      async clear(name) { return alarms.delete(name); },
    },
  };
  // Site behavior stub: /register bounces to /login?redirect=/dashboard when a legacy
  // auth_token is still in the tab's localStorage (mirrors the real site redirect).
  function applySiteRedirect(tab) {
    if (tab.url.includes('/register') && tab.store.has('auth_token')) {
      tab.url = 'https://xingchiapi.com/login?redirect=/dashboard';
    }
  }

  function completeNavigation(tab) {
    tab.status = 'loading';
    for (const listener of chrome.tabs.onUpdated.listeners) listener(tab.id, { status: 'loading' }, clone(tab));
    tab.status = 'complete';
    for (const listener of chrome.tabs.onUpdated.listeners) listener(tab.id, { status: 'complete' }, clone(tab));
  }

  if (!localAccessLevel) delete chrome.storage.local.setAccessLevel;
  if (!sessionAccessLevel) delete chrome.storage.session.setAccessLevel;
  const fetchMock = async (url, options = {}) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://xingchiapi.com', 'Management calls must never target the inference gateway');
    assert.ok(parsed.pathname.startsWith('/api/v1/'));
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const token = options.headers.Authorization?.replace(/^Bearer /, '');
    const timezone = parsed.searchParams.get('timezone');
    parsed.searchParams.delete('timezone');
    let body = null;
    try { body = typeof options.body === 'string' ? JSON.parse(options.body) : null; } catch { body = null; }
    const record = { path: parsed.pathname.replace('/api/v1', '') + parsed.search, method: options.method || 'GET', token, refreshToken: body?.refresh_token ?? null, at: now, timezone, headers: options.headers };
    requests.push(record);
    const overridden = await route?.(record, { profiles, claimed, lottery, options });
    if (overridden) return overridden;
    if (!profiles.has(token)) return response(null, 401);
    if (record.path === '/user/profile') return response(profiles.get(token));
    if (record.path === '/user/checkin') {
      if (record.method === 'POST') claimed.set(token, true);
      return response({ enabled: true, claimed_today: claimed.get(token) === true, total_count: 3, amount: 300, total_amount: 900, token: 'server-echo-secret' });
    }
    if (record.path === '/usage/stats?period=today') return response({ total_requests: 4, total_tokens: 90, total_cost: 0.2, actual_cost: 0.1 });
    if (record.path === '/user/dedicated-balance') return response({ enabled: true, balance: 8, week_end: '2026-11-29T16:00:00Z', spend_groups: ['Synthetic group'], groups: [{ group_id: 5, group_name: 'Synthetic group', per: 15000, amount: 5000, next_at: 14300, spent: 700, granted: 5000, access_token: 'nested-secret' }] });
    if (record.path === '/user/welfare') return response({ rebate: { enabled: true, spent: 700, rebated: 300, next_spend: 1200, next_rebate: 600, tiers: [{ spend: 600, rebate: 300 }], token: 'nested-secret' } });
    if (record.path === '/lottery' || record.path === '/lottery/draw') {
      const status = lottery.get(token) || { enabled: true, available_tickets: 2, available_blind_boxes: 1, daily_limit: 10, draws_today: 3, remaining_today: 7, consume_per_ticket: 100, consumed_toward_next: 40, password: 'never-public' };
      lottery.set(token, status);
      if (record.path === '/lottery/draw' && record.method === 'POST') {
        assert.ok(status.available_tickets > 0 && status.remaining_today > 0);
        status.available_tickets--; status.draws_today++; status.remaining_today--;
        return response({ id: status.draws_today, reward_type: 'balance', reward_value: 100 });
      }
      return response(status);
    }
    return response({ enabled: true, available: 1, password: 'never-public', nested: { token: 'never-public' } });
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const logs = [];
  const context = vm.createContext({
    chrome, fetch: fetchMock, URL, AbortController, crypto: webcrypto, Date: Clock,
    importScripts(path) {
      assert.equal(path, 'insights.js');
      vm.runInContext(readFileSync(new URL('../insights.js', import.meta.url), 'utf8'), context, { filename: path });
    },
    console: { log: (...args) => logs.push(args), warn: (...args) => logs.push(args), error: (...args) => logs.push(args) },
    setTimeout(callback, milliseconds) {
      // Short spacing is virtual; request deadlines do not fire during fake network calls.
      if (milliseconds <= 2000 || timeoutRequests) return setImmediate(() => { now += milliseconds; callback(); });
      return 0;
    },
    clearTimeout(handle) { clearImmediate(handle); },
  });
  let source;
  try { source = await readFile(workerPath, 'utf8'); } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    source = '';
  }
  vm.runInContext(source, context, { filename: 'service-worker.js' });
  const sender = { id: chrome.runtime.id, url: extensionURL + 'popup.html' };
  async function send(message, from = sender) {
    const listener = chrome.runtime.onMessage.listeners[0];
    assert.equal(typeof listener, 'function', 'Worker must handle the UI message contract');
    return await new Promise((resolve, reject) => {
      const keepOpen = listener(clone(message), from, (result) => resolve(clone(result)));
      if (keepOpen !== true) reject(new Error('Async message handler must keep the channel open'));
    });
  }
  async function state() { const result = await send({ type: 'state:get' }); assert.equal(result.ok, true); return result.state; }
  // Content-script → SW messages return false (channel not kept open). Dispatch directly
  // and wait for the fire-and-forget work (auto-detect / publish) to settle.
  async function dispatch(message, from = { id: chrome.runtime.id, url: extensionURL + 'register-helper.js' }) {
    const listener = chrome.runtime.onMessage.listeners[0];
    listener(clone(message), from, () => {});
    await tick();
    await idle();
  }
  async function add(id, token = `synthetic-token-${id}`, label, enabled = false, refreshToken = null) {
      profiles.set(token, { id, username: `Synthetic ${id}`, email: `synthetic-${id}@example.invalid`, balance: 10, token: 'server-echo-secret' });
      assert.equal((await send({ type: 'account:add' })).ok, true);
      const tab = tabs.get((await state()).pending.tabId);
      assert.equal(tab.url, 'https://xingchiapi.com/login');
      tab.token = token;
      tab.refreshToken = refreshToken;
    const capture = await send({ type: 'account:capture' });
    assert.equal(capture.ok, true);
    assert.equal(capture.state.pending.accountId, String(id));
    assert.equal((await send({ type: 'account:confirm', accountId: String(id), label })).ok, true);
    await send({ type: 'account:toggle', accountId: String(id), enabled });
    await send({ type: 'account:automation', accountId: String(id), spinEnabled: enabled, resetTimezone: 'Asia/Shanghai' });
    return { id: String(id), token, tab };
  }
  async function enable(id) { assert.equal((await send({ type: 'account:toggle', accountId: String(id), enabled: true })).ok, true); }
  async function idle() {
    for (let iteration = 0; iteration < 300; iteration++) {
      await tick();
      const snapshot = await state();
      if (!snapshot.queue.running && !snapshot.accounts.some((account) => account.busy)) return snapshot;
    }
    assert.fail('Queue failed to become idle within the bounded test turns');
  }
  async function emit(source, ...args) { for (const listener of source.listeners) listener(...args); await tick(); return idle(); }
  function completeTab(id) {
    const tab = tabs.get(id);
    if (!tab) return;
    tab.status = 'complete';
    const changeInfo = { status: 'complete' };
    for (const listener of chrome.tabs.onUpdated.listeners) listener(id, changeInfo, clone(tab));
  }
  return { chrome, requests, broadcasts, notices, badges, registerStarts, reloads, updates, injected, actions, tabs, alarms, profiles, claimed, lottery, logs, send, state, add, enable, idle, emit, dispatch, completeTab,
    setTime: (iso) => { now = Date.parse(iso); }, advance: (milliseconds) => { now += milliseconds; } };
}

function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return { code: status === 200 ? 0 : status, data }; } };
}

test('managed source tab reuses one tab across confirmed adds and quick registrations', async () => {
  const h = await harness();
  await h.add(8201); await h.add(8202); await h.add(8203);
  assert.equal(h.tabs.size, 1, 'confirmed adds must keep using the bot-owned tab');
  const tabId = [...h.tabs.keys()][0];
  for (let n = 0; n < 3; n++) {
    assert.equal((await h.send({ type: 'account:register', email: 'synthetic@example.invalid', password: 'synthetic-password' })).ok, true);
    assert.equal((await h.state()).pending.tabId, tabId);
  }
  assert.equal(h.tabs.size, 1);
  assert.ok(h.registerStarts.every((start) => start.tabId === tabId));
});

for (const initialUrl of [undefined, '', 'about:blank']) {
  test(`managed source tab waits for the first committed URL before two sequential account switches: ${initialUrl === undefined ? 'missing' : initialUrl || 'empty'}`, async () => {
    const h = await harness({ local: {
      'xingchi.accounts.v1': ['8501', '8502'].map((id) => ({ accountId: id, identity: { id }, enabled: false, spinEnabled: false })),
      [tokenKey('8501')]: 'synthetic-token-8501', [tokenKey('8502')]: 'synthetic-token-8502',
    } });
    await h.state();
    const create = h.chrome.tabs.create;
    h.chrome.tabs.create = async (options) => {
      const created = await create(options);
      const tab = h.tabs.get(created.id);
      tab.url = initialUrl; tab.pendingUrl = options.url; tab.status = 'loading';
      const uncommitted = clone(tab);
      void tick().then(async () => {
        for (const listener of [...h.chrome.tabs.onUpdated.listeners]) listener(tab.id, { status: 'loading' }, clone(tab));
        await tick();
        tab.url = options.url; delete tab.pendingUrl;
        h.completeTab(tab.id);
      });
      return uncommitted;
    };
    const first = await h.send({ type: 'account:switch', accountId: '8501' });
    await tick();
    const second = await h.send({ type: 'account:switch', accountId: '8502' });
    await tick();
    assert.equal(h.tabs.size, 1, 'Two switches after loading the extension must keep the first bot tab');
    assert.equal(first.ok, true); assert.equal(second.ok, true);
    assert.equal([...h.tabs.values()][0].store.get('auth_token'), 'synthetic-token-8502');
    assert.equal(h.requests.length, 0);
  });
}

for (const type of ['account:add', 'account:register', 'account:relogin']) {
  test(`managed source tab waits for its uncommitted initial document for ${type}`, async () => {
    const h = await harness({ local: { 'xingchi.accounts.v1': [{ accountId: '8503', identity: { id: '8503' }, enabled: false }] } });
    await h.state();
    const create = h.chrome.tabs.create;
    h.chrome.tabs.create = async (options) => {
      const created = await create(options); const tab = h.tabs.get(created.id);
      delete tab.url; tab.pendingUrl = options.url; tab.status = 'loading';
      const uncommitted = clone(tab);
      void tick().then(() => { tab.url = options.url; delete tab.pendingUrl; h.completeTab(tab.id); });
      return uncommitted;
    };
    const result = await h.send({ type, accountId: '8503', email: 'synthetic@example.invalid', password: 'synthetic-password' });
    assert.equal(result.ok, true);
    assert.equal(h.tabs.size, 1);
    assert.equal((await h.state()).pending.tabId, [...h.tabs.keys()][0]);
    assert.equal(h.requests.length, 0);
  });
}

for (const interruption of ['foreign-pending', 'foreign-commit']) {
  test(`managed source tab rejects ${interruption} during its first load`, async () => {
    const h = await harness({ local: {
      'xingchi.accounts.v1': [{ accountId: '8504', identity: { id: '8504' }, enabled: false }],
      [tokenKey('8504')]: 'synthetic-token-8504',
    } });
    await h.state();
    const create = h.chrome.tabs.create;
    h.chrome.tabs.create = async (options) => {
      const created = await create(options); const tab = h.tabs.get(created.id);
      delete tab.url; tab.pendingUrl = options.url; tab.status = 'loading';
      const uncommitted = clone(tab);
      void tick().then(() => {
        tab.url = interruption === 'foreign-commit' ? 'https://example.invalid/kept' : options.url;
        tab.pendingUrl = 'https://example.invalid/kept';
        h.completeTab(tab.id);
      });
      return uncommitted;
    };
    const result = await h.send({ type: 'account:switch', accountId: '8504' });
    assert.equal(result.ok, false);
    assert.equal(h.actions.some((action) => action.startsWith('auth-')), false);
    assert.equal(h.chrome.storage.local.data['xingchi.source-owner.v1'], undefined);
    assert.equal(h.tabs.size, 1, 'A redirected tab is preserved rather than closed or adopted');
  });
}

test('managed source tab never adopts a manually opened source tab for add or switch', async () => {
  const h = await harness();
  const manual = await h.chrome.tabs.create({ url: 'https://xingchiapi.com/usage', active: true });
  await h.add(8204);
  const owned = [...h.tabs.values()].find((tab) => tab.id !== manual.id);
  owned.url = 'https://xingchiapi.com/dashboard';
  assert.equal((await h.send({ type: 'account:switch', accountId: '8204' })).ok, true);
  assert.equal(h.tabs.get(manual.id).url, 'https://xingchiapi.com/usage');
  assert.equal(h.tabs.get(manual.id).store.has('auth_token'), false, 'manual tab is never targeted for credential injection');
  assert.equal(h.tabs.get(owned.id).store.get('auth_token'), 'synthetic-token-8204');
  assert.equal(h.tabs.size, 2);
});

for (const type of ['account:switch', 'account:add', 'account:register']) {
  test(`managed source tab survives extension reload with an empty session for ${type}`, async () => {
    const h = await harness(); await h.add(8401); await h.add(8402);
    const owned = [...h.tabs.values()][0]; owned.url = 'https://xingchiapi.com/usage';
    const restored = await harness({ local: h.chrome.storage.local.data, session: {}, tabs: [...h.tabs.values()] });
    const result = await restored.send({ type, accountId: '8402', email: 'synthetic@example.invalid', password: 'synthetic-password' });
    assert.equal(result.ok, true);
    assert.equal(restored.tabs.size, 1, 'Reloading the extension must not orphan its live source tab');
    assert.ok(restored.injected.every((call) => call.target.tabId === owned.id));
    if (type === 'account:switch') {
      assert.equal(restored.tabs.get(owned.id).store.get('auth_token'), 'synthetic-token-8402');
      assert.equal(restored.tabs.get(owned.id).url, 'https://xingchiapi.com/usage');
    } else assert.equal((await restored.state()).pending.tabId, owned.id);
    assert.equal(restored.requests.length, 0, 'Restoring tab ownership must not call an account API');
  });
}

test('managed source tab migrates a trusted legacy session owner before a later extension reload', async () => {
  const local = { 'xingchi.accounts.v1': [{ accountId: '8403', identity: { id: '8403' }, enabled: false }], [tokenKey('8403')]: 'synthetic-token-8403' };
  const legacy = { id: 41, url: 'https://xingchiapi.com/usage', status: 'complete', store: new Map() };
  const migrated = await harness({ local, session: { 'xingchi.source-tab.v1': legacy.id }, tabs: [legacy] });
  assert.equal((await migrated.state()).accounts.length, 1);
  const restored = await harness({ local: migrated.chrome.storage.local.data, session: {}, tabs: [...migrated.tabs.values()] });
  assert.equal((await restored.send({ type: 'account:switch', accountId: '8403' })).ok, true);
  assert.equal(restored.tabs.size, 1);
  assert.equal(restored.tabs.get(legacy.id).store.get('auth_token'), 'synthetic-token-8403');
});

for (const marker of [null, 'synthetic-wrong-marker']) {
  test(`managed source tab rejects a reused tab ID with ${marker === null ? 'missing' : 'mismatched'} ownership proof`, async () => {
    const h = await harness(); await h.add(8404);
    const owned = [...h.tabs.values()][0];
    const owner = h.chrome.storage.local.data['xingchi.source-owner.v1'];
    assert.ok(owner && typeof owner.nonce === 'string', 'A durable record must be paired with per-tab ownership proof');
    const manual = { ...owned, store: new Map([['keepme', 'manual-value']]), sessionStore: new Map(marker === null ? [] : [['xingchi.bot-tab.v1', marker]]) };
    const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [manual] });
    assert.equal((await restored.send({ type: 'account:switch', accountId: '8404' })).ok, true);
    assert.equal(restored.tabs.size, 2, 'An unproved tab stays untouched while the bot creates its own');
    assert.deepEqual([...restored.tabs.get(owned.id).store], [['keepme', 'manual-value']]);
    assert.equal(restored.actions.some((action) => action.startsWith(`reload:${owned.id}`) || action.startsWith(`update:${owned.id}:`)), false);
  });
}

test('managed source tab checks ownership inside the same injection that installs credentials', async () => {
  const h = await harness(); await h.add(8405);
  const tab = [...h.tabs.values()][0]; tab.url = 'https://xingchiapi.com/dashboard';
  tab.store.set('auth_token', 'synthetic-existing-website-session');
  const original = h.chrome.scripting.executeScript;
  h.chrome.scripting.executeScript = async (call) => {
    if (call.args?.includes('synthetic-token-8405')) tab.sessionStore?.clear();
    return original(call);
  };
  const result = await h.send({ type: 'account:switch', accountId: '8405' });
  assert.equal(result.ok, false, 'Losing proof between worker validation and injection must fail closed');
  assert.equal(tab.store.get('auth_token'), 'synthetic-existing-website-session');
});

for (const type of ['account:switch', 'account:add', 'account:register']) {
  test(`managed source tab rejects a null proof after the final ownership await for ${type}`, async () => {
    const h = await harness(); await h.add(8408);
    const tab = [...h.tabs.values()][0]; tab.url = 'https://xingchiapi.com/dashboard';
    tab.store.set('auth_token', 'synthetic-existing-website-session');
    tab.store.set('refresh_token', 'synthetic-existing-website-refresh');
    const before = h.actions.length;
    const original = h.chrome.scripting.executeScript;
    let checks = 0; let retired = false;
    h.chrome.scripting.executeScript = async (call) => {
      const result = await original(call);
      if (call.func.toString().includes('sessionStorage.getItem(key) === value') && !call.func.toString().includes('setItem') && ++checks === 4) {
        // A navigation event can retire the owner after assertSourceTab resolves,
        // but before its caller resumes and constructs the mutation arguments.
        queueMicrotask(() => queueMicrotask(() => queueMicrotask(() => {
          retired = true;
          tab.sessionStore.clear();
          tab.pendingUrl = 'https://example.invalid/manual-navigation';
          for (const listener of [...h.chrome.tabs.onUpdated.listeners]) listener(tab.id, { status: 'loading' }, clone(tab));
        })));
      }
      return result;
    };
    const result = await h.send({ type, accountId: '8408', email: 'synthetic@example.invalid', password: 'synthetic-password' });
    assert.equal(retired, true, 'The event must land at the final ownership await');
    assert.equal(result.ok, false);
    assert.equal(h.actions.slice(before).some((action) => action.startsWith('auth-')), false, 'Null memory proof and a missing page marker must never authorize credential changes');
    assert.equal(tab.store.get('auth_token'), 'synthetic-existing-website-session');
    assert.equal(tab.store.get('refresh_token'), 'synthetic-existing-website-refresh');
    assert.equal(h.registerStarts.length, 0);
    assert.equal((await h.state()).pending, null);
  });
}

test('managed source tab drops durable ownership on browser startup before a copied tab can be reused', async () => {
  const h = await harness(); await h.add(8406);
  const owned = [...h.tabs.values()][0];
  const restored = await harness({ local: h.chrome.storage.local.data, tabs: [...h.tabs.values()] });
  await restored.emit(restored.chrome.runtime.onStartup);
  assert.equal((await restored.send({ type: 'account:switch', accountId: '8406' })).ok, true);
  assert.equal(restored.tabs.size, 2, 'Browser startup must discard IDs from the previous browser session');
  assert.equal(restored.tabs.get(owned.id).store.has('auth_token'), false);
});

test('managed source tab initial loading does not wake ticket automation while proving ownership', async () => {
  const token = 'synthetic-token-8407';
  const h = await harness({ deferTabLoad: true, local: {
    'xingchi.accounts.v1': [{ accountId: '8407', identity: { id: '8407' }, enabled: true, spinEnabled: true }], [tokenKey('8407')]: token,
  } });
  await h.state(); h.profiles.set(token, { id: 8407 });
  const adding = h.send({ type: 'account:add' });
  for (let n = 0; n < 30 && h.tabs.size === 0; n++) await tick();
  const tab = [...h.tabs.values()][0];
  h.completeTab(tab.id);
  assert.equal((await adding).ok, true);
  await h.idle();
  assert.equal(h.requests.length, 0, 'Internal tab preparation must not consume a ticket wake or run saved accounts');
});

test('managed source tab cannot revive released ownership from a late marker acknowledgement', async () => {
  const h = await harness(); await h.state();
  const gate = deferred(); let held = false;
  const original = h.chrome.scripting.executeScript;
  h.chrome.scripting.executeScript = async (call) => {
    const result = await original(call);
    if (call.func.toString().includes('sessionStorage.setItem(key, value)')) { held = true; await gate.promise; }
    return result;
  };
  const adding = h.send({ type: 'account:add' });
  for (let n = 0; n < 30 && !held; n++) await tick();
  assert.equal(held, true);
  const tab = [...h.tabs.values()][0];
  tab.url = 'https://example.invalid/kept';
  await h.emit(h.chrome.tabs.onUpdated, tab.id, { status: 'loading' }, clone(tab));
  tab.url = 'https://xingchiapi.com/login';
  await h.emit(h.chrome.tabs.onUpdated, tab.id, { status: 'loading' }, clone(tab));
  gate.resolve();
  assert.equal((await adding).ok, false);
  assert.equal(h.actions.some((action) => action.startsWith('auth-')), false);
  assert.equal(h.chrome.storage.local.data['xingchi.source-owner.v1'], undefined);
  assert.equal((await h.state()).pending, null);
});

test('managed source tab restores ownership after worker restart and replaces a missing tab', async () => {
  const h = await harness(); await h.add(8205);
  const owned = [...h.tabs.values()][0];
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  assert.equal((await restored.send({ type: 'account:add' })).ok, true);
  assert.equal((await restored.state()).pending.tabId, owned.id);
  assert.equal(restored.tabs.size, 1);
  restored.tabs.delete(owned.id);
  await restored.emit(restored.chrome.tabs.onRemoved, owned.id);
  assert.equal((await restored.send({ type: 'account:add' })).ok, true);
  assert.equal(restored.tabs.size, 1);
  assert.notEqual((await restored.state()).pending.tabId, owned.id);
});

test('managed source tab releases an off-origin tab without navigating or injecting into it', async () => {
  const h = await harness(); await h.add(8206);
  const old = [...h.tabs.values()][0]; old.url = 'https://example.invalid/kept';
  const before = h.injected.length;
  assert.equal((await h.send({ type: 'account:add' })).ok, true);
  assert.equal(old.url, 'https://example.invalid/kept');
  assert.ok(h.injected.slice(before).every((call) => call.target.tabId !== old.id));
  const replacement = (await h.state()).pending.tabId;
  assert.notEqual(replacement, old.id);
  assert.equal((await h.send({ type: 'account:add' })).ok, true);
  assert.equal((await h.state()).pending.tabId, replacement);
  assert.equal(h.tabs.size, 2, 'one abandoned user tab and one current bot tab');
});

test('managed source tab reuse clears the old candidate and rejects its stale nonce', async () => {
  const h = await harness(); await h.send({ type: 'account:add' });
  const first = h.chrome.storage.session.data['xingchi.pending.v1'];
  const tab = h.tabs.get(first.tabId); tab.token = 'synthetic-old-8207';
  h.profiles.set(tab.token, { id: 8207 });
  await h.send({ type: 'account:capture' });
  assert.equal((await h.send({ type: 'account:add' })).ok, true);
  const second = h.chrome.storage.session.data['xingchi.pending.v1'];
  assert.equal(second.tabId, first.tabId);
  assert.notEqual(second.nonce, first.nonce);
  assert.equal(second.accountId, null);
  assert.equal(Object.hasOwn(second, 'token'), false);
  const before = h.requests.length;
  await h.dispatch({ type: 'site:token-detected', token: 'synthetic-old-8207', nonce: first.nonce }, siteSender(h, tab.id));
  assert.equal(h.requests.length, before);
  assert.equal((await h.state()).pending.accountId, null);
});

test('managed source tab serializes switching against a preparing connection', async () => {
  const h = await harness(); await h.add(8208);
  const gate = deferred(); let held = false;
  const original = h.chrome.scripting.executeScript;
  h.chrome.scripting.executeScript = async (call) => { if (!held) { held = true; await gate.promise; } return original(call); };
  const adding = h.send({ type: 'account:add' });
  for (let n = 0; n < 30 && !held; n++) await tick();
  assert.equal(held, true);
  const switching = await h.send({ type: 'account:switch', accountId: '8208' });
  gate.resolve(); await adding;
  assert.equal(switching.ok, false);
  assert.equal(switching.error.code, 'BUSY');
  assert.equal(h.tabs.size, 1);
});

test('managed source tab registration progress must match its current nonce', async () => {
  const h = await harness();
  const start = { type: 'account:register', email: 'synthetic@example.invalid', password: 'synthetic-password' };
  await h.send(start);
  const old = h.chrome.storage.session.data['xingchi.pending.v1'];
  await h.send(start);
  const current = h.chrome.storage.session.data['xingchi.pending.v1'];
  const sender = siteSender(h, current.tabId);
  await h.dispatch({ type: 'register:progress', code: 'success', hasSession: true, nonce: old.nonce }, sender);
  assert.equal((await h.state()).register.code, 'opened');
  await h.dispatch({ type: 'register:progress', code: 'filled', nonce: current.nonce }, sender);
  assert.equal((await h.state()).register.code, 'filled');
  assert.equal(h.tabs.size, 1);
});

test('managed source tab capture waits for the replacement page to finish and rejects the retired document', async () => {
  const h = await harness(); await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()][0];
  const originalScript = h.chrome.scripting.executeScript;
  h.chrome.scripting.executeScript = async (call) => {
    await originalScript(call);
    return [{ result: true, documentId: tab.documentId || 'synthetic-old-document' }];
  };
  const originalReload = h.chrome.tabs.reload; let navigating = false; let navigations = 0;
  h.chrome.tabs.reload = async (id) => {
    if (++navigations === 1) return originalReload(id);
    navigating = true;
    // Chrome may resolve before status changes to loading; old complete is insufficient.
  };
  const adding = h.send({ type: 'account:add' });
  for (let n = 0; n < 30 && !navigating; n++) await tick();
  assert.equal(navigating, true);
  const stored = h.chrome.storage.session.data['xingchi.pending.v1'];
  assert.equal(stored.prepared, false);
  assert.equal(await h.send({ type: 'site:capture-check' }, { ...siteSender(h, tab.id), documentId: 'synthetic-old-document' }), null);
  tab.documentId = 'synthetic-new-login-document';
  await originalReload(tab.id);
  assert.equal((await adding).ok, true);
  const permit = await h.send({ type: 'site:capture-check' }, { ...siteSender(h, tab.id), documentId: 'synthetic-new-dashboard-document' });
  assert.equal(typeof permit?.nonce, 'string', 'A full login redirect may create another document');
  assert.equal(await h.send({ type: 'site:capture-check' }, { ...siteSender(h, tab.id), documentId: 'synthetic-old-document' }), null);
});

for (const corruption of ['missing-owner', 'different-owner', 'off-origin', 'closed']) {
  test(`managed source tab recovery rejects an orphan pending connection: ${corruption}`, async () => {
    const h = await harness(); await h.send({ type: 'account:add' });
    const session = clone(h.chrome.storage.session.data);
    const tab = [...h.tabs.values()][0];
    if (corruption === 'missing-owner') delete session['xingchi.source-tab.v1'];
    if (corruption === 'different-owner') session['xingchi.source-tab.v1'] = tab.id + 1;
    if (corruption === 'off-origin') tab.url = 'https://example.invalid/kept';
    const restored = await harness({ session, tabs: corruption === 'closed' ? [] : [...h.tabs.values()] });
    assert.equal((await restored.state()).pending, null);
    assert.equal(await restored.send({ type: 'site:capture-check' }, siteSender(restored, tab.id)), null);
    assert.equal(restored.chrome.storage.session.data['xingchi.pending.v1'], undefined);
  });
}

for (const interrupt of ['close', 'expire']) {
  test(`managed source tab registration cannot deliver credentials after ${interrupt} during navigation`, async () => {
    const h = await harness(); await h.send({ type: 'account:add' });
    const tab = [...h.tabs.values()][0];
    const originalUpdate = h.chrome.tabs.update; let waiting = false; let navigations = 0;
    h.chrome.tabs.update = async (id, options) => {
      if (options.url && ++navigations > 1) { waiting = true; return clone(tab); }
      return originalUpdate(id, options);
    };
    const registering = h.send({ type: 'account:register', email: 'synthetic@example.invalid', password: 'synthetic-password' });
    for (let n = 0; n < 30 && !waiting; n++) await tick();
    assert.equal(waiting, true);
    if (interrupt === 'close') {
      h.tabs.delete(tab.id);
      for (const listener of [...h.chrome.tabs.onRemoved.listeners]) listener(tab.id);
    } else {
      h.advance(11 * 60000);
      await h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.capture' });
      await originalUpdate(tab.id, { url: 'https://xingchiapi.com/register' });
    }
    assert.equal((await registering).ok, false);
    assert.equal(h.registerStarts.length, 0);
    assert.equal((await h.state()).pending, null);
  });
}

test('managed source tab switching retires a pending registration and keeps its tab', async () => {
  const h = await harness(); await h.add(8209);
  await h.send({ type: 'account:register', email: 'synthetic@example.invalid', password: 'synthetic-password' });
  const pending = h.chrome.storage.session.data['xingchi.pending.v1'];
  const tab = h.tabs.get(pending.tabId);
  const before = h.injected.length;
  assert.equal((await h.send({ type: 'account:switch', accountId: '8209' })).ok, true);
  assert.equal((await h.state()).pending, null);
  assert.equal((await h.state()).register, null);
  assert.equal(h.tabs.size, 1);
  assert.equal(tab.store.get('auth_token'), 'synthetic-token-8209');
  await h.dispatch({ type: 'register:progress', code: 'success', hasSession: true, nonce: pending.nonce }, siteSender(h, tab.id));
  assert.equal((await h.state()).register, null);
  assert.ok(h.injected.slice(before).every((call) => call.target.tabId === tab.id));
});

for (const type of ['account:add', 'account:register', 'account:switch']) {
  test(`managed source tab destroys the old registration document before mutating its session for ${type}`, async () => {
    const h = await harness(); await h.add(8210);
    await h.send({ type: 'account:register', email: 'synthetic@example.invalid', password: 'synthetic-password' });
    const before = h.actions.length;
    const result = await h.send({ type, accountId: '8210', email: 'synthetic@example.invalid', password: 'synthetic-password' });
    assert.equal(result.ok, true);
    const operations = h.actions.slice(before).filter((action) => action.startsWith('auth-') || action.startsWith('reload:') || action.includes(':https://xingchiapi.com/login'));
    assert.ok(operations[0]?.startsWith('reload:') || operations[0]?.includes(':https://xingchiapi.com/login'), 'Navigation must retire the helper before session cleanup or credential installation');
    assert.ok(operations.some((action) => action.startsWith('auth-')), 'The requested operation must actually update the website session');
  });
}

test('managed source tab repeated relogins keep the same clean login tab', async () => {
  const h = await harness(); await h.add(8211);
  h.profiles.delete('synthetic-token-8211');
  await h.send({ type: 'account:refresh', accountId: '8211' });
  const tab = [...h.tabs.values()][0];
  const manual = await h.chrome.tabs.create({ url: 'https://xingchiapi.com/usage' });
  for (let n = 0; n < 3; n++) {
    assert.equal((await h.send({ type: 'account:relogin', accountId: '8211' })).ok, true);
    assert.equal((await h.state()).pending.tabId, tab.id);
  }
  assert.equal(h.tabs.size, 2);
  assert.equal(h.tabs.get(manual.id).url, 'https://xingchiapi.com/usage');
  assert.equal(h.tabs.get(manual.id).store.size, 0);
});

for (const acknowledgement of [undefined, null, { ok: false }, { ok: 'true' }]) {
  test(`managed source tab registration rejects a missing positive helper acknowledgement: ${JSON.stringify(acknowledgement)}`, async () => {
    const h = await harness();
    h.chrome.tabs.sendMessage = async () => acknowledgement;
    assert.equal((await h.send({ type: 'account:register', email: 'synthetic@example.invalid', password: 'synthetic-password' })).ok, true);
    const state = await h.state();
    assert.equal(state.register.code, 'error');
    assert.equal(state.pending, null, 'A helper that rejected the intent must not leave capture permission open');
    assert.equal(h.tabs.size, 1);
  });
}

test('account capture verifies identity and confines credentials to the extension token store', async () => {
  const h = await harness();
  const account = await h.add(101, undefined, undefined, true);
  const state = await h.state();
  assert.equal(state.accounts[0].accountId, '101');
  assert.equal(state.accounts[0].enabled, true);
  assert.equal(state.accounts[0].identity.id, '101');
  assert.equal(h.requests.filter((request) => request.path === '/user/profile').length, 2);
  assert.equal(h.alarms.size, 1);
  assert.ok(h.chrome.storage.session.levels.some((level) => level.accessLevel === 'TRUSTED_CONTEXTS'));
  assert.equal(h.chrome.storage.local.data[tokenKey('101')], account.token);
  assert.ok(!JSON.stringify([state, h.broadcasts, withoutTokens(h.chrome.storage.local.data), h.chrome.storage.local.writes.map(withoutTokens), h.logs]).includes(account.token));
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes(account.token));
  assert.ok(!JSON.stringify(withoutTokens(h.chrome.storage.local.data)).includes('dashboard'));
  assert.ok(h.broadcasts.some((message) => message.type === 'state:changed'));
});

test('account setup works when the browser has no local storage access-level API', async () => {
  const h = await harness({ localAccessLevel: false });
  const account = await h.add(107);
  assert.equal((await h.state()).accounts[0].status, 'ready');
  assert.deepEqual(h.chrome.storage.session.levels, [{ accessLevel: 'TRUSTED_CONTEXTS' }]);
  assert.equal(h.chrome.storage.local.data[tokenKey('107')], account.token);
  assert.ok(!JSON.stringify(withoutTokens(h.chrome.storage.local.data)).includes(account.token));
});

test('missing session storage protection prevents account setup', async () => {
  const h = await harness({ sessionAccessLevel: false });
  const result = await h.send({ type: 'account:add' });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'STORAGE_UNAVAILABLE');
  assert.equal(h.tabs.size, 0);
  assert.equal(h.requests.length, 0);
});

test('adding an account logs out the previous session after the login tab loads, then reloads', async () => {
  const h = await harness();
  const create = h.chrome.tabs.create;
  h.chrome.tabs.create = async (options) => {
    const created = await create(options);
    h.tabs.get(created.id).store = new Map([['auth_token', 'synthetic-old-session'], ['keepme', 'value']]);
    return created;
  };
  const result = await h.send({ type: 'account:add' });
  assert.equal(result.ok, true);
  const tab = [...h.tabs.values()].at(-1);
  assert.equal(tab.url, 'https://xingchiapi.com/login');
  assert.equal(tab.store.has('auth_token'), false);
  assert.equal(tab.store.get('keepme'), 'value', 'Cleanup must retain unrelated local storage');
  const operations = h.actions.filter((action) => action.startsWith('auth-') || action.startsWith('reload:'));
  assert.deepEqual(operations, [`auth-clear:${tab.id}`, `auth-clear:${tab.id}`, `reload:${tab.id}`]);
  assert.ok(h.injected.every((call) => call.target.tabId === tab.id));
});

test('adding an account waits for the login tab to load before injecting and reloading', async () => {
  const h = await harness({ deferTabLoad: true });
  const flush = async () => { for (let index = 0; index < 20; index += 1) { await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); } };
  const pending = h.send({ type: 'account:add' });
  await flush();
  const tab = [...h.tabs.values()].at(-1);
  assert.equal(tab.url, 'https://xingchiapi.com/login');
  assert.equal(tab.status, 'loading');
  // Chưa inject/reload trong khi trang còn đang load.
  assert.deepEqual(h.actions, []);
  h.completeTab(tab.id);
  const result = await pending;
  assert.equal(result.ok, true);
  // Read-only marker checks may run too; the auth cleanup must still precede reload.
  const operations = h.actions.filter((action) => action.startsWith('auth-') || action.startsWith('reload:'));
  assert.deepEqual(operations, [`auth-clear:${tab.id}`, `auth-clear:${tab.id}`, `reload:${tab.id}`]);
});

test('confirmation stores a display label separately from the verified id and duplicate ids reconnect in place', async () => {
  const h = await harness();
  await h.add(102, undefined, undefined, true);
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-reauth-102';
  h.profiles.set(tab.token, { id: 102, username: 'Synthetic renamed user' });
  await h.send({ type: 'account:capture' });
  const result = await h.send({ type: 'account:confirm', accountId: '102', label: 'Work account' });
  assert.equal(result.state.accounts.length, 1);
  assert.equal(result.state.accounts[0].label, 'Work account');
  assert.equal(result.state.accounts[0].identity.id, '102');
  assert.equal(result.state.accounts[0].enabled, true);
  assert.equal(h.chrome.storage.local.data[tokenKey('102')], 'synthetic-reauth-102');
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes('synthetic-reauth-102'));
});

test('labels are limited to 80 characters and restored independently of the verified account id, and a browser restart keeps the session', async () => {
  const h = await harness();
  const account = await h.add(103, 'synthetic-token-103', '  ' + 'N'.repeat(100) + '  ');
  const saved = h.chrome.storage.local.data['xingchi.accounts.v1'][0];
  assert.equal(saved.label, 'N'.repeat(80));
  assert.equal(saved.accountId, '103');
  assert.equal(saved.identity.id, '103');
  const resumed = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  const state = await resumed.state();
  assert.equal(state.accounts[0].label, 'N'.repeat(80));
  assert.equal(state.accounts[0].accountId, '103');
  assert.equal(state.accounts[0].identity.id, '103');
  assert.equal(state.accounts[0].status, 'ready');
  assert.equal(resumed.requests.length, 0);
  // The session area is cleared by the browser, so the token must now live in extension storage.
  const restarted = await harness({ local: h.chrome.storage.local.data });
  const restartedState = await restarted.state();
  assert.equal(restartedState.accounts[0].label, 'N'.repeat(80));
  assert.equal(restartedState.accounts[0].status, 'ready');
  assert.equal(restarted.requests.length, 0);
  assert.equal(restarted.chrome.storage.local.data[tokenKey('103')], account.token);
  assert.ok(!JSON.stringify([saved, state, restartedState]).includes(account.token));
  assert.ok(!JSON.stringify(restarted.chrome.storage.session.data).includes(account.token));
});

test('worker recovery migrates a verified token from the session area once and prefers the durable copy', async () => {
  const h = await harness();
  const account = await h.add(1101);
  const metadata = h.chrome.storage.local.data['xingchi.accounts.v1'];
  // Previous build: account metadata plus a session-scoped token, no durable token.
  const previousSession = { ...h.chrome.storage.session.data, [tokenKey('1101')]: account.token };
  const migrated = await harness({ local: { 'xingchi.accounts.v1': metadata }, session: previousSession });
  const state = await migrated.state();
  assert.equal(state.accounts[0].status, 'ready');
  assert.equal(migrated.requests.length, 0);
  assert.equal(migrated.chrome.storage.local.data[tokenKey('1101')], account.token);
  assert.ok(!JSON.stringify(migrated.chrome.storage.session.data).includes(account.token));

  // A newer durable copy must not be overwritten by a stale session token.
  const stale = 'synthetic-stale-session-token';
  migrated.chrome.storage.session.data[tokenKey('1101')] = stale;
  const again = await harness({ local: migrated.chrome.storage.local.data, session: migrated.chrome.storage.session.data });
  assert.equal((await again.state()).accounts[0].status, 'ready');
  assert.equal(again.chrome.storage.local.data[tokenKey('1101')], account.token);
  assert.ok(!JSON.stringify(again.chrome.storage.session.data).includes(stale));
});

test('duplicate display labels never merge accounts or select credentials', async () => {
  const h = await harness();
  const first = await h.add(104, 'synthetic-token-104', '105');
  await h.add(105, 'synthetic-token-105', '105');
  const state = await h.state();
  assert.deepEqual(state.accounts.map(({ accountId, label }) => ({ accountId, label })), [
    { accountId: '104', label: '105' }, { accountId: '105', label: '105' },
  ]);
  await h.enable(first.id); h.requests.length = 0;
  await h.send({ type: 'checkin:run', accountId: first.id });
  assert.ok(h.requests.length > 0);
  assert.ok(h.requests.every((request) => request.token === first.token));
});

test('confirmation rejects a non-text label and redacts credentials from a valid label', async () => {
  const h = await harness();
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-label-secret';
  h.profiles.set(tab.token, { id: 106, username: 'Synthetic label user' });
  await h.send({ type: 'account:capture' });
  h.requests.length = 0;
  const rejected = await h.send({ type: 'account:confirm', accountId: '106', label: { id: '106' } });
  assert.equal(rejected.ok, false);
  assert.equal(rejected.error.code, 'INVALID_MESSAGE');
  assert.equal(h.requests.length, 0);
  const confirmed = await h.send({ type: 'account:confirm', accountId: '106', label: 'Note: ' + tab.token });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.state.accounts[0].label, 'Note: [ẩn]');
  assert.equal(h.chrome.storage.local.data[tokenKey('106')], tab.token);
  assert.ok(!JSON.stringify([confirmed, h.broadcasts, withoutTokens(h.chrome.storage.local.data)]).includes(tab.token));
});

test('capture is restricted to the pending login tab and confirmation rechecks the bound profile id', async () => {
  const h = await harness();
  assert.equal((await h.send({ type: 'account:capture' })).ok, false);
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-capture';
  h.profiles.set(tab.token, { id: 201, username: 'First synthetic identity' });
  tab.url = 'https://unrelated.example.invalid/login';
  assert.equal((await h.send({ type: 'account:capture' })).ok, false);
  assert.equal(h.requests.length, 0);
  tab.url = 'https://xingchiapi.com/dashboard';
  assert.equal((await h.send({ type: 'account:capture' })).ok, true);
  assert.equal((await h.send({ type: 'account:confirm', accountId: '202' })).ok, false);
  h.profiles.set(tab.token, { id: 202, username: 'Switched synthetic identity' });
  assert.equal((await h.send({ type: 'account:confirm', accountId: '201' })).ok, false);
  assert.equal((await h.state()).accounts.length, 0);
});

test('two account ids stay isolated when the website switches account during a run', async () => {
  const gate = deferred();
  let hold = false;
  const h = await harness({ route: async (request) => {
    if (hold && request.path === '/user/checkin' && request.method === 'GET' && request.token === 'synthetic-token-301') {
      await gate.promise;
    }
  } });
  const first = await h.add(301, undefined, undefined, false);
  const second = await h.add(302, undefined, undefined, false);
  await h.enable(first.id); await h.enable(second.id);
  h.requests.length = 0;
  hold = true;
  await h.send({ type: 'queue:start' });
  await tick();
  first.tab.token = second.token;
  second.tab.token = first.token;
  gate.resolve();
  const state = await h.idle();
  const posts = h.requests.filter((request) => request.method === 'POST');
  assert.deepEqual(posts.map((request) => request.token), [first.token, second.token]);
  const firstEnd = Math.max(...h.requests.filter((request) => request.token === first.token).map((request) => request.at));
  const secondStart = Math.min(...h.requests.filter((request) => request.token === second.token).map((request) => request.at));
  assert.ok(secondStart - firstEnd >= 2000, 'Wait at least two seconds between account operations');
  assert.deepEqual(state.accounts.map((account) => account.dashboard.checkin.claimed_today), [true, true]);
});

test('overlapping queue and per-account runs do not duplicate a check-in', async () => {
  const gate = deferred();
  let hold = false;
  const h = await harness({ route: async (request) => {
    if (hold && request.path === '/user/checkin' && request.method === 'GET') await gate.promise;
  } });
  await h.add(401); await h.enable('401');
  h.requests.length = 0; hold = true;
  await Promise.all([h.send({ type: 'queue:start' }), h.send({ type: 'queue:start' })]);
  const manual = h.send({ type: 'checkin:run', accountId: '401' });
  await tick(); gate.resolve(); await manual; await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
});

test('401 expires only the affected account, clears its token and lets the next account run', async () => {
  const h = await harness();
  const first = await h.add(501); const second = await h.add(502);
  await h.enable(first.id); await h.enable(second.id);
  h.profiles.delete(first.token); h.requests.length = 0;
  await h.send({ type: 'queue:start' });
  const state = await h.idle();
  assert.equal(state.accounts.find((account) => account.accountId === first.id).status, 'expired');
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes(first.token));
  assert.ok(!JSON.stringify(h.chrome.storage.local.data).includes(first.token));
  assert.deepEqual(h.requests.filter((request) => request.method === 'POST').map((request) => request.token), [second.token]);
});

test('already claimed, unknown claim state and disabled accounts never cause POST', async () => {
  const h = await harness({ route: (request) => request.path === '/user/checkin' && request.token === 'synthetic-token-602' ? response({ enabled: true }) : undefined });
  await h.add(601); await h.add(602); await h.add(603);
  await h.enable('601'); await h.enable('602');
  h.claimed.set('synthetic-token-601', true); h.requests.length = 0;
  await h.send({ type: 'queue:start' }); await h.idle();
  await h.send({ type: 'checkin:run', accountId: '603' });
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
  assert.ok(!h.requests.some((request) => request.token === 'synthetic-token-603'));
});

for (const action of ['account:remove', 'account:toggle', 'queue:stop']) {
  test(`${action} prevents a future queued account and in-flight GET cannot be followed by POST after stop`, async () => {
    const gate = deferred();
    let hold = false;
    const h = await harness({ route: async (request) => {
      if (hold && request.path === '/user/checkin' && request.method === 'GET' && request.token === 'synthetic-token-701') await gate.promise;
    } });
    await h.add(701); await h.add(702); await h.enable('701'); await h.enable('702');
    h.requests.length = 0; hold = true;
    await h.send({ type: 'queue:start' }); await tick();
    await h.send({ type: action, accountId: '702', enabled: false });
    const stopping = await h.state();
    gate.resolve(); const stopped = await h.idle();
    assert.ok(!h.requests.some((request) => request.token === 'synthetic-token-702'));
    if (action === 'queue:stop') {
      assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
      assert.equal(stopping.queue.stopRequested, true);
      assert.equal(stopping.queue.stopping, true);
      assert.equal(stopped.queue.stopping, false);
    }
    if (action === 'account:remove') assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes('synthetic-token-702'));
  });
}

test('identity mismatch during a job prevents all mutations and invalidates that session', async () => {
  const h = await harness();
  const account = await h.add(801); await h.enable(account.id);
  h.profiles.set(account.token, { id: 999, username: 'Different synthetic identity' });
  h.requests.length = 0;
  await h.send({ type: 'checkin:run', accountId: account.id });
  const state = await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
  assert.equal(state.accounts[0].status, 'identity-mismatch');
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes(account.token));
});

test('dashboard refresh only reads the allowed endpoints and public state omits nested secret fields', async () => {
  const h = await harness();
  const account = await h.add(901);
  h.requests.length = 0;
  assert.equal((await h.send({ type: 'account:refresh', accountId: account.id })).ok, true);
  assert.deepEqual(h.requests.map((request) => request.path), [
    '/user/profile', '/user/checkin', '/user/welfare', '/user/dedicated-balance',
    '/usage/stats?period=today', '/lottery', '/lottery/blind-box',
  ]);
  assert.ok(h.requests.every((request) => request.method === 'GET'));
  const state = await h.state();
  assert.equal(state.accounts[0].dashboard.usage.total_requests, 4);
  assert.equal(state.accounts[0].dashboard.dedicated.balance, 8);
  assert.deepEqual(state.accounts[0].dashboard.dedicatedBalance, {
    enabled: true, balance: 8, week_end: '2026-11-29T16:00:00Z', spend_groups: ['Synthetic group'],
    groups: [{ group_id: 5, group_name: 'Synthetic group', per: 15000, amount: 5000, next_at: 14300, spent: 700, granted: 5000 }],
  });
  assert.deepEqual(state.accounts[0].dashboard.lottery, {
    enabled: true, available_tickets: 2, available_blind_boxes: 1, daily_limit: 10,
    draws_today: 3, remaining_today: 7, consume_per_ticket: 100, consumed_toward_next: 40,
  });
  assert.deepEqual(state.accounts[0].dashboard.blindBox, { enabled: true, available: 1 });
  assert.equal(state.accounts[0].dashboard.checkin.amount, 300);
  assert.deepEqual(state.accounts[0].dashboard.welfare.rebate, {
    enabled: true, spent: 700, rebated: 300, next_spend: 1200, next_rebate: 600, tiers: [{ spend: 600, rebate: 300 }],
  });
  const publicData = JSON.stringify([state, h.broadcasts, withoutTokens(h.chrome.storage.local.data), h.chrome.storage.local.writes.map(withoutTokens), h.logs]);
  for (const secret of [account.token, 'server-echo-secret', 'nested-secret', 'never-public']) assert.ok(!publicData.includes(secret));
  assert.equal(h.chrome.storage.local.data[tokenKey(account.id)], account.token, 'The credential stays in its own dedicated key');
});

test('management requests mark user UI and use the browser timezone for today usage like the live client', async () => {
  const h = await harness();
  const account = await h.add(904);
  h.requests.length = 0;
  await h.send({ type: 'account:refresh', accountId: account.id });
  const usage = h.requests.find((entry) => entry.path === '/usage/stats?period=today');
  assert.ok(usage.timezone && typeof usage.timezone === 'string', 'Today must have an explicit timezone, not silently use the server day');
  assert.ok(h.requests.every((entry) => entry.headers['X-User-UI-Request'] === '1'));
  await h.enable(account.id);
  await h.send({ type: 'checkin:run', accountId: account.id });
  assert.ok(h.requests.some((entry) => entry.method === 'POST' && entry.headers['Content-Type'] === 'application/json'));
});

test('stop cancels an individual check-in before its final POST and reports that work as stopping', async () => {
  const gate = deferred();
  const h = await harness({ route: async (request, { options }) => {
    if (request.path === '/user/checkin' && request.method === 'GET') {
      await gate.promise;
      if (options.signal.aborted) throw new Error('aborted');
    }
  } });
  const account = await h.add(905);
  await h.enable(account.id);
  h.requests.length = 0;
  const running = h.send({ type: 'checkin:run', accountId: account.id });
  await tick();
  const beforeStop = await h.state();
  assert.equal(beforeStop.accounts[0].busy, true);
  assert.equal((await h.send({ type: 'queue:stop' })).ok, true);
  assert.equal((await h.state()).queue.stopping, true);
  gate.resolve();
  await running;
  await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
  assert.equal((await h.state()).queue.stopping, false);
});

test('failed explicit session capture gives the user an actionable no-session status', async () => {
  const h = await harness();
  await h.send({ type: 'account:add' });
  const result = await h.send({ type: 'account:capture' });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'NO_TOKEN');
});

test('all filtered dashboard sections survive worker recovery without another network request', async () => {
  const h = await harness();
  const account = await h.add(902);
  await h.send({ type: 'account:refresh', accountId: account.id });
  const before = (await h.state()).accounts[0].dashboard;
  const resumed = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  const after = (await resumed.state()).accounts[0].dashboard;
  for (const section of ['profile', 'usage', 'dedicatedBalance', 'dedicated', 'checkin', 'welfare', 'lottery', 'blindBox', 'errors']) {
    assert.deepEqual(after[section], before[section], `Restore ${section} without losing filtered data`);
    assert.notEqual(after[section], undefined);
  }
  assert.equal(resumed.requests.length, 0);
});

for (const section of ['dedicated', 'dedicatedBalance']) {
  test(`worker recovery accepts ${section} storage and sanitizes saved errors using known codes`, async () => {
    const h = await harness();
    const account = await h.add(903);
    delete h.chrome.storage.local.data['xingchi.accounts.v1'][0].balance; // Legacy metadata has no durable balance.
    const session = clone(h.chrome.storage.session.data);
    session['xingchi.runtime.v1'][0].dashboard = {
      profile: { balance: 5, token: 'unsafe-restored-secret' },
      usage: { total_requests: 7 },
      [section]: { enabled: true, balance: 9, spend_groups: ['Synthetic group ' + account.token], groups: [{ per: 100, next_at: 60, granted: 2 }] },
      blindBox: null,
      errors: {
        blindBox: { code: 'RATE_LIMITED', message: 'unsafe-restored-secret' },
        [section]: { code: 'UNKNOWN_' + account.token, message: 'unsafe-restored-secret' },
        token: { code: 'TIMEOUT', message: 'unsafe-restored-secret' },
      },
      token: 'unsafe-restored-secret',
    };
    const resumed = await harness({ local: h.chrome.storage.local.data, session });
    const state = await resumed.state();
    const dashboard = state.accounts[0].dashboard;
    assert.deepEqual(dashboard.profile, { balance: 5 });
    assert.deepEqual(dashboard.usage, { total_requests: 7 });
    assert.deepEqual(dashboard.dedicatedBalance, {
      enabled: true, balance: 9, spend_groups: ['Synthetic group [ẩn]'], groups: [{ per: 100, next_at: 60, granted: 2 }],
    });
    assert.deepEqual(dashboard.dedicated, dashboard.dedicatedBalance);
    assert.equal(dashboard.blindBox, null);
    assert.equal(dashboard.errors.blindBox.code, 'RATE_LIMITED');
    assert.equal(dashboard.errors.dedicatedBalance.code, 'REQUEST_FAILED');
    assert.equal(dashboard.errors.dedicated.code, 'REQUEST_FAILED');
    assert.ok(!('token' in dashboard.errors));
    const publicData = JSON.stringify([state, resumed.broadcasts, resumed.logs]);
    for (const secret of [account.token, 'unsafe-restored-secret']) assert.ok(!publicData.includes(secret));
    assert.equal(resumed.requests.length, 0);
  });
}

test('server-disabled check-in is read without claiming even when the account has opted in', async () => {
  const h = await harness({ route: (request) => request.path === '/user/checkin' ? response({ enabled: false, claimed_today: false }) : undefined });
  await h.add(1201); await h.enable('1201'); h.requests.length = 0;
  await h.send({ type: 'checkin:run', accountId: '1201' });
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
  assert.equal((await h.state()).accounts[0].lastResult.kind, 'disabled');
});

test('a server-disabled queued account makes no POST and the queue continues to the next account', async () => {
  const h = await harness({ route: (request) => request.path === '/user/checkin' && request.token === 'synthetic-token-1206'
    ? response({ enabled: false, claimed_today: false }) : undefined });
  await h.add(1206); await h.add(1207); await h.enable('1206'); await h.enable('1207');
  h.requests.length = 0;
  await h.send({ type: 'queue:start' });
  const state = await h.idle();
  assert.deepEqual(h.requests.filter((request) => request.method === 'POST').map((request) => request.token), ['synthetic-token-1207']);
  assert.equal(state.accounts[0].lastResult.kind, 'disabled');
  assert.equal(state.accounts[0].dashboard.checkin.enabled, false);
  assert.equal(state.accounts[1].lastResult.kind, 'claimed');
  assert.equal(state.queue.completed, 2);
});

for (const envelope of ['top-level', 'nested']) {
  test(`already-claimed reason from ${envelope} error envelope triggers GET confirmation, never a second POST`, async () => {
    let posts = 0;
    const h = await harness({ route: (request) => {
      if (request.path !== '/user/checkin') return;
      if (request.method === 'POST') {
        posts++;
        return { ok: false, status: 400, async json() { return envelope === 'top-level'
          ? { code: 400, reason: 'CHECKIN_ALREADY_CLAIMED', message: 'unsafe token echo' }
          : { code: 400, data: { reason: 'CHECKIN_ALREADY_CLAIMED' } }; } };
      }
      return response({ enabled: true, claimed_today: posts > 0 });
    } });
    await h.add(1202); await h.enable('1202');
    await h.send({ type: 'checkin:run', accountId: '1202' });
    const state = await h.state();
    assert.equal(posts, 1);
    assert.equal(state.accounts[0].dashboard.checkin.claimed_today, true);
    assert.equal(state.accounts[0].lastResult.kind, 'already-claimed');
    assert.equal(state.accounts[0].error, null);
  });
}

test('uncertain POST never retries and a later run first rereads status', async () => {
  let posts = 0;
  const h = await harness({ route: (request) => {
    if (request.path !== '/user/checkin') return;
    if (request.method === 'POST') { posts++; throw new Error('Network failed; synthetic-token-1203 must not leak'); }
    return response({ enabled: true, claimed_today: posts > 0 });
  } });
  await h.add(1203); await h.enable('1203'); h.requests.length = 0;
  await h.send({ type: 'checkin:run', accountId: '1203' });
  assert.equal(posts, 1);
  await h.send({ type: 'checkin:run', accountId: '1203' });
  assert.equal(posts, 1);
  assert.equal((await h.state()).accounts[0].dashboard.checkin.claimed_today, true);
  assert.ok(!JSON.stringify(h.broadcasts).includes('synthetic-token-1203'));
});

test('refresh and check-in share the account lock without swallowing the requested check-in', async () => {
  const gate = deferred();
  const h = await harness({ route: async (request) => { if (request.path === '/user/welfare') await gate.promise; } });
  await h.add(1204); await h.enable('1204');
  const refresh = h.send({ type: 'account:refresh', accountId: '1204' });
  await tick();
  const claim = h.send({ type: 'checkin:run', accountId: '1204' });
  gate.resolve();
  await Promise.all([refresh, claim]); await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
});

test('a failed recapture clears the previous candidate so it cannot be confirmed accidentally', async () => {
  const h = await harness();
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-candidate-token'; h.profiles.set(tab.token, { id: 1205, username: 'Candidate' });
  await h.send({ type: 'account:capture' });
  tab.token = null;
  assert.equal((await h.send({ type: 'account:capture' })).ok, false);
  assert.equal((await h.state()).pending.accountId, null);
  assert.equal((await h.send({ type: 'account:confirm', accountId: '1205' })).ok, false);
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes('synthetic-candidate-token'));
});

test('service worker restart restores sanitized dashboard data but never reruns a queued mutation', async () => {
  const h = await harness();
  await h.add(1210); await h.enable('1210');
  await h.send({ type: 'account:refresh', accountId: '1210' });
  const restarted = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  const state = await restarted.state();
  assert.equal(state.accounts[0].status, 'ready');
  assert.equal(state.accounts[0].dashboard.profile.balance, 10);
  assert.equal(state.accounts[0].dashboard.usage.actual_cost, 0.1);
  assert.equal(state.accounts[0].dashboard.dedicated.balance, 8);
  assert.equal(state.accounts[0].dashboard.blindBox.available, 1);
  assert.ok(state.accounts[0].lastCheckedAt);
  assert.equal(state.queue.running, false);
  assert.equal(restarted.requests.length, 0);
});

for (const restartEvent of ['onInstalled', 'onStartup']) {
  test(`balances survive ${restartEvent} with an empty session while completed accounts stay idle`, async () => {
    const original = await harness();
    for (const [id, balance] of [[2601, 12.5], [2602, 0], [2603, 47]]) {
      const account = await original.add(id, undefined, undefined, true);
      original.profiles.get(account.token).balance = balance;
      original.claimed.set(account.token, true);
      original.lottery.set(account.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
    }
    await original.send({ type: 'automation:wake' });
    const before = await original.idle();
    assert.equal(original.requests.filter((request) => request.method === 'POST').length, 0);
    const restored = await harness({ local: original.chrome.storage.local.data, initialTime: '2026-11-27T09:10:00Z' });
    await restored.emit(restored.chrome.runtime[restartEvent]);
    const after = await restored.state();
    assert.deepEqual(after.accounts.map((account) => [account.accountId, account.dashboard?.profile?.balance]),
      [['2601', 12.5], ['2602', 0], ['2603', 47]], 'Each account keeps its own last known balance, including zero');
    assert.deepEqual(after.accounts.map((account) => account.lastCheckedAt), before.accounts.map((account) => account.lastCheckedAt));
    assert.equal(restored.requests.length, 0, 'Restoring balances must not fetch profiles or restart completed work');
    assert.ok(after.accounts.every((account) => !account.busy && account.dashboard.checkin.claimed_today));
  });
}

test('a legacy session balance is migrated before a later reload clears the session', async () => {
  const original = await harness();
  await original.add(2604);
  await original.send({ type: 'account:refresh', accountId: '2604' });
  const local = clone(original.chrome.storage.local.data);
  delete local['xingchi.accounts.v1'][0].balance;
  const first = await harness({ local, session: original.chrome.storage.session.data });
  assert.equal((await first.state()).accounts[0].dashboard.profile.balance, 10);
  const second = await harness({ local: first.chrome.storage.local.data });
  assert.equal((await second.state()).accounts[0].dashboard?.profile?.balance, 10);
  assert.equal(first.requests.length + second.requests.length, 0);
});

test('legacy malformed session balances become unknown before being migrated', async () => {
  const original = await harness();
  await original.add(2611);
  const local = clone(original.chrome.storage.local.data);
  delete local['xingchi.accounts.v1'][0].balance;
  for (const invalid of [true, { balance: 7, token: 'synthetic-legacy-balance-secret' }, [7], '10']) {
    const session = clone(original.chrome.storage.session.data);
    session['xingchi.runtime.v1'][0].dashboard = { profile: { balance: invalid } };
    const restored = await harness({ local, session });
    const after = (await restored.state()).accounts[0];
    assert.equal(after.dashboard?.profile?.balance ?? null, null);
    assert.equal(restored.chrome.storage.local.data['xingchi.accounts.v1'][0].balance, null);
    assert.ok(!JSON.stringify([after, withoutTokens(restored.chrome.storage.local.data)]).includes('synthetic-legacy-balance-secret'));
    assert.equal(restored.requests.length, 0);
  }
});

test('a newer durable balance overrides an older session balance after reload', async () => {
  const original = await harness();
  const account = await original.add(2605);
  await original.send({ type: 'account:refresh', accountId: account.id });
  const staleSession = clone(original.chrome.storage.session.data);
  original.profiles.get(account.token).balance = 0;
  original.advance(300000);
  await original.send({ type: 'account:refresh', accountId: account.id });
  const restored = await harness({ local: original.chrome.storage.local.data, session: staleSession });
  const after = (await restored.state()).accounts[0];
  assert.equal(after.dashboard.profile.balance, 0);
  assert.equal(after.lastCheckedAt, '2026-11-27T09:05:00.000Z');
  assert.equal(restored.requests.length, 0);
});

test('session expiry clears a saved balance and an older session snapshot cannot revive it', async () => {
  const original = await harness();
  const account = await original.add(2606);
  await original.send({ type: 'account:refresh', accountId: account.id });
  const staleSession = clone(original.chrome.storage.session.data);
  original.profiles.delete(account.token);
  assert.equal((await original.send({ type: 'account:refresh', accountId: account.id })).ok, false);
  const restored = await harness({ local: original.chrome.storage.local.data, session: staleSession });
  const after = (await restored.state()).accounts[0];
  assert.equal(after.status, 'needs-login');
  assert.equal(after.dashboard?.profile?.balance ?? null, null);
  assert.equal(restored.requests.length, 0);
});

test('invalid durable balances stay unknown and are cleaned instead of reviving old session values', async () => {
  const original = await harness();
  await original.add(2607);
  await original.send({ type: 'account:refresh', accountId: '2607' });
  for (const invalid of ['synthetic-invalid-balance', true, { token: 'synthetic-invalid-balance' }, NaN, Infinity, -Infinity, null]) {
    const local = clone(original.chrome.storage.local.data);
    local['xingchi.accounts.v1'][0].balance = invalid;
    const restored = await harness({ local, session: original.chrome.storage.session.data });
    const after = (await restored.state()).accounts[0];
    assert.equal(after.dashboard?.profile?.balance ?? null, null);
    assert.equal(restored.chrome.storage.local.data['xingchi.accounts.v1'][0].balance, null);
    assert.ok(!JSON.stringify([after, withoutTokens(restored.chrome.storage.local.data)]).includes('synthetic-invalid-balance'));
    assert.equal(restored.requests.length, 0);
  }
});

test('a failed refresh keeps the last known balance across a reload without retrying the API', async () => {
  let offline = false;
  const original = await harness({ route: (request) => { if (offline && request.path === '/user/profile') throw new Error('Offline'); } });
  await original.add(2608);
  await original.send({ type: 'account:refresh', accountId: '2608' });
  offline = true;
  assert.equal((await original.send({ type: 'account:refresh', accountId: '2608' })).ok, false);
  const restored = await harness({ local: original.chrome.storage.local.data });
  const after = (await restored.state()).accounts[0];
  assert.equal(after.dashboard?.profile?.balance, 10);
  assert.equal(after.lastCheckedAt, '2026-11-27T09:00:00.000Z');
  assert.equal(restored.requests.length, 0);
});

test('an account without a balance reading stays unknown after reload rather than becoming zero', async () => {
  const original = await harness();
  await original.add(2609);
  const restored = await harness({ local: original.chrome.storage.local.data });
  const after = (await restored.state()).accounts[0];
  assert.equal(after.dashboard?.profile?.balance ?? null, null);
  assert.equal(after.lastCheckedAt, null);
  assert.equal(restored.requests.length, 0);
});

test('removing an account also removes its saved balance despite an older session snapshot', async () => {
  const original = await harness();
  await original.add(2610);
  await original.send({ type: 'account:refresh', accountId: '2610' });
  const staleSession = clone(original.chrome.storage.session.data);
  await original.send({ type: 'account:remove', accountId: '2610' });
  const restored = await harness({ local: original.chrome.storage.local.data, session: staleSession });
  assert.deepEqual((await restored.state()).accounts, []);
  assert.deepEqual(restored.chrome.storage.local.data['xingchi.accounts.v1'], []);
  assert.equal(restored.requests.length, 0);
});

for (const restartEvent of ['onInstalled', 'onStartup']) {
  test(`${restartEvent} keeps the last checked time after session storage is cleared`, async () => {
    const original = await harness();
    await original.add(2501);
    await original.send({ type: 'account:refresh', accountId: '2501' });
    const before = (await original.state()).accounts[0].lastCheckedAt;
    assert.equal(before, '2026-11-27T09:00:00.000Z');
    await original.send({ type: 'history:clear' });
    const h = await harness({ local: original.chrome.storage.local.data, initialTime: '2026-11-27T09:10:00Z' });
    await h.emit(h.chrome.runtime[restartEvent]);
    assert.equal((await h.state()).accounts[0].lastCheckedAt, before,
      'Reload must retain the actual earlier check time even without the journal or volatile snapshot');
    assert.equal(h.requests.length, 0, 'Restoring a displayed timestamp must not call upstream');
  });
}

test('a legacy session check time is saved before a second reload loses the session', async () => {
  const original = await harness();
  await original.add(2502);
  await original.send({ type: 'account:refresh', accountId: '2502' });
  await original.send({ type: 'history:clear' });
  const local = clone(original.chrome.storage.local.data);
  delete local['xingchi.accounts.v1'][0].lastCheckedAt;
  const first = await harness({ local, session: original.chrome.storage.session.data });
  assert.equal((await first.state()).accounts[0].lastCheckedAt, '2026-11-27T09:00:00.000Z');
  const second = await harness({ local: first.chrome.storage.local.data });
  assert.equal((await second.state()).accounts[0].lastCheckedAt, '2026-11-27T09:00:00.000Z');
  assert.equal(first.requests.length + second.requests.length, 0);
});

test('a legacy check time is recovered from a verified journal result rather than a newer failure', async () => {
  let offline = false;
  const original = await harness({ route: (r) => { if (offline && r.path === '/user/profile') throw new Error('Offline'); } });
  await original.add(2503);
  await original.send({ type: 'account:refresh', accountId: '2503' });
  original.advance(300000); offline = true;
  assert.equal((await original.send({ type: 'account:refresh', accountId: '2503' })).ok, false);
  const local = clone(original.chrome.storage.local.data);
  delete local['xingchi.accounts.v1'][0].lastCheckedAt;
  const h = await harness({ local, initialTime: '2026-11-27T09:10:00Z' });
  assert.equal((await h.state()).accounts[0].lastCheckedAt, '2026-11-27T09:00:00.000Z',
    'Only the older verified result establishes a check time');
  assert.equal(h.requests.length, 0);
  await h.send({ type: 'history:clear' });
  const again = await harness({ local: h.chrome.storage.local.data, initialTime: '2026-11-27T09:15:00Z' });
  assert.equal((await again.state()).accounts[0].lastCheckedAt, '2026-11-27T09:00:00.000Z');
});

test('connections and failed requests never manufacture a last checked time after reload', async () => {
  let offline = false;
  const original = await harness({ route: (r) => { if (offline && r.path === '/user/profile') throw new Error('Offline'); } });
  await original.add(2504);
  offline = true;
  await original.send({ type: 'account:refresh', accountId: '2504' });
  const h = await harness({ local: original.chrome.storage.local.data });
  assert.equal((await h.state()).accounts[0].lastCheckedAt, null);
  assert.equal(h.requests.length, 0);
});

test('invalid persisted check times cannot leak into public state or survive metadata cleanup', async () => {
  const original = await harness(); await original.add(2505);
  const local = clone(original.chrome.storage.local.data);
  local['xingchi.accounts.v1'][0].lastCheckedAt = 'synthetic-private-check-time';
  const h = await harness({ local });
  const state = await h.state();
  assert.equal(state.accounts[0].lastCheckedAt, null);
  assert.ok(!JSON.stringify([state, withoutTokens(h.chrome.storage.local.data)]).includes('synthetic-private-check-time'));
});

test('a queue snapshot cannot revive a disabled-then-reenabled account until the next run', async () => {
  const gate = deferred();
  let hold = false;
  const h = await harness({ route: async (request) => {
    if (hold && request.path === '/user/checkin' && request.method === 'GET' && request.token === 'synthetic-token-1211') await gate.promise;
  } });
  await h.add(1211); await h.add(1212); await h.enable('1211'); await h.enable('1212');
  h.requests.length = 0; hold = true;
  await h.send({ type: 'queue:start' }); await tick();
  await h.send({ type: 'account:toggle', accountId: '1212', enabled: false });
  await h.send({ type: 'account:toggle', accountId: '1212', enabled: true });
  gate.resolve(); await h.idle();
  assert.ok(!h.requests.some((request) => request.token === 'synthetic-token-1212'));
});

test('a request deadline aborts the network call and reports timeout without retrying', async () => {
  let stall = false;
  const h = await harness({ timeoutRequests: true, route: (request, { options }) => {
    if (!stall || request.path !== '/user/checkin') return;
    return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('timeout')), { once: true }));
  } });
  await h.add(1213); await h.enable('1213'); h.requests.length = 0; stall = true;
  await h.send({ type: 'checkin:run', accountId: '1213' });
  assert.equal((await h.state()).accounts[0].error.code, 'TIMEOUT');
  assert.equal(h.requests.filter((request) => request.path === '/user/checkin').length, 1);
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
});

test('removing an account while its status GET is in flight clears its session and prevents its POST', async () => {
  const gate = deferred();
  const h = await harness({ route: async (request) => { if (request.path === '/user/checkin') await gate.promise; } });
  await h.add(1214); await h.enable('1214');
  const running = h.send({ type: 'checkin:run', accountId: '1214' });
  await tick();
  await h.send({ type: 'account:remove', accountId: '1214' });
  gate.resolve(); await running;
  assert.equal((await h.state()).accounts.length, 0);
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes('synthetic-token-1214'));
  assert.ok(!JSON.stringify(h.chrome.storage.local.data).includes('synthetic-token-1214'));
});

test('removal during reconnection cannot resurrect an account or leave a late token write behind', async () => {
  const h = await harness();
  await h.add(1215);
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-reconnection-token';
  h.profiles.set(tab.token, { id: 1215, username: 'Synthetic reconnect' });
  await h.send({ type: 'account:capture' });
  const writing = deferred(); const gate = deferred();
  const originalSet = h.chrome.storage.local.set;
  h.chrome.storage.local.set = async (values) => {
    if (Object.values(values).includes(tab.token)) { writing.resolve(); await gate.promise; }
    return originalSet(values);
  };
  const reconnecting = h.send({ type: 'account:confirm', accountId: '1215' });
  await writing.promise;
  const removed = h.send({ type: 'account:remove', accountId: '1215' });
  await tick(); gate.resolve();
  await Promise.all([reconnecting, removed]);
  assert.equal((await h.state()).accounts.length, 0);
  assert.ok(!JSON.stringify(h.chrome.storage.local.data).includes(tab.token));
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes(tab.token));
});

test('a failed manual refresh reports failure to the popup instead of a success acknowledgement', async () => {
  const h = await harness();
  const account = await h.add(1216); h.profiles.delete(account.token);
  const result = await h.send({ type: 'account:refresh', accountId: account.id });
  assert.equal(result.ok, false);
  assert.equal(result.state.accounts[0].status, 'expired');
  assert.equal(result.error.code, 'LOGIN_EXPIRED');
});

test('event balance refresh reads and publishes the profile immediately after checkin', async () => {
  const h = await harness({ route: (request, { profiles }) => {
    if (request.path === '/user/checkin' && request.method === 'POST') profiles.get(request.token).balance = 25;
  } });
  await h.add(2701); await h.enable('2701'); h.requests.length = 0; h.broadcasts.length = 0;
  assert.equal((await h.send({ type: 'checkin:run', accountId: '2701' })).ok, true);
  const account = (await h.state()).accounts[0];
  assert.equal(account.dashboard.profile.balance, 25);
  assert.equal(h.chrome.storage.local.data['xingchi.accounts.v1'][0].balance, 25);
  const post = h.requests.findIndex((request) => request.method === 'POST');
  assert.equal(h.requests[post + 1].path, '/user/profile');
  assert.ok(h.broadcasts.some(({ state }) => state?.accounts[0]?.busy && state.accounts[0].dashboard?.profile?.balance === 25));
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
});

test('event balance refresh publishes every draw rather than waiting until all spins finish', async () => {
  const h = await harness({ route: (request, { profiles }) => {
    if (request.path === '/lottery/draw' && request.method === 'POST') profiles.get(request.token).balance += 100;
  } });
  await h.add(2702);
  await h.send({ type: 'account:automation', accountId: '2702', spinEnabled: true });
  h.requests.length = 0; h.broadcasts.length = 0;
  await h.send({ type: 'automation:wake' }); const after = await h.idle();
  assert.equal(after.accounts[0].dashboard.profile.balance, 210);
  for (const balance of [110, 210]) assert.ok(h.broadcasts.some(({ state }) => state?.accounts[0]?.busy && state.accounts[0].dashboard?.profile?.balance === balance));
  assert.equal(h.requests.filter((request) => request.path === '/lottery/draw').length, 2);
});

test('event balance refresh publishes every opened box using the verified profile', async () => {
  let boxes = 2;
  const h = await harness({ route: (request, { profiles }) => {
    if (request.path === '/lottery/blind-box') return response({ enabled: true, available: boxes });
    if (request.path === '/lottery/blind-box/open') {
      profiles.get(request.token).balance += 5;
      return response({ available: --boxes, reward_value: 999999 });
    }
  } });
  await h.add(2703);
  await h.send({ type: 'account:automation', accountId: '2703', blindBoxEnabled: true });
  h.broadcasts.length = 0;
  await h.send({ type: 'automation:wake' }); const after = await h.idle();
  assert.equal(after.accounts[0].dashboard.profile.balance, 20, 'The profile, not a prize amount, supplies the displayed balance');
  for (const balance of [15, 20]) assert.ok(h.broadcasts.some(({ state }) => state?.accounts[0]?.busy && state.accounts[0].dashboard?.profile?.balance === balance));
});

test('event balance refresh after a lost draw reply keeps the unresolved intent and never replays the draw', async () => {
  const h = await harness({ route: (request, { profiles }) => {
    if (request.path === '/lottery/draw') {
      profiles.get(request.token).balance += 100;
      throw new Error('Lost reply');
    }
  } });
  await h.add(2704);
  await h.send({ type: 'account:automation', accountId: '2704', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); const after = await h.idle();
  assert.equal(after.accounts[0].dashboard.profile.balance, 110);
  assert.equal(after.accounts[0].spinPending, true);
  assert.equal(after.accounts[0].error.code, 'SPIN_UNCERTAIN');
  const unresolved = after.accounts[0];
  h.profiles.get('synthetic-token-2704').balance = 120;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  const refreshed = (await h.state()).accounts[0];
  assert.equal(refreshed.dashboard.profile.balance, 120);
  for (const field of ['lastResult', 'error', 'lastSpinResult', 'spinPending', 'lastCheckedAt', 'usageCheckedAt']) assert.deepEqual(refreshed[field], unresolved[field], field);
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((request) => request.path === '/lottery/draw').length, 1);
});

test('event balance refresh failure cannot replace a confirmed checkin result or cause another POST', async () => {
  let posted = false;
  const h = await harness({ route: (request, { profiles }) => {
    if (request.path === '/user/checkin' && request.method === 'POST') { posted = true; profiles.get(request.token).balance = 25; }
    if (posted && request.path === '/user/profile') throw new Error('Balance offline');
  } });
  await h.add(2705); await h.enable('2705');
  const result = await h.send({ type: 'checkin:run', accountId: '2705' });
  assert.equal(result.ok, true);
  const after = (await h.state()).accounts[0];
  assert.equal(after.lastResult.kind, 'claimed');
  assert.equal(after.dashboard.profile.balance, 10);
  assert.equal(after.dashboard.errors?.profile?.code, 'REQUEST_FAILED');
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
});

const balanceSiteEvent = (overrides = {}) => ({
  url: 'https://xingchiapi.com/api/v1/user/profile', initiator: 'https://xingchiapi.com',
  tabId: 8, statusCode: 200, method: 'GET', ...overrides,
});

test('Start All reserves one queue behind passive balance reads and retains the trailing event', async () => {
  const entered = deferred(); const release = deferred(); let hold = false; let held = false;
  const h = await harness({ route: async (request, { profiles }) => {
    if (hold && !held && request.path === '/user/profile') {
      held = true; const old = clone(profiles.get(request.token)); entered.resolve();
      await release.promise; return response(old);
    }
  } });
  const first = await h.add(2740); const second = await h.add(2741);
  await h.enable(first.id); await h.enable(second.id);
  h.requests.length = 0; hold = true;
  const trigger = () => { for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent()); };
  trigger(); await entered.promise;
  const busy = (await h.state()).accounts[0];
  try {
    assert.equal(busy.busy, true);
    assert.equal(busy.busyKind, 'balance', 'UI must distinguish the passive read from action work');
    const starts = await Promise.all([h.send({ type: 'queue:start' }), h.send({ type: 'queue:start' })]);
    assert.ok(starts.every((result) => result.ok), 'Both clicks must acknowledge the same queue');
    assert.equal((await h.state()).queue.running, true, 'Reserve the queue before the profile reply');
    assert.equal(h.requests.length, 1, 'No overlapping GET or POST while the profile is held');
    h.profiles.get(first.token).balance = 57;
    trigger();
  } finally { release.resolve(); }
  await h.idle();
  for (let turn = 0; turn < 8; turn++) await tick();
  const after = await h.idle();
  assert.deepEqual(h.requests.filter((request) => request.method === 'POST').map((request) => request.token), [first.token, second.token]);
  assert.equal(after.accounts[0].dashboard.profile.balance, 57);
  assert.ok(after.accounts.every((account) => !account.busy && account.busyKind === null));
  assert.equal(h.requests.filter((request) => request.path === '/user/profile').length, 8, 'Initial and trailing balance passes plus before/after each checkin');
  assert.ok(h.chrome.storage.local.data['xingchi.accounts.v1'].every((account) => !Object.hasOwn(account, 'busyKind')));
});

for (const action of ['queue:stop', 'account:remove', 'account:toggle']) {
  test(`Start All waiting behind a balance read honors ${action} before any POST`, async () => {
    const entered = deferred(); const release = deferred(); let hold = false; let held = false;
    const h = await harness({ route: async (request) => {
      if (hold && !held && request.path === '/user/profile') { held = true; entered.resolve(); await release.promise; }
    } });
    const account = await h.add(2742); await h.enable(account.id);
    h.requests.length = 0; hold = true;
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
    await entered.promise;
    try {
      assert.equal((await h.send({ type: 'queue:start' })).ok, true, 'The start must be accepted during the passive read');
      assert.equal((await h.state()).queue.running, true);
      assert.equal((await h.send({ type: action, accountId: account.id, enabled: false })).ok, true);
    } finally { release.resolve(); }
    const after = await h.idle();
    assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
    assert.equal(after.queue.running, false);
    assert.equal(after.queue.stopping, false);
    assert.ok(after.accounts.every((item) => !item.busy && item.busyKind === null));
  });
}

test('Start All keeps the BUSY guard for a manual full refresh', async () => {
  const entered = deferred(); const release = deferred(); let hold = false;
  const h = await harness({ route: async (request) => {
    if (hold && request.path === '/user/profile') { entered.resolve(); await release.promise; }
  } });
  const account = await h.add(2743); await h.enable(account.id);
  h.requests.length = 0; hold = true;
  const refresh = h.send({ type: 'account:refresh', accountId: account.id });
  await entered.promise;
  try {
    assert.equal((await h.state()).accounts[0].busyKind, 'refresh');
    const start = await h.send({ type: 'queue:start' });
    assert.equal(start.ok, false);
    assert.equal(start.error.code, 'BUSY');
  } finally { release.resolve(); await refresh; }
  await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
});

test('website balance event fills missing balances for saved disabled accounts using only profile GETs', async () => {
  const h = await harness();
  const first = await h.add(2710); const second = await h.add(2711);
  h.profiles.get(first.token).balance = 0; h.profiles.get(second.token).balance = 42;
  h.requests.length = 0;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  const after = await h.state();
  assert.deepEqual(after.accounts.map((account) => account.dashboard?.profile?.balance), [0, 42]);
  assert.ok(h.requests.length >= 2);
  assert.ok(h.requests.every((request) => request.method === 'GET' && request.path === '/user/profile'));
  assert.ok(after.accounts.every((account) => account.lastCheckedAt === null && account.enabled === false && account.spinEnabled === false));
  assert.equal(after.queue.running, false);
});

test('website balance event preserves completion, usage freshness and the unresolved action outcome', async () => {
  const original = await harness();
  const account = await original.add(2712);
  await original.send({ type: 'account:refresh', accountId: account.id });
  const local = clone(original.chrome.storage.local.data);
  const meta = local['xingchi.accounts.v1'][0];
  meta.spinPending = { tickets: 2, draws: 1, used: 0, resetAt: null, at: Date.parse('2026-11-27T09:00:00Z') };
  meta.checkinDoneUntil = Date.parse('2026-11-27T16:00:30Z');
  const h = await harness({ local, session: original.chrome.storage.session.data });
  const before = (await h.state()).accounts[0];
  h.profiles.set(account.token, { id: 2712, balance: 87 });
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/user/aff/transfer', method: 'POST' }));
  const after = (await h.state()).accounts[0];
  assert.equal(after.dashboard.profile.balance, 87);
  for (const field of ['lastCheckedAt', 'usageCheckedAt', 'lastResult', 'error', 'spinPending']) assert.deepEqual(after[field], before[field], field);
  assert.deepEqual(h.chrome.storage.local.data['xingchi.accounts.v1'][0].spinPending, meta.spinPending);
  assert.equal(h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinDoneUntil, meta.checkinDoneUntil);
  assert.ok(h.requests.every((request) => request.method === 'GET' && request.path === '/user/profile'));
});

test('website balance events reject untrusted metadata before any profile request', async () => {
  const h = await harness(); await h.add(2713); h.requests.length = 0;
  for (const invalid of [
    { initiator: 'chrome-extension://synthetic-extension' }, { initiator: 'https://evil.invalid' },
    { initiator: undefined }, { tabId: -1 }, { tabId: undefined }, { tabId: '8' },
    { statusCode: 401 }, { statusCode: 500 }, { method: undefined }, { method: 'POST' },
    { url: 'https://evil.invalid/api/v1/user/profile' }, { url: 'https://xingchiapi.com/api/v1/keys' },
  ]) await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent(invalid));
  assert.equal(h.requests.length, 0);
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  assert.equal((await h.state()).accounts[0].dashboard?.profile?.balance, 10);
});

test('website balance events coalesce a burst and retain a later event during an old profile response', async () => {
  const entered = deferred(); const release = deferred();
  let hold = false; let held = false;
  const h = await harness({ route: async (request, { profiles }) => {
    if (hold && !held && request.path === '/user/profile') {
      held = true; const old = clone(profiles.get(request.token)); entered.resolve();
      await release.promise; return response(old);
    }
  } });
  const account = await h.add(2714);
  h.profiles.get(account.token).balance = 11;
  h.requests.length = 0; hold = true;
  const trigger = () => { for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent()); };
  for (let index = 0; index < 10; index++) trigger();
  for (let index = 0; index < 30 && !held; index++) await tick();
  assert.equal(held, true, 'The event must start a profile read');
  await entered.promise;
  h.profiles.get(account.token).balance = 22; trigger();
  release.resolve();
  for (let index = 0; index < 60; index++) {
    await tick();
    if ((await h.state()).accounts[0].dashboard?.profile?.balance === 22) break;
  }
  assert.equal((await h.state()).accounts[0].dashboard?.profile?.balance, 22);
  assert.ok(h.requests.length <= 2, `One burst and its trailing change should coalesce, got ${h.requests.length}`);
  assert.ok(h.requests.every((request) => request.method === 'GET' && request.path === '/user/profile'));
});

test('website balance event GET failure keeps the prior balance and previous action result', async () => {
  let offline = false;
  const h = await harness({ route: (request) => { if (offline && request.path === '/user/profile') throw new Error('Offline'); } });
  await h.add(2715);
  await h.send({ type: 'account:refresh', accountId: '2715' });
  const before = (await h.state()).accounts[0];
  offline = true; h.requests.length = 0;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  const after = (await h.state()).accounts[0];
  assert.equal(h.requests.length, 1);
  assert.equal(after.dashboard.profile.balance, 10);
  assert.equal(after.dashboard.errors?.profile?.code, 'REQUEST_FAILED');
  for (const field of ['lastCheckedAt', 'usageCheckedAt', 'lastResult', 'error']) assert.deepEqual(after[field], before[field], field);
});

test('website balance event never revives a removed account after its profile GET finishes', async () => {
  const release = deferred(); let hold = false; let held = false;
  const h = await harness({ route: async (request) => { if (hold && request.path === '/user/profile') { held = true; await release.promise; } } });
  await h.add(2716); h.requests.length = 0; hold = true;
  for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
  for (let index = 0; index < 30 && !held; index++) await tick();
  assert.equal(held, true);
  await h.send({ type: 'account:remove', accountId: '2716' });
  release.resolve(); await h.idle();
  assert.deepEqual((await h.state()).accounts, []);
  assert.deepEqual(h.chrome.storage.local.data['xingchi.accounts.v1'], []);
  assert.ok(h.requests.every((request) => request.method === 'GET'));
});

test('event balance profile timeout preserves the confirmed checkin and its completion checkpoint', async () => {
  let posted = false;
  const h = await harness({ timeoutRequests: true, route: (request, { options }) => {
    if (request.path === '/user/checkin' && request.method === 'POST') posted = true;
    if (posted && request.path === '/user/profile') return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => reject(new Error('Balance timeout')), { once: true });
    });
  } });
  await h.add(2720); await h.enable('2720');
  assert.equal((await h.send({ type: 'checkin:run', accountId: '2720' })).ok, true);
  const account = (await h.state()).accounts[0];
  assert.equal(account.lastResult.kind, 'claimed');
  assert.equal(account.dashboard.errors?.profile?.code, 'TIMEOUT');
  assert.ok(h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinDoneUntil > Date.parse('2026-11-27T09:00:00Z'));
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
});

test('event balance reads after a timed out draw without clearing its unresolved intent', async () => {
  const h = await harness({ timeoutRequests: true, route: (request, { profiles, options }) => {
    if (request.path === '/lottery/draw') {
      profiles.get(request.token).balance = 75;
      return new Promise((resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('Draw timeout')), { once: true }));
    }
  } });
  await h.add(2721);
  await h.send({ type: 'account:automation', accountId: '2721', spinEnabled: true });
  await h.send({ type: 'automation:wake' });
  const account = (await h.idle()).accounts[0];
  assert.equal(account.dashboard.profile.balance, 75);
  assert.equal(account.spinPending, true);
  assert.equal(account.error.code, 'SPIN_UNCERTAIN');
  assert.equal(h.requests.filter((request) => request.path === '/lottery/draw').length, 1);
});

for (const action of ['queue:stop', 'account:remove', 'account:toggle', 'reconnect']) {
  test(`website balance delayed renewal cannot save or retry after ${action}`, async () => {
    const release = deferred(); let renew = false; let held = false;
    const h = await harness({ route: async (request) => {
      if (renew && request.path === '/user/profile' && request.token === 'synthetic-token-2722') return response(null, 401);
      if (request.path === '/auth/refresh') {
        held = true; await release.promise;
        return response({ access_token: 'synthetic-token-2722-late', refresh_token: 'synthetic-refresh-2722-late' });
      }
    } });
    const account = await h.add(2722, 'synthetic-token-2722', undefined, false, 'synthetic-refresh-2722');
    h.profiles.set('synthetic-token-2722-late', { id: 2722, balance: 999 });
    renew = true; h.requests.length = 0;
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
    for (let index = 0; index < 30 && !held; index++) await tick();
    assert.equal(held, true);
    if (action === 'reconnect') {
      h.profiles.set('synthetic-token-2722-user', { id: 2722, balance: 55 });
      await h.send({ type: 'account:add' });
      const tab = [...h.tabs.values()].at(-1);
      tab.token = 'synthetic-token-2722-user'; tab.refreshToken = 'synthetic-refresh-2722-user';
      assert.equal((await h.send({ type: 'account:capture' })).ok, true);
      assert.equal((await h.send({ type: 'account:confirm', accountId: account.id })).ok, true);
    } else assert.equal((await h.send({ type: action, accountId: account.id, enabled: false })).ok, true);
    const atCancel = h.requests.length;
    release.resolve();
    for (let index = 0; index < 30; index++) await tick();
    const after = await h.state();
    assert.equal(h.requests.length, atCancel, 'No verification or retry may follow the cancelled renewal');
    if (action === 'account:remove') {
      assert.equal(h.chrome.storage.local.data[tokenKey(account.id)], undefined);
      assert.equal(h.chrome.storage.local.data['xingchi.refresh.2722'], undefined);
      assert.deepEqual(after.accounts, []);
    } else {
      assert.equal(h.chrome.storage.local.data[tokenKey(account.id)], action === 'reconnect' ? 'synthetic-token-2722-user' : account.token);
      assert.equal(h.chrome.storage.local.data['xingchi.refresh.2722'], action === 'reconnect' ? 'synthetic-refresh-2722-user' : 'synthetic-refresh-2722');
      assert.equal(after.accounts[0].status, 'ready');
      assert.equal(after.accounts[0].busy, false);
    }
  });
}

test('website balance stop cancels the batch between accounts and drops a trailing event', async () => {
  const release = deferred(); let hold = false; let held = false;
  const h = await harness({ route: async (request) => {
    if (hold && request.path === '/user/profile') { held = true; await release.promise; }
  } });
  await h.add(2723); await h.add(2724); h.requests.length = 0; hold = true;
  const trigger = () => { for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent()); };
  trigger();
  for (let index = 0; index < 30 && !held; index++) await tick();
  assert.equal(held, true); trigger();
  await h.send({ type: 'queue:stop' }); release.resolve();
  for (let index = 0; index < 30; index++) await tick();
  const after = await h.state();
  assert.equal(h.requests.length, 1);
  assert.ok(after.accounts.every((account) => !account.busy));
  assert.equal(after.queue.stopping, false);
});

for (const action of ['queue:stop', 'account:remove']) {
  test(`website balance rolls back a renewal credential write interrupted by ${action}`, async () => {
    let renew = false; let saving = false; let renewalSignal;
    const release = deferred();
    const h = await harness({ route: (request, { options }) => {
      if (renew && request.path === '/user/profile' && request.token === 'synthetic-token-2725') return response(null, 401);
      if (request.path === '/auth/refresh') {
        renewalSignal = options.signal;
        return response({ access_token: 'synthetic-token-2725-new', refresh_token: 'synthetic-refresh-2725-new' });
      }
    } });
    const account = await h.add(2725, 'synthetic-token-2725', undefined, false, 'synthetic-refresh-2725');
    h.profiles.set('synthetic-token-2725-new', { id: 2725, balance: 95 });
    const originalSet = h.chrome.storage.local.set;
    h.chrome.storage.local.set = async (values) => {
      if (values[tokenKey(account.id)] === 'synthetic-token-2725-new') { saving = true; await release.promise; }
      return originalSet(values);
    };
    renew = true;
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
    for (let index = 0; index < 30 && !saving; index++) await tick();
    assert.equal(saving, true);
    const cancel = h.send({ type: action, accountId: account.id });
    for (let index = 0; index < 30 && !renewalSignal.aborted; index++) await tick();
    assert.equal(renewalSignal.aborted, true);
    release.resolve(); assert.equal((await cancel).ok, true); await h.idle();
    assert.equal(h.chrome.storage.local.data[tokenKey(account.id)], action === 'account:remove' ? undefined : account.token);
    assert.equal(h.chrome.storage.local.data['xingchi.refresh.2725'], action === 'account:remove' ? undefined : 'synthetic-refresh-2725');
    assert.equal(h.requests.filter((request) => request.token === 'synthetic-token-2725-new').length, 1, 'Only the pre-save identity verification uses the renewed token');
  });
}

test('website balance renews a valid saved session without running automation or changing the prior outcome', async () => {
  let renew = false;
  const h = await harness({ route: (request) => {
    if (renew && request.path === '/user/profile' && request.token === 'synthetic-token-2726') return response(null, 401);
    if (request.path === '/auth/refresh') return response({ access_token: 'synthetic-token-2726-new', refresh_token: 'synthetic-refresh-2726-new' });
  } });
  await h.add(2726, 'synthetic-token-2726', undefined, false, 'synthetic-refresh-2726');
  await h.send({ type: 'account:refresh', accountId: '2726' });
  const before = (await h.state()).accounts[0];
  h.profiles.set('synthetic-token-2726-new', { id: 2726, balance: -2 });
  renew = true; h.requests.length = 0;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  const after = (await h.state()).accounts[0];
  assert.equal(after.dashboard.profile.balance, -2);
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.2726'], 'synthetic-refresh-2726-new');
  for (const field of ['lastResult', 'error', 'lastCheckedAt', 'usageCheckedAt']) assert.deepEqual(after[field], before[field], field);
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
  assert.ok(h.requests.every((request) => request.path === '/user/profile' || request.path === '/auth/refresh'));
  assert.ok(!JSON.stringify([after, h.broadcasts]).includes('synthetic-refresh-2726-new'));
});

test('website balance identity failure invalidates only that saved account and continues the batch', async () => {
  const h = await harness();
  const first = await h.add(2727); const second = await h.add(2728);
  h.profiles.set(first.token, { id: 9999, balance: 9999 });
  h.profiles.get(second.token).balance = 43;
  h.requests.length = 0;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  const after = await h.state();
  assert.equal(after.accounts[0].status, 'identity-mismatch');
  assert.equal(after.accounts[0].dashboard, null);
  assert.equal(h.chrome.storage.local.data[tokenKey(first.id)], undefined);
  assert.equal(h.chrome.storage.local.data['xingchi.accounts.v1'][0].balance, null);
  assert.equal(after.accounts[1].status, 'ready');
  assert.equal(after.accounts[1].dashboard.profile.balance, 43);
  assert.equal(h.chrome.storage.local.data[tokenKey(second.id)], second.token);
  assert.ok(h.requests.every((request) => request.path === '/user/profile' && request.method === 'GET'));
});

test('website balance error survives worker recovery and clears after a successful event without changing full-check time', async () => {
  let offline = false;
  const original = await harness({ route: (request) => { if (offline && request.path === '/user/profile') throw new Error('Offline'); } });
  const account = await original.add(2729);
  await original.send({ type: 'account:refresh', accountId: account.id });
  offline = true;
  await original.emit(original.chrome.webRequest.onCompleted, balanceSiteEvent());
  const before = (await original.state()).accounts[0];
  const h = await harness({ local: original.chrome.storage.local.data, session: original.chrome.storage.session.data });
  assert.equal((await h.state()).accounts[0].dashboard.errors.profile.code, 'REQUEST_FAILED');
  assert.equal(h.requests.length, 0);
  h.profiles.set(account.token, { id: 2729, balance: 80 });
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  const after = (await h.state()).accounts[0];
  assert.equal(after.dashboard.errors.profile, undefined);
  assert.equal(after.dashboard.profile.balance, 80);
  assert.equal(after.lastCheckedAt, before.lastCheckedAt);
});

test('website balance follows the auth user read after payment rather than repeated pending-order probes', async () => {
  const h = await harness(); const account = await h.add(2730); h.requests.length = 0;
  for (const path of ['/payment/orders/verify', '/payment/public/orders/verify', '/payment/public/orders/resolve']) {
    await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent({ url: `https://xingchiapi.com/api/v1${path}`, method: 'POST' }));
  }
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/payment/orders/1' }));
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/usage/stats?period=today' }));
  assert.equal(h.requests.length, 0, 'Pending payment/usage probes do not amplify into all-account reads');
  h.profiles.get(account.token).balance = 105;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/auth/me' }));
  assert.equal((await h.state()).accounts[0].dashboard?.profile?.balance, 105);
  assert.equal(h.requests.length, 1);
  assert.equal(h.requests[0].path, '/user/profile');
  assert.equal(h.requests[0].method, 'GET');
});

test('website balance recovery resolves a low-balance incident without changing the full-check timestamp', async () => {
  const h = await harness({ notificationsGranted: true });
  const account = await h.add(2731);
  await h.send({ type: 'alerts:configure', desktop: true, lowBalance: 20, quietStart: 0, quietEnd: 0 });
  await h.send({ type: 'account:refresh', accountId: account.id });
  const checkedAt = (await h.state()).accounts[0].lastCheckedAt;
  assert.equal(h.notices.length, 1);
  h.profiles.get(account.token).balance = 25;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  assert.equal((await h.state()).accounts[0].lastCheckedAt, checkedAt);
  assert.equal(h.chrome.storage.local.data['xingchi.insights.v1'].notified[account.id], undefined, 'A fresh verified balance above the threshold resolves the incident');
  h.profiles.get(account.token).balance = 5;
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  assert.equal(h.notices.length, 1, 'New balance events still respect the notification cooldown');
  h.advance(5 * 60000);
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  assert.equal(h.notices.length, 2);
});

for (const action of ['queue:stop', 'account:toggle']) {
  test(`event balance cancellation after checkin prevents later stage requests for ${action}`, async () => {
    const release = deferred(); let posted = false; let held = false;
    const h = await harness({ route: async (request) => {
      if (request.path === '/user/checkin' && request.method === 'POST') posted = true;
      if (posted && !held && request.path === '/user/profile') { held = true; await release.promise; }
    } });
    const account = await h.add(2732);
    await h.enable(account.id);
    await h.send({ type: 'account:automation', accountId: account.id, spinEnabled: true, blindBoxEnabled: true });
    h.requests.length = 0;
    await h.send({ type: 'automation:wake' });
    for (let index = 0; index < 30 && !held; index++) await tick();
    assert.equal(held, true);
    assert.equal((await h.send({ type: action, accountId: account.id, enabled: false })).ok, true);
    const beforeRelease = h.requests.length;
    release.resolve(); await h.idle();
    assert.equal(h.requests.length, beforeRelease, 'A cancelled post-action profile read cannot launch lottery/box reads or auth renewal');
    assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
    assert.ok(h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinPendingUntil > 0, 'The already-sent checkin remains protected from replay');
  });
}

test('completed accounts are skipped before profile requests and busy broadcasts on later wakes', async () => {
  const h = await harness();
  for (const id of [2401, 2402, 2403]) {
    await h.add(id, undefined, undefined, true);
    h.claimed.set(`synthetic-token-${id}`, true);
    h.lottery.set(`synthetic-token-${id}`, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
  }
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0; h.broadcasts.length = 0;
  await h.state(); // Reopening the popup only reads this snapshot.
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.length, 0, 'Completed accounts must not be verified again');
  assert.ok(h.broadcasts.every(({ state }) => !state?.queue.running && !state?.accounts.some((a) => a.busy)));
  await h.add(2404, undefined, undefined, true);
  h.requests.length = 0;
  await h.send({ type: 'queue:start' }); await h.idle();
  assert.ok(h.requests.length > 0);
  assert.ok(h.requests.filter((r) => r.path === '/user/checkin').every((r) => r.token === 'synthetic-token-2404'), 'Confirmed checkins remain skipped during explicit ticket rechecks');
  for (const id of [2401, 2402, 2403]) {
    assert.ok(h.requests.some((r) => r.path === '/lottery' && r.token === `synthetic-token-${id}`), 'An explicit start can discover newly granted tickets');
  }
});

for (const keepSession of [true, false]) {
  test(`completion checkpoints survive ${keepSession ? 'worker' : 'browser'} recovery without a new verification`, async () => {
    const original = await harness();
    await original.add(2405, undefined, undefined, true);
    original.lottery.set('synthetic-token-2405', { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
    await original.send({ type: 'automation:wake' }); await original.idle();
    const restored = await harness({ local: original.chrome.storage.local.data,
      session: keepSession ? original.chrome.storage.session.data : {} });
    restored.profiles.set('synthetic-token-2405', { id: 2405 });
    await restored.emit(restored.chrome.runtime.onStartup);
    const state = await restored.state();
    assert.equal(restored.requests.length, 0, 'A same-day restart must keep completed accounts idle');
    assert.equal(state.accounts[0].dashboard.checkin.claimed_today, true, 'The completed state remains visible');
  });
}

test('a persisted completion keeps the server reset alarm after a full browser restart', async () => {
  const original = await harness({ route: (r) => r.path === '/user/checkin'
    ? response({ enabled: true, claimed_today: true, next_reset_at: '2026-11-27T10:00:00Z' }) : undefined });
  await original.add(2414); await original.enable('2414');
  await original.send({ type: 'automation:wake' }); await original.idle();
  const h = await harness({ local: original.chrome.storage.local.data, initialTime: '2026-11-27T09:05:00Z' });
  await h.state();
  assert.equal(h.alarms.get('xingchi.reset').when, Date.parse('2026-11-27T10:00:30Z'));
  h.profiles.set('synthetic-token-2414', { id: 2414 });
  h.setTime('2026-11-27T10:00:31Z');
  await h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.reset' });
  assert.equal(h.requests.filter((r) => r.path === '/user/checkin' && r.method === 'POST').length, 1);
});

test('completion checkpoints expire at reset and allow the next daily checkin and new tickets', async () => {
  const h = await harness({ initialTime: '2026-11-27T15:59:00Z' });
  await h.add(2406, undefined, undefined, true);
  h.claimed.set('synthetic-token-2406', true);
  h.lottery.set('synthetic-token-2406', { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0;
  h.setTime('2026-11-27T16:00:31Z');
  h.claimed.set('synthetic-token-2406', false);
  h.lottery.set('synthetic-token-2406', { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 0, remaining_today: 10 });
  await h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.reset' });
  assert.deepEqual(h.requests.filter((r) => r.method === 'POST').map((r) => r.path), ['/user/checkin', '/lottery/draw']);
  h.requests.length = 0;
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.length, 0, 'The new day is cached only after verified completion');
});

test('manual Start All rechecks cached empty tickets without repeating a confirmed checkin', async () => {
  const h = await harness();
  const account = await h.add(2752, undefined, undefined, true);
  h.claimed.set(account.token, true);
  h.lottery.set(account.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  const doneUntil = h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinDoneUntil;
  h.lottery.set(account.token, { enabled: true, available_tickets: 2, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  h.requests.length = 0;
  await Promise.all([h.send({ type: 'queue:start' }), h.send({ type: 'queue:start' })]);
  const after = await h.idle();
  assert.equal(h.requests.filter((request) => request.path === '/lottery/draw').length, 2, 'An explicit start must discover tickets granted after the cached empty response');
  assert.equal(h.requests.filter((request) => request.path === '/user/checkin').length, 0);
  assert.equal(after.accounts[0].dashboard.lottery.available_tickets, 0);
  assert.equal(after.accounts[0].spinPending, false);
  assert.equal(h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinDoneUntil, doneUntil);
  h.requests.length = 0;
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.length, 0, 'Background wakes still skip completed accounts');
});

for (const trigger of ['lottery', 'checkin', 'navigation', 'ticket alarm']) {
  test(`a ${trigger} ticket signal reserves automation during a passive balance read`, async () => {
    const entered = deferred(); const release = deferred(); let hold = false; let held = false;
    const h = await harness({ route: async (request) => {
      if (hold && !held && request.path === '/user/profile') {
        held = true; entered.resolve(); await release.promise;
      }
    } });
    const account = await h.add(2750, undefined, undefined, true);
    h.claimed.set(account.token, true);
    h.lottery.set(account.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3, remaining_today: 7 });
    await h.send({ type: 'automation:wake' }); await h.idle();
    const doneUntil = h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinDoneUntil;
    h.requests.length = 0; hold = true;
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
    await entered.promise;
    h.lottery.set(account.token, { enabled: true, available_tickets: 2, daily_limit: 10, draws_today: 3, remaining_today: 7 });
    try {
      if (trigger === 'navigation') {
        for (const listener of h.chrome.tabs.onUpdated.listeners) listener(8, { status: 'complete' }, { url: 'https://xingchiapi.com/dashboard' });
      } else if (trigger === 'ticket alarm') {
        for (const listener of h.chrome.alarms.onAlarm.listeners) listener({ name: 'xingchi.tickets' });
      } else {
        for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent({
          url: `https://xingchiapi.com/api/v1/${trigger === 'lottery' ? 'lottery' : 'user/checkin'}`,
        }));
      }
      for (let turn = 0; turn < 8; turn++) await tick();
      assert.equal((await h.state()).queue.running, true, 'A verified source ticket signal must join the scheduler before balances drain');
      assert.equal(h.requests.length, 1, 'The active profile read still owns the network lock');
    } finally { release.resolve(); }
    const after = await h.idle();
    assert.equal(h.requests.filter((request) => request.path === '/lottery/draw').length, 2);
    assert.equal(h.requests.filter((request) => request.path === '/user/checkin').length, 0, 'Keep the confirmed daily checkin checkpoint');
    assert.equal(after.accounts[0].dashboard.lottery.available_tickets, 0);
    assert.equal(after.accounts[0].spinPending, false);
    assert.equal(h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinDoneUntil, doneUntil);
    assert.equal(h.alarms.has('xingchi.tickets'), false, 'Do not defer a ticket event merely because a balance job is busy');
  });
}

test('source ticket cooldown joins the scheduler while another balance read is still active', async () => {
  const entered = deferred(); const release = deferred(); let hold = false; let held = false;
  const h = await harness({ route: async (request) => {
    if (hold && !held && request.path === '/user/profile') { held = true; entered.resolve(); await release.promise; }
  } });
  const account = await h.add(2751);
  await h.send({ type: 'account:automation', accountId: account.id, spinEnabled: true });
  h.lottery.set(account.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 0, remaining_today: 10 });
  const signal = balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/lottery' });
  await h.emit(h.chrome.webRequest.onCompleted, signal);
  h.requests.length = 0; hold = true;
  for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
  await entered.promise;
  try {
    h.lottery.set(account.token, { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 0, remaining_today: 10 });
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(signal);
    await tick();
    const alarm = h.alarms.get('xingchi.tickets');
    assert.ok(alarm, 'Nearby source events keep the existing cooldown');
    assert.equal((await h.state()).queue.running, false);
    h.advance(30001);
    for (const listener of h.chrome.alarms.onAlarm.listeners) listener(alarm);
    for (let turn = 0; turn < 8; turn++) await tick();
    assert.equal((await h.state()).queue.running, true, 'A balance job cannot extend the ticket cooldown repeatedly');
    assert.equal(h.requests.length, 1);
  } finally { release.resolve(); }
  await h.idle();
  assert.equal(h.requests.filter((request) => request.path === '/lottery/draw').length, 1);
});

for (const action of ['queue:stop', 'account:remove', 'spin off']) {
  test(`source ticket automation queued behind balances honors ${action}`, async () => {
    const entered = deferred(); const release = deferred(); let hold = false; let held = false;
    const h = await harness({ route: async (request) => {
      if (hold && !held && request.path === '/user/profile') { held = true; entered.resolve(); await release.promise; }
    } });
    const account = await h.add(2753);
    await h.send({ type: 'account:automation', accountId: account.id, spinEnabled: true });
    h.lottery.set(account.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 0, remaining_today: 10 });
    await h.send({ type: 'automation:wake' }); await h.idle();
    h.requests.length = 0; hold = true;
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
    await entered.promise;
    try {
      h.lottery.set(account.token, { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 0, remaining_today: 10 });
      for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/lottery' }));
      for (let turn = 0; turn < 8; turn++) await tick();
      assert.equal((await h.state()).queue.running, true);
      const command = action === 'spin off' ? { type: 'account:automation', accountId: account.id, spinEnabled: false }
        : { type: action, accountId: account.id };
      assert.equal((await h.send(command)).ok, true);
    } finally { release.resolve(); }
    const after = await h.idle();
    assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
    assert.equal(after.queue.stopping, false);
    assert.equal(h.alarms.has('xingchi.tickets'), false);
  });
}

test('source ticket automation progresses before a trailing balance pass can drain', async () => {
  const firstRead = deferred(); const releaseFirst = deferred(); const secondPass = deferred(); const releaseSecondPass = deferred();
  let hold = false; let profileReads = 0;
  const h = await harness({ route: async (request) => {
    if (!hold || request.path !== '/user/profile') return;
    profileReads++;
    if (profileReads === 1) { firstRead.resolve(); await releaseFirst.promise; }
    if (profileReads === 5) { secondPass.resolve(); await releaseSecondPass.promise; }
  } });
  const active = await h.add(2754); const disabled = await h.add(2755);
  await h.send({ type: 'account:automation', accountId: active.id, spinEnabled: true });
  h.lottery.set(active.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 0, remaining_today: 10 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0; hold = true;
  const balanceSignal = () => { for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent()); };
  balanceSignal(); await firstRead.promise;
  try {
    h.lottery.set(active.token, { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 0, remaining_today: 10 });
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/lottery' }));
    balanceSignal();
    for (let turn = 0; turn < 8; turn++) await tick();
    assert.equal((await h.state()).queue.running, true, 'Reserve ticket work before releasing the current balance job');
    releaseFirst.resolve();
    await secondPass.promise;
    assert.equal(h.requests.filter((request) => request.path === '/lottery/draw' && request.token === active.token).length, 1, 'The ticket job must run before a later balance pass finishes');
    assert.equal(h.requests.filter((request) => request.path === '/lottery' && request.token === disabled.token).length, 0, 'Spin opt-out stays respected');
    h.profiles.get(active.token).balance = 88;
    balanceSignal();
  } finally { releaseFirst.resolve(); releaseSecondPass.resolve(); }
  for (let turn = 0; turn < 30; turn++) await tick();
  const after = await h.idle();
  assert.equal(after.accounts[0].dashboard.profile.balance, 88, 'The trailing balance event is still processed');
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
});

test('new ticket rechecks preserve an unresolved spin intent during balance work', async () => {
  const entered = deferred(); const release = deferred(); let hold = false; let held = false;
  const h = await harness({ route: async (request) => {
    if (request.path === '/lottery/draw') throw new Error('Synthetic draw response lost');
    if (hold && !held && request.path === '/user/profile') { held = true; entered.resolve(); await release.promise; }
  } });
  const account = await h.add(2756);
  await h.send({ type: 'account:automation', accountId: account.id, spinEnabled: true });
  await h.send({ type: 'automation:wake' }); await h.idle();
  const intent = clone(h.chrome.storage.local.data['xingchi.accounts.v1'][0].spinPending);
  assert.equal(h.requests.filter((request) => request.path === '/lottery/draw').length, 1);
  h.requests.length = 0; hold = true;
  for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
  await entered.promise;
  try {
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/lottery' }));
    for (let turn = 0; turn < 8; turn++) await tick();
    assert.equal((await h.state()).queue.running, true);
  } finally { release.resolve(); }
  await h.idle();
  await h.send({ type: 'queue:start' }); const after = await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
  assert.equal(after.accounts[0].spinPending, true);
  assert.equal(after.accounts[0].lastSpinResult.kind, 'uncertain');
  assert.deepEqual(h.chrome.storage.local.data['xingchi.accounts.v1'][0].spinPending, intent);
});

test('a ticket signal is not lost when a balance batch starts during alarm cleanup', async () => {
  const entered = deferred(); const release = deferred(); let hold = false; let held = false;
  const h = await harness({ route: async (request) => {
    if (hold && !held && request.path === '/user/profile') { held = true; entered.resolve(); await release.promise; }
  } });
  const first = await h.add(2757); const second = await h.add(2758);
  for (const account of [first, second]) {
    await h.send({ type: 'account:automation', accountId: account.id, spinEnabled: true });
    h.lottery.set(account.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 0, remaining_today: 10 });
  }
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0; hold = true;
  const clearing = deferred(); const releaseClear = deferred(); let delayed = false;
  const clear = h.chrome.alarms.clear.bind(h.chrome.alarms);
  h.chrome.alarms.clear = async (name) => {
    if (name === 'xingchi.tickets' && !delayed) { delayed = true; clearing.resolve(); await releaseClear.promise; }
    return clear(name);
  };
  h.lottery.set(second.token, { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 0, remaining_today: 10 });
  try {
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/lottery' }));
    await clearing.promise;
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
    await entered.promise;
    releaseClear.resolve();
    for (let turn = 0; turn < 8; turn++) await tick();
  } finally { releaseClear.resolve(); release.resolve(); }
  for (let turn = 0; turn < 20; turn++) await tick();
  await h.idle();
  assert.equal(h.requests.filter((request) => request.path === '/lottery/draw' && request.token === second.token).length, 1, 'The observed new ticket cannot disappear between consecutive balance jobs');
  assert.equal(h.alarms.has('xingchi.tickets'), false);
});

for (const finishBalanceFirst of [false, true]) {
  test(`Stop cancels a ticket signal awaiting alarm cleanup with balance ${finishBalanceFirst ? 'drained' : 'in flight'}`, async () => {
    const entered = deferred(); const release = deferred(); let hold = false; let held = false;
    const h = await harness({ route: async (request) => {
      if (hold && !held && request.path === '/user/profile') { held = true; entered.resolve(); await release.promise; }
    } });
    const account = await h.add(2759);
    await h.send({ type: 'account:automation', accountId: account.id, spinEnabled: true });
    h.lottery.set(account.token, { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 0, remaining_today: 10 });
    h.requests.length = 0; hold = true;
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
    await entered.promise;
    const clearing = deferred(); const releaseClear = deferred(); let delayed = false;
    const clear = h.chrome.alarms.clear.bind(h.chrome.alarms);
    h.chrome.alarms.clear = async (name) => {
      if (name === 'xingchi.tickets' && !delayed) { delayed = true; clearing.resolve(); await releaseClear.promise; }
      return clear(name);
    };
    try {
      for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/lottery' }));
      await clearing.promise;
      assert.equal((await h.send({ type: 'queue:stop' })).ok, true);
      if (finishBalanceFirst) { release.resolve(); await h.idle(); }
      releaseClear.resolve();
      for (let turn = 0; turn < 8; turn++) await tick();
    } finally { releaseClear.resolve(); release.resolve(); }
    const after = await h.idle();
    assert.equal(h.requests.length, 1, 'A signal received before Stop cannot create a fresh generation after its await');
    assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
    assert.equal(after.queue.running, false);
    assert.equal(after.queue.stopping, false);
  });
}

test('Stop while the queue is idle cancels a ticket wake still awaiting alarm cleanup', async () => {
  const h = await harness(); const account = await h.add(2760);
  await h.send({ type: 'account:automation', accountId: account.id, spinEnabled: true });
  h.requests.length = 0;
  const clearing = deferred(); const releaseClear = deferred(); let delayed = false;
  const clear = h.chrome.alarms.clear.bind(h.chrome.alarms);
  h.chrome.alarms.clear = async (name) => {
    if (name === 'xingchi.tickets' && !delayed) { delayed = true; clearing.resolve(); await releaseClear.promise; }
    return clear(name);
  };
  try {
    for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent({ url: 'https://xingchiapi.com/api/v1/lottery' }));
    await clearing.promise;
    assert.equal((await h.state()).queue.running, false);
    assert.equal((await h.send({ type: 'queue:stop' })).ok, true);
  } finally { releaseClear.resolve(); }
  const after = await h.idle();
  assert.equal(h.requests.length, 0, 'Stop also invalidates a wake before its first scheduler reservation');
  assert.equal(after.queue.running, false);
});

for (const trigger of ['lottery request', 'source navigation']) {
  test(`a ${trigger} rechecks empty-ticket accounts without rereading confirmed checkins`, async () => {
    const h = await harness();
    await h.add(2407, undefined, undefined, true);
    h.claimed.set('synthetic-token-2407', true);
    h.lottery.set('synthetic-token-2407', { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
    await h.send({ type: 'automation:wake' }); await h.idle();
    h.requests.length = 0;
    h.lottery.set('synthetic-token-2407', { enabled: true, available_tickets: 2, daily_limit: 10, draws_today: 3, remaining_today: 7 });
    if (trigger === 'lottery request') await h.emit(h.chrome.webRequest.onCompleted, {
      url: 'https://xingchiapi.com/api/v1/lottery', tabId: 8, initiator: 'https://xingchiapi.com', statusCode: 200, method: 'GET',
    });
    else await h.emit(h.chrome.tabs.onUpdated, 8, { status: 'complete' }, { url: 'https://xingchiapi.com/dashboard' });
    assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 2);
    assert.equal(h.requests.filter((r) => r.path === '/user/checkin').length, 0);
    h.requests.length = 0;
    await h.send({ type: 'automation:wake' }); await h.idle();
    assert.equal(h.requests.length, 0, 'After consuming the new tickets the account is idle again');
  });
}

test('manual refresh still reads completed accounts and makes newly available tickets runnable', async () => {
  const h = await harness();
  await h.add(2408, undefined, undefined, true);
  h.claimed.set('synthetic-token-2408', true);
  h.lottery.set('synthetic-token-2408', { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0;
  h.lottery.set('synthetic-token-2408', { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  assert.equal((await h.send({ type: 'account:refresh', accountId: '2408' })).ok, true);
  assert.ok(h.requests.some((r) => r.path === '/user/checkin'));
  assert.ok(h.requests.some((r) => r.path === '/lottery'));
  assert.ok(h.requests.every((r) => r.method === 'GET'), 'Refresh is still read-only');
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
});

test('a source ticket event during an in-flight empty response is not lost', { timeout: 3000 }, async () => {
  const gate = deferred(); const entered = deferred(); let hold = false;
  const empty = { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 };
  const h = await harness({ route: async (r) => {
    if (hold && r.path === '/lottery') {
      hold = false; entered.resolve(); await gate.promise;
      return response(empty);
    }
  } });
  await h.add(2409, undefined, undefined, true);
  h.claimed.set('synthetic-token-2409', true);
  h.lottery.set('synthetic-token-2409', { ...empty });
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0; hold = true;
  for (const listener of h.chrome.tabs.onUpdated.listeners) listener(8, { status: 'complete' }, { url: 'https://xingchiapi.com/dashboard' });
  await entered.promise;
  h.lottery.set('synthetic-token-2409', { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  for (const listener of h.chrome.webRequest.onCompleted.listeners) listener({
    url: 'https://xingchiapi.com/api/v1/lottery', tabId: 8, initiator: 'https://xingchiapi.com', statusCode: 200, method: 'GET',
  });
  gate.resolve(); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1, 'Read the new ticket after the older empty response');
  assert.equal(h.requests.filter((r) => r.path === '/user/checkin').length, 0);
});

test('a ticket event during refresh-all survives a stale empty response and rechecks after refresh', { timeout: 3000 }, async () => {
  const gate = deferred(); const entered = deferred(); let hold = false;
  const empty = { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 };
  const h = await harness({ route: async (r) => {
    if (hold && r.path === '/lottery') {
      hold = false; entered.resolve(); await gate.promise;
      return response(empty);
    }
  } });
  await h.add(2415, undefined, undefined, true);
  h.claimed.set('synthetic-token-2415', true);
  h.lottery.set('synthetic-token-2415', { ...empty });
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0; hold = true;
  await h.send({ type: 'accounts:refresh' }); await entered.promise;
  h.lottery.set('synthetic-token-2415', { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  for (const listener of h.chrome.webRequest.onCompleted.listeners) listener({
    url: 'https://xingchiapi.com/api/v1/lottery', tabId: 8, initiator: 'https://xingchiapi.com', statusCode: 200, method: 'GET',
  });
  await tick();
  const delayed = h.alarms.get('xingchi.tickets');
  assert.ok(delayed, 'A source event must not disappear behind the refresh queue');
  h.advance(30001);
  for (const listener of h.chrome.alarms.onAlarm.listeners) listener(delayed);
  await tick();
  assert.ok(h.alarms.get('xingchi.tickets').when > delayed.when, 'An unfinished refresh keeps the recheck scheduled');
  gate.resolve(); await h.idle();
  assert.ok(h.requests.every((r) => r.method === 'GET'), 'Refresh still only reads');
  h.advance(30001); await h.emit(h.chrome.alarms.onAlarm, h.alarms.get('xingchi.tickets'));
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
});

test('a ticket event deferred behind consecutive manual refreshes keeps a scheduled recheck', { timeout: 3000 }, async () => {
  const gate = deferred(); const entered = deferred(); let hold = false;
  const h = await harness({ route: async (r) => {
    if (hold && r.path === '/user/profile' && r.token === 'synthetic-token-2418') {
      hold = false; entered.resolve(); await gate.promise;
    }
  } });
  for (const id of [2418, 2419, 2420]) {
    await h.add(id, undefined, undefined, true);
    h.claimed.set(`synthetic-token-${id}`, true);
    h.lottery.set(`synthetic-token-${id}`, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
  }
  await h.send({ type: 'automation:wake' }); await h.idle();
  h.requests.length = 0; hold = true;
  const first = h.send({ type: 'account:refresh', accountId: '2418' }); await entered.promise;
  h.lottery.set('synthetic-token-2420', { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  for (const listener of h.chrome.webRequest.onCompleted.listeners) listener({
    url: 'https://xingchiapi.com/api/v1/lottery', tabId: 8, initiator: 'https://xingchiapi.com', statusCode: 200, method: 'GET',
  });
  await tick();
  const second = h.send({ type: 'account:refresh', accountId: '2419' }); await tick();
  gate.resolve();
  assert.ok((await first).ok); assert.ok((await second).ok); await h.idle();
  assert.ok(h.requests.every((r) => r.method === 'GET'), 'Both manual refreshes only read');
  const delayed = h.alarms.get('xingchi.tickets');
  assert.ok(delayed, 'The ticket event must stay scheduled when another manual job joins the tail');
  h.advance(30001); await h.emit(h.chrome.alarms.onAlarm, delayed);
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw' && r.token === 'synthetic-token-2420').length, 1);
});

test('a ticket event in the idle cooldown schedules one delayed recheck instead of losing new tickets', async () => {
  const h = await harness();
  await h.add(2412, undefined, undefined, true);
  h.claimed.set('synthetic-token-2412', true);
  h.lottery.set('synthetic-token-2412', { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
  const event = { url: 'https://xingchiapi.com/api/v1/lottery', tabId: 8, initiator: 'https://xingchiapi.com', statusCode: 200, method: 'GET' };
  await h.emit(h.chrome.webRequest.onCompleted, event);
  h.requests.length = 0; h.advance(1000);
  h.lottery.set('synthetic-token-2412', { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  await h.emit(h.chrome.webRequest.onCompleted, event);
  assert.equal(h.requests.length, 0, 'Nearby source events remain coalesced');
  const delayed = [...h.alarms.values()].find((alarm) => alarm.name === 'xingchi.tickets');
  assert.ok(delayed, 'A coalesced ticket event must get a later recheck');
  assert.equal(delayed.periodInMinutes, undefined);
  h.advance(30000); await h.emit(h.chrome.alarms.onAlarm, delayed);
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
});

test('a failed ticket recheck stays invalidated across worker recovery', async () => {
  let offline = false;
  const original = await harness({ route: (r) => { if (offline && r.path === '/user/profile') throw new Error('Offline'); } });
  await original.add(2413, undefined, undefined, true);
  original.claimed.set('synthetic-token-2413', true);
  original.lottery.set('synthetic-token-2413', { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
  await original.send({ type: 'automation:wake' }); await original.idle();
  offline = true;
  await original.emit(original.chrome.tabs.onUpdated, 8, { status: 'complete' }, { url: 'https://xingchiapi.com/dashboard' });
  const h = await harness({ local: original.chrome.storage.local.data });
  h.profiles.set('synthetic-token-2413', { id: 2413 });
  h.lottery.set('synthetic-token-2413', { enabled: true, available_tickets: 1, daily_limit: 10, draws_today: 3, remaining_today: 7 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
  assert.equal(h.requests.filter((r) => r.path === '/user/checkin').length, 0);
});

test('changing the reset timezone invalidates completion checkpoints', async () => {
  const h = await harness({ initialTime: '2026-11-27T16:30:00Z' });
  await h.add(2410, undefined, undefined, true);
  h.claimed.set('synthetic-token-2410', true);
  h.lottery.set('synthetic-token-2410', { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 3 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  await h.send({ type: 'account:automation', accountId: '2410', resetTimezone: 'Asia/Ho_Chi_Minh' });
  h.requests.length = 0;
  h.claimed.set('synthetic-token-2410', false);
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/user/checkin' && r.method === 'POST').length, 1);
});

test('durable completion invalidation overrides a stale session after a timezone change', async () => {
  const original = await harness();
  await original.add(2416); await original.enable('2416');
  await original.send({ type: 'automation:wake' }); await original.idle();
  const staleSession = clone(original.chrome.storage.session.data);
  await original.send({ type: 'account:automation', accountId: '2416', resetTimezone: 'UTC' });
  // Recovery may see committed local metadata before the newer volatile snapshot is written.
  const h = await harness({ local: original.chrome.storage.local.data, session: staleSession });
  h.profiles.set('synthetic-token-2416', { id: 2416 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal((await h.state()).accounts[0].resetTimezone, 'UTC');
  assert.equal(h.requests.filter((r) => r.path === '/user/checkin' && r.method === 'POST').length, 1,
    'An explicit invalidation must not be overwritten by an older session completion');
});

test('legacy session completion is migrated when durable completion metadata is absent', async () => {
  const original = await harness();
  await original.add(2417); await original.enable('2417');
  await original.send({ type: 'automation:wake' }); await original.idle();
  const local = clone(original.chrome.storage.local.data);
  delete local['xingchi.accounts.v1'][0].checkinDoneUntil;
  const h = await harness({ local, session: original.chrome.storage.session.data });
  h.profiles.set('synthetic-token-2417', { id: 2417 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.length, 0, 'A verified legacy completion can still be reused');
});

test('invalid completion checkpoints cannot suppress account work after recovery', async () => {
  const original = await harness(); await original.add(2411, undefined, undefined, true);
  const local = clone(original.chrome.storage.local.data);
  local['xingchi.accounts.v1'][0].checkinDoneUntil = 'synthetic-checkpoint-secret';
  local['xingchi.accounts.v1'][0].spinEmptyUntil = Date.parse('2099-01-01T00:00:00Z');
  const h = await harness({ local });
  h.profiles.set('synthetic-token-2411', { id: 2411 });
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/user/checkin' && r.method === 'POST').length, 1);
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 2);
  assert.ok(!JSON.stringify(withoutTokens(h.chrome.storage.local.data)).includes('synthetic-checkpoint-secret'));
});

test('daily alarms require per-account opt-in and a browser restart restores the saved session', async () => {
  const h = await harness();
  await h.add(1001); await h.add(1002); await h.enable('1002');
  assert.equal(h.alarms.size, 1);
  const alarm = [...h.alarms.values()][0];
  assert.equal(alarm.name, 'xingchi.reset');
  assert.equal(alarm.when, Date.parse('2026-11-27T16:00:30Z'));
  assert.equal(alarm.periodInMinutes, undefined, 'Reset alarms are one-shot calendar deadlines');
  h.requests.length = 0;
  h.chrome.alarms.onAlarm.listeners[0](alarm);
  await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1);
  assert.ok(h.requests.every((request) => request.token === 'synthetic-token-1002'));
  h.chrome.alarms.onAlarm.listeners[0](alarm);
  await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 1, 'An already claimed day must not be claimed again');
  const restarted = await harness({ local: h.chrome.storage.local.data });
  restarted.profiles.set('synthetic-token-1002', { id: 1002, username: 'Synthetic 1002' });
  const state = await restarted.state();
  assert.equal(state.accounts.length, 2);
  assert.ok(state.accounts.every((account) => account.status === 'ready'));
  assert.equal(restarted.requests.length, 0, 'A restart must not replay queued work by itself');
  await restarted.send({ type: 'queue:start' }); await restarted.idle();
  assert.equal(restarted.requests.length, 0, 'A confirmed daily claim remains idle after a same-day browser restart');
  await h.send({ type: 'account:toggle', accountId: '1002', enabled: false });
  assert.equal(h.alarms.size, 0);
});

test('worker recovery replaces the legacy hourly alarm and ignores its late events', async () => {
  const original = await harness();
  await original.add(1003); await original.enable('1003');
  const legacyAlarm = { name: 'xingchi.hourly-checkin', periodInMinutes: 60 };
  const h = await harness({
    local: original.chrome.storage.local.data,
    session: original.chrome.storage.session.data,
    alarms: [legacyAlarm],
  });
  await h.state();
  assert.deepEqual([...h.alarms.values()], [{ name: 'xingchi.reset', when: Date.parse('2026-11-27T16:00:30Z') }]);
  h.profiles.set('synthetic-token-1003', { id: 1003 });
  h.chrome.alarms.onAlarm.listeners[0](legacyAlarm);
  await h.idle();
  assert.equal(h.requests.length, 0);
});

test('an obsolete hourly alarm is removed when no account has opted in', async () => {
  const h = await harness({ alarms: [{ name: 'xingchi.hourly-checkin', periodInMinutes: 60 }] });
  await h.state();
  assert.equal(h.alarms.size, 0);
});

test('worker recovery migrates the relative daily timer to the next calendar reset', async () => {
  const original = await harness();
  await original.add(1004); await original.enable('1004');
  const dailyAlarm = { name: 'xingchi.daily-checkin', periodInMinutes: 1440, scheduledTime: 1795856400000 };
  const h = await harness({ local: original.chrome.storage.local.data, session: original.chrome.storage.session.data, alarms: [dailyAlarm] });
  await h.state();
  assert.deepEqual([...h.alarms.values()], [{ name: 'xingchi.reset', when: Date.parse('2026-11-27T16:00:30Z') }]);
  assert.equal(h.requests.length, 0, 'A worker wake alone must not replay a mutation');
});

test('midnight is scheduled in the selected source timezone rather than 24 hours from enable', async () => {
  const h = await harness(); await h.add(1301);
  h.setTime('2026-11-27T16:55:00Z');
  const settings = await h.send({ type: 'account:automation', accountId: '1301', resetTimezone: 'Asia/Ho_Chi_Minh' });
  assert.equal(settings.ok, true);
  await h.enable('1301');
  assert.equal([...h.alarms.values()][0].when, Date.parse('2026-11-27T17:00:30Z'));
  await h.send({ type: 'automation:wake', accountId: '1301' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1);
  h.setTime('2026-11-27T17:00:31Z'); h.claimed.set('synthetic-token-1301', false);
  await h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.reset' });
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 2, 'A new source day can claim again after five minutes');
  assert.equal([...h.alarms.values()][0].when, Date.parse('2026-11-28T17:00:30Z'));
});

test('an explicit checkin reset timestamp overrides the timezone fallback and startup catches up', async () => {
  let claimed = true;
  const h = await harness({ route: (r) => r.path === '/user/checkin' ? response({ enabled: true, claimed_today: r.method === 'POST' ? (claimed = true) : claimed, next_reset_at: '2026-11-27T10:00:00Z' }) : undefined });
  await h.add(1302); await h.enable('1302');
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal([...h.alarms.values()][0].when, Date.parse('2026-11-27T10:00:30Z'));
  h.setTime('2026-11-27T12:00:00Z'); claimed = false;
  await h.emit(h.chrome.runtime.onStartup);
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1);
});

test('automation options validate input, persist by account and default spins to enabled', async () => {
  const h = await harness(); await h.add(1303, undefined, undefined, true);
  assert.equal((await h.state()).accounts[0].spinEnabled, true);
  for (const fields of [{ spinEnabled: 'true' }, { resetTimezone: 'Unknown/Zone' }, {}]) {
    assert.equal((await h.send({ type: 'account:automation', accountId: '1303', ...fields })).ok, false);
  }
  assert.equal((await h.send({ type: 'account:automation', accountId: '1303', spinEnabled: true, resetTimezone: 'UTC' })).ok, true);
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  const account = (await restored.state()).accounts[0];
  assert.equal(account.spinEnabled, true); assert.equal(account.resetTimezone, 'UTC');
});

test('event automation consumes only existing tickets and respects its independent spin opt-in', async () => {
  const h = await harness(); await h.add(1304); await h.add(1305);
  await h.send({ type: 'account:automation', accountId: '1304', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); const state = await h.idle();
  assert.deepEqual(h.requests.filter((r) => r.method === 'POST').map((r) => [r.path, r.token]), [
    ['/lottery/draw', 'synthetic-token-1304'], ['/lottery/draw', 'synthetic-token-1304'],
  ]);
  assert.ok(!h.requests.some((r) => r.path === '/user/checkin'));
  assert.equal(state.accounts[0].lastSpinResult.count, 2);
  assert.equal(state.accounts[0].dashboard.lottery.available_tickets, 0);
  assert.equal(state.accounts[0].spinPending, false);
  assert.ok(!JSON.stringify(withoutTokens(h.chrome.storage.local.data)).includes('synthetic-token'));
});

for (const [name, status] of [
  ['no tickets', { enabled: true, available_tickets: 0, remaining_today: 7, draws_today: 3 }],
  ['daily limit', { enabled: true, available_tickets: 2, daily_limit: 10, remaining_today: 0, draws_today: 10 }],
  ['disabled station', { enabled: false, available_tickets: 2, remaining_today: 7, draws_today: 3 }],
  ['unknown eligibility', { enabled: true, available_tickets: 2 }],
]) test(`automatic spins never POST with ${name}`, async () => {
  const h = await harness({ route: (r) => r.path === '/lottery' ? response(status) : undefined });
  await h.add(1306); assert.equal((await h.send({ type: 'account:automation', accountId: '1306', spinEnabled: true })).ok, true);
  assert.equal((await h.send({ type: 'automation:wake' })).ok, true); await h.idle();
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 0);
});

test('completed source requests trigger automation while extension and untrusted requests cannot', async () => {
  const h = await harness(); await h.add(1307);
  await h.send({ type: 'account:automation', accountId: '1307', spinEnabled: true }); h.requests.length = 0;
  const details = { url: 'https://xingchiapi.com/api/v1/lottery', tabId: 8, initiator: 'https://xingchiapi.com', statusCode: 200 };
  for (const override of [{ tabId: -1 }, { initiator: 'chrome-extension://synthetic-extension' }, { initiator: 'https://attacker.invalid' }, { statusCode: 500 }, { url: 'https://xingchiapi.com/api/v1/keys' }]) {
    await h.emit(h.chrome.webRequest.onCompleted, { ...details, ...override });
  }
  assert.equal(h.requests.length, 0);
  await h.emit(h.chrome.webRequest.onCompleted, details);
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 2);
  const count = h.requests.length;
  await h.emit(h.chrome.webRequest.onCompleted, details);
  assert.equal(h.requests.length, count, 'Repeated source events are coalesced within the cooldown');
});

test('a metadata change or source navigation wakes automation without a repeating poll', async () => {
  const h = await harness(); await h.add(1308); await h.enable('1308'); h.requests.length = 0;
  await h.emit(h.chrome.storage.onChanged, { 'xingchi.accounts.v1': { newValue: h.chrome.storage.local.data['xingchi.accounts.v1'] } }, 'local');
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1);
  h.advance(31000); h.requests.length = 0;
  await h.emit(h.chrome.tabs.onUpdated, 10, { status: 'complete' }, { url: 'https://xingchiapi.com/dashboard' });
  assert.equal(h.requests.filter((r) => r.path === '/user/checkin').length, 0, 'A confirmed daily claim is cached until reset');
  assert.ok([...h.alarms.values()].every((alarm) => !alarm.periodInMinutes));
});

test('simultaneous automation events do not overlap spin POSTs', async () => {
  const gate = deferred(); let hold = true;
  const h = await harness({ route: async (r) => { if (hold && r.path === '/lottery') await gate.promise; } });
  await h.add(1309); await h.send({ type: 'account:automation', accountId: '1309', spinEnabled: true });
  await Promise.all([h.send({ type: 'automation:wake' }), h.send({ type: 'automation:wake' }), h.send({ type: 'queue:start' })]);
  hold = false; gate.resolve(); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 2);
});

test('uncertain draws persist an intent across worker recovery and require proof or explicit resume', async () => {
  const h = await harness({ route: (r) => { if (r.path === '/lottery/draw') throw new Error('Synthetic response lost'); } });
  await h.add(1310); await h.send({ type: 'account:automation', accountId: '1310', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); let state = await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
  assert.equal(state.accounts[0].spinPending, true);
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  restored.profiles.set('synthetic-token-1310', { id: 1310 });
  await restored.send({ type: 'automation:wake' }); state = await restored.idle();
  assert.equal(restored.requests.filter((r) => r.method === 'POST').length, 0);
  assert.equal(state.accounts[0].lastSpinResult.kind, 'uncertain');
  assert.equal((await restored.send({ type: 'spin:resume', accountId: '1310' })).ok, true); await restored.idle();
  assert.equal(restored.requests.filter((r) => r.path === '/lottery/draw').length, 2);
});

test('stop before a spin POST prevents ticket consumption', async () => {
  const gate = deferred(); const entered = deferred();
  const h = await harness({ route: async (r) => { if (r.path === '/lottery') { entered.resolve(); await gate.promise; } } });
  await h.add(1311); assert.equal((await h.send({ type: 'account:automation', accountId: '1311', spinEnabled: true })).ok, true);
  assert.equal((await h.send({ type: 'automation:wake' })).ok, true); await entered.promise;
  await h.send({ type: 'queue:stop' }); gate.resolve(); await h.idle();
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 0);
});

test('automation keeps a future reset alarm armed while a queue job is in flight', async () => {
  const entered = deferred(); const gate = deferred();
  const h = await harness({ route: async (r) => {
    if (r.path === '/user/checkin' && r.method === 'GET') { entered.resolve(); await gate.promise; }
  } });
  await h.add(1432); await h.enable('1432'); h.requests.length = 0;
  await h.send({ type: 'automation:wake' }); await entered.promise;
  const during = [...h.alarms.values()].find((alarm) => alarm.name === 'xingchi.reset');
  assert.ok(during && during.when > Date.parse('2026-11-27T09:00:00Z'), 'Keep a future recovery alarm during work');
  gate.resolve(); await h.idle();
});

test('spin intent only persists a validated reset timestamp and never stores a token-like value', async () => {
  const h = await harness({ route: (r) => r.path === '/lottery' ? response({
    enabled: true, available_tickets: 1, daily_limit: 2, draws_today: 0, reset_at: 'synthetic-reset-token-1433',
  }) : undefined });
  await h.add(1433); await h.send({ type: 'account:automation', accountId: '1433', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); await h.idle();
  const metadata = JSON.stringify(h.chrome.storage.local.data);
  assert.ok(!metadata.includes('synthetic-reset-token-1433'));
  assert.ok(!metadata.includes('reset_at'));
});

test('spin intent rejects parseable non-ISO reset timestamps before durable storage', async () => {
  const untrustedReset = 'Nov 30, 2026 00:00:00 +08:00';
  const h = await harness({ route: (r) => {
    if (r.path === '/lottery' && r.method === 'GET') return response({
      enabled: true, available_tickets: 1, daily_limit: 2, draws_today: 0, reset_at: untrustedReset,
    });
    if (r.path === '/lottery/draw') throw new Error('Synthetic response lost');
  } });
  await h.add(1434); await h.send({ type: 'account:automation', accountId: '1434', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
  assert.equal((await h.state()).accounts[0].spinPending, true);
  assert.ok(!JSON.stringify(h.chrome.storage.local.data).includes(untrustedReset));
});

test('worker recovery sanitizes token-like resetAt from persisted spin intents', async () => {
  const h = await harness(); await h.add(1435);
  const local = clone(h.chrome.storage.local.data);
  const entry = local['xingchi.accounts.v1'].find((account) => account.accountId === '1435');
  entry.spinPending = { tickets: 1, draws: 0, used: 0, resetAt: 'synthetic-token-restored-reset', at: Date.parse('2026-11-27T09:00:00Z') };
  const restored = await harness({ local, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  assert.equal((await restored.send({ type: 'account:automation', accountId: '1435', spinEnabled: true })).ok, true);
  assert.ok(!JSON.stringify(restored.chrome.storage.local.data).includes('synthetic-token-restored-reset'));
  assert.equal((await restored.state()).accounts[0].spinPending, true);
});

test('removed manual token import cannot create or replace any connection', async () => {
  const h = await harness();
  await h.send({ type: 'account:add' });
  const before = (await h.state()).pending;
  h.profiles.set('synthetic-manual-1401', { id: 1401 });
  const result = await h.send({ type: 'account:manual', token: 'synthetic-manual-1401' });
  assert.equal(result.ok, false);
  assert.equal(result.error.code, 'INVALID_MESSAGE');
  assert.deepEqual((await h.state()).pending, before);
  assert.equal(h.requests.length, 0);
  assert.ok(!JSON.stringify([h.chrome.storage.local.data, h.chrome.storage.session.data]).includes('synthetic-manual-1401'));
});

test('a zero daily limit is unlimited and does not trust remaining_today as a hard cap', async () => {
  let status = { enabled: true, available_tickets: 2, daily_limit: 0, draws_today: 31, remaining_today: 0, used_tickets: 8, reset_at: '2026-11-30T16:00:00Z' };
  const h = await harness({ route: (r) => {
    if (r.path === '/lottery' && r.method === 'GET') return response(status);
    if (r.path === '/lottery/draw') {
      status = { ...status, available_tickets: status.available_tickets - 1, draws_today: status.draws_today + 1, used_tickets: status.used_tickets + 1 };
      return response({ prize_index: 0 });
    }
  } });
  await h.add(1431); await h.send({ type: 'account:automation', accountId: '1431', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); const state = await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 2);
  assert.equal(state.accounts[0].lastSpinResult.count, 2);
  assert.equal(state.accounts[0].spinPending, false);
});

test('website tokens outside an explicit connection never verify or expire an unrelated account', async () => {
  const h = await harness();
  await h.add(7001);
  h.requests.length = 0;
  for (const token of ['synthetic-foreign-valid', 'synthetic-foreign-expired']) {
    h.profiles.set('synthetic-foreign-valid', { id: 7999 });
    await h.dispatch({ type: 'site:token-detected', token }, {
      id: h.chrome.runtime.id, frameId: 0, tab: { id: 91 }, url: 'https://xingchiapi.com/dashboard',
    });
  }
  const state = await h.state();
  assert.equal(state.accounts[0].status, 'ready');
  assert.equal(state.pending, null);
  assert.equal(h.requests.length, 0);
  assert.equal(h.chrome.storage.local.data[tokenKey('7001')], 'synthetic-token-7001');
});

const siteSender = (h, tabId) => ({ id: h.chrome.runtime.id, frameId: 0, tab: { id: tabId }, url: 'https://xingchiapi.com/dashboard' });
async function reportSiteToken(h, tab, token, refreshToken) {
  const candidate = h.chrome.storage.session.data['xingchi.pending.v1'];
  await h.dispatch({ type: 'site:token-detected', token, refreshToken, nonce: candidate?.nonce }, siteSender(h, tab.id));
}

for (const origin of ['other-tab', 'other-frame', 'other-extension', 'other-origin', 'stale-nonce']) {
  test(`connection ignores a website session from ${origin}`, async () => {
    const h = await harness();
    await h.send({ type: 'account:add' });
    const tab = [...h.tabs.values()].at(-1);
    h.profiles.set('synthetic-foreign-7002', { id: 7002 });
    const candidate = h.chrome.storage.session.data['xingchi.pending.v1'];
    const sender = siteSender(h, tab.id);
    if (origin === 'other-tab') sender.tab.id++;
    if (origin === 'other-frame') sender.frameId = 1;
    if (origin === 'other-extension') sender.id = 'external-extension';
    if (origin === 'other-origin') sender.url = 'https://example.invalid/dashboard';
    await h.dispatch({ type: 'site:token-detected', token: 'synthetic-foreign-7002', nonce: origin === 'stale-nonce' ? 'stale' : candidate.nonce }, sender);
    assert.equal(h.requests.length, 0);
    assert.equal((await h.state()).pending.accountId, null);
  });
}

test('a bound website session waits for confirmation and cannot be replaced by another token', async () => {
  const h = await harness();
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  h.profiles.set('synthetic-bound-7003', { id: 7003, email: 'bound@example.invalid' });
  h.profiles.set('synthetic-replacement-7004', { id: 7004 });
  await reportSiteToken(h, tab, 'synthetic-bound-7003', 'synthetic-refresh-7003');
  const before = await h.state();
  assert.equal(before.pending.accountId, '7003');
  assert.equal(before.pending.tabId, tab.id);
  assert.equal(before.accounts.length, 0);
  assert.equal(h.requests.filter(r => r.method === 'POST').length, 0);
  await reportSiteToken(h, tab, 'synthetic-replacement-7004');
  assert.deepEqual((await h.state()).pending, before.pending);
  assert.equal(h.requests.filter(r => r.token === 'synthetic-replacement-7004').length, 0);
  const confirmed = await h.send({ type: 'account:confirm', accountId: '7003', label: 'Bound' });
  assert.equal(confirmed.ok, true);
  assert.equal(confirmed.state.accounts[0].enabled, true);
  assert.equal(confirmed.state.accounts[0].spinEnabled, true);
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.7003'], 'synthetic-refresh-7003');
});

test('a failed bound login leaves every saved session and candidate identity unchanged', async () => {
  const h = await harness();
  await h.add(7005, undefined, undefined, false, 'synthetic-refresh-7005');
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  await reportSiteToken(h, tab, 'synthetic-expired-login');
  const state = await h.state();
  assert.equal(state.accounts[0].status, 'ready');
  assert.equal(state.pending.accountId, null);
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.7005'], 'synthetic-refresh-7005');
});

for (const trigger of ['read', 'confirm', 'alarm', 'restart']) {
  test(`expired connection is removed with its temporary credentials on ${trigger}`, async () => {
    const h = await harness();
    await h.send({ type: 'account:add' });
    const tab = [...h.tabs.values()].at(-1);
    tab.token = 'synthetic-expiring-7006';
    h.profiles.set(tab.token, { id: 7006 });
    await h.send({ type: 'account:capture' });
    h.advance(11 * 60 * 1000);
    let active = h;
    if (trigger === 'restart') active = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()], initialTime: '2026-11-27T09:11:00Z' });
    if (trigger === 'confirm') {
      const result = await h.send({ type: 'account:confirm', accountId: '7006' });
      assert.equal(result.error.code, 'CAPTURE_EXPIRED');
    }
    if (trigger === 'alarm') await h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.capture' });
    const state = await active.state();
    assert.equal(state.pending, null);
    assert.equal(state.connectionError?.code, 'CAPTURE_EXPIRED');
    assert.equal(active.chrome.storage.session.data['xingchi.pending.v1'], undefined);
    assert.ok(!JSON.stringify([state, active.chrome.storage.local.data, active.chrome.storage.session.data]).includes('synthetic-expiring-7006'));
    assert.equal(state.accounts.length, 0);
  });
}

test('legacy manual candidates are discarded without losing previously saved accounts', async () => {
  const h = await harness();
  await h.add(7007);
  const restored = await harness({ local: h.chrome.storage.local.data, session: {
    'xingchi.pending.v1': { tabId: null, nonce: 'legacy', expiresAt: Date.parse('2026-11-27T09:10:00Z'), accountId: '7008', identity: { id: '7008' }, token: 'synthetic-legacy-manual' },
  } });
  const state = await restored.state();
  assert.equal(state.accounts[0].accountId, '7007');
  assert.equal(state.pending, null);
  assert.equal(restored.chrome.storage.session.data['xingchi.pending.v1'], undefined);
  assert.equal(restored.requests.length, 0);
});

test('website permission waits for login tab cleanup to finish', async () => {
  const h = await harness({ deferTabLoad: true });
  const adding = h.send({ type: 'account:add' });
  for (let n = 0; n < 30 && h.tabs.size === 0; n++) await tick();
  const tab = [...h.tabs.values()].at(-1);
  const before = await h.send({ type: 'site:capture-check' }, siteSender(h, tab.id));
  assert.equal(before, null, 'A stale website session cannot be read while cleanup is pending');
  h.completeTab(tab.id);
  assert.equal((await adding).ok, true);
  const after = await h.send({ type: 'site:capture-check' }, siteSender(h, tab.id));
  assert.equal(after.nonce, h.chrome.storage.session.data['xingchi.pending.v1'].nonce);
});

test('expired profile verification cannot restore a candidate or its credentials', async () => {
  const gate = deferred(); let requested = false;
  const h = await harness({ route: r => {
    if (r.path === '/user/profile') { requested = true; return gate.promise; }
  } });
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1); tab.token = 'synthetic-delayed-7010';
  const capturing = h.send({ type: 'account:capture' });
  for (let n = 0; n < 30 && !requested; n++) await tick();
  assert.equal(requested, true);
  h.advance(11 * 60 * 1000);
  assert.equal((await h.state()).pending, null);
  gate.resolve(response({ id: 7010 }));
  assert.equal((await capturing).error.code, 'CAPTURE_EXPIRED');
  assert.equal(h.chrome.storage.session.data['xingchi.pending.v1'], undefined);
  assert.equal((await h.state()).accounts.length, 0);
});

test('registration progress is accepted only from the active registration tab', async () => {
  const h = await harness();
  await h.send({ type: 'account:register', email: 'synthetic@example.invalid', password: 'test-password' });
  const tab = [...h.tabs.values()].at(-1);
  await h.dispatch({ type: 'register:progress', nonce: h.chrome.storage.session.data['xingchi.pending.v1'].nonce, code: 'success', hasSession: true }, siteSender(h, tab.id + 1));
  assert.equal((await h.state()).register.code, 'opened');
  await h.dispatch({ type: 'register:progress', nonce: h.chrome.storage.session.data['xingchi.pending.v1'].nonce, code: 'filled' }, siteSender(h, tab.id));
  assert.equal((await h.state()).register.code, 'filled');
});

test('relogin intent survives worker recovery and reconnects only its selected account', async () => {
  const h = await harness(); await h.add(7011);
  h.profiles.delete('synthetic-token-7011');
  await h.send({ type: 'account:refresh', accountId: '7011' });
  await h.send({ type: 'account:relogin', accountId: '7011' });
  const login = [...h.tabs.values()].at(-1);
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  restored.profiles.set('synthetic-recovered-7011', { id: 7011 });
  await reportSiteToken(restored, login, 'synthetic-recovered-7011', 'synthetic-refresh-7011');
  const state = await restored.state();
  assert.equal(state.accounts[0].status, 'ready');
  assert.equal(state.pending, null);
  assert.equal(restored.chrome.storage.local.data['xingchi.refresh.7011'], 'synthetic-refresh-7011');
});

for (const cancel of ['expiry', 'closed-tab']) {
  test(`relogin cannot commit credentials after ${cancel} during a delayed storage write`, async () => {
    const h = await harness(); await h.add(7012);
    h.profiles.delete('synthetic-token-7012');
    await h.send({ type: 'account:refresh', accountId: '7012' });
    await h.send({ type: 'account:relogin', accountId: '7012' });
    const tab = [...h.tabs.values()].at(-1);
    h.profiles.set('synthetic-late-7012', { id: 7012 });
    const gate = deferred(); let writing = false;
    const original = h.chrome.storage.local.set;
    h.chrome.storage.local.set = async values => {
      if (values[tokenKey('7012')] === 'synthetic-late-7012') { writing = true; await gate.promise; }
      return original(values);
    };
    const receiving = reportSiteToken(h, tab, 'synthetic-late-7012', 'synthetic-late-refresh-7012');
    for (let n = 0; n < 30 && !writing; n++) await tick();
    assert.equal(writing, true);
    let canceling;
    if (cancel === 'expiry') {
      h.advance(11 * 60 * 1000);
      canceling = h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.capture' });
    } else canceling = h.emit(h.chrome.tabs.onRemoved, tab.id);
    await tick();
    gate.resolve(); await Promise.all([receiving, canceling]);
    for (let n = 0; n < 20; n++) await tick();
    const state = await h.state();
    assert.equal(state.accounts[0].status, 'expired');
    assert.equal(h.chrome.storage.local.data[tokenKey('7012')], undefined);
    assert.equal(h.chrome.storage.local.data['xingchi.refresh.7012'], undefined);
    assert.equal(state.pending, null);
    if (cancel === 'expiry') assert.equal(state.connectionError.code, 'CAPTURE_EXPIRED');
  });
}

test('old connection cleanup cannot erase the expiry alarm of a newer connection', async () => {
  const h = await harness(); await h.send({ type: 'account:add' });
  h.advance(11 * 60 * 1000);
  const gate = deferred(); let clearing = false;
  const original = h.chrome.alarms.clear;
  h.chrome.alarms.clear = async name => {
    if (name === 'xingchi.capture' && !clearing) { clearing = true; await gate.promise; }
    return original(name);
  };
  const expiring = h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.capture' });
  for (let n = 0; n < 30 && !clearing; n++) await tick();
  assert.equal(clearing, true);
  const adding = h.send({ type: 'account:add' });
  await tick(); await tick();
  gate.resolve(); await Promise.all([expiring, adding]);
  const candidate = (await h.state()).pending;
  assert.ok(candidate);
  assert.equal(h.alarms.get('xingchi.capture')?.when, candidate.expiresAt);
});

test('worker recovery never grants website access before login cleanup completed', async () => {
  const h = await harness({ deferTabLoad: true });
  const adding = h.send({ type: 'account:add' });
  for (let n = 0; n < 30 && !h.chrome.storage.session.data['xingchi.pending.v1']; n++) await tick();
  const tab = [...h.tabs.values()].at(-1);
  assert.equal(h.injected.length, 0);
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  const permit = await restored.send({ type: 'site:capture-check' }, siteSender(restored, tab.id));
  h.completeTab(tab.id); await adding;
  assert.equal(permit, null);
  assert.equal((await restored.state()).pending, null);
});

test('canceled reconnection confirmation restores the previously saved session pair', async () => {
  const h = await harness();
  await h.add(7013, 'synthetic-original-7013', 'Original', false, 'synthetic-original-refresh-7013');
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-replacement-7013'; tab.refreshToken = 'synthetic-replacement-refresh-7013';
  h.profiles.set(tab.token, { id: 7013 });
  await h.send({ type: 'account:capture' });
  const gate = deferred(); let writing = false;
  const original = h.chrome.storage.local.set;
  h.chrome.storage.local.set = async values => {
    if (values[tokenKey('7013')] === tab.token) { writing = true; await gate.promise; }
    return original(values);
  };
  const confirming = h.send({ type: 'account:confirm', accountId: '7013', label: 'Changed' });
  for (let n = 0; n < 30 && !writing; n++) await tick();
  assert.equal(writing, true);
  const canceling = h.emit(h.chrome.tabs.onRemoved, tab.id);
  await tick(); gate.resolve();
  const [result] = await Promise.all([confirming, canceling]);
  assert.equal(result.ok, false);
  const state = await h.state();
  assert.equal(state.accounts[0].status, 'ready');
  assert.equal(state.accounts[0].label, 'Original');
  assert.equal(h.chrome.storage.local.data[tokenKey('7013')], 'synthetic-original-7013');
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.7013'], 'synthetic-original-refresh-7013');
});

test('reconnecting through login preserves disabled automation choices and the refresh pair', async () => {
  const h = await harness();
  await h.add(1404, undefined, undefined, false, 'synthetic-original-refresh-1404');
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-reconnected-1404'; tab.refreshToken = 'synthetic-new-refresh-1404';
  h.profiles.set(tab.token, { id: 1404 });
  assert.equal((await h.send({ type: 'account:capture' })).ok, true);
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.1404'], 'synthetic-original-refresh-1404');
  const result = await h.send({ type: 'account:confirm', accountId: '1404' });
  assert.equal(result.ok, true);
  assert.equal(result.state.accounts[0].enabled, false);
  assert.equal(result.state.accounts[0].spinEnabled, false);
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.1404'], 'synthetic-new-refresh-1404');
});

test('reconnecting through login preserves both toggles and the unresolved spin intent', async () => {
  const h = await harness({ route: (r) => { if (r.path === '/lottery/draw') throw new Error('Lost reply'); } });
  await h.add(1403); await h.enable('1403');
  await h.send({ type: 'account:automation', accountId: '1403', spinEnabled: true, resetTimezone: 'UTC' });
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal((await h.state()).accounts[0].spinPending, true);
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1); tab.token = 'synthetic-reconnected-1403';
  h.profiles.set(tab.token, { id: 1403 });
  assert.equal((await h.send({ type: 'account:capture' })).ok, true);
  assert.equal((await h.send({ type: 'account:confirm', accountId: '1403' })).ok, true);
  const account = (await h.state()).accounts[0];
  assert.equal(account.enabled, true); assert.equal(account.spinEnabled, true);
  assert.equal(account.resetTimezone, 'UTC'); assert.equal(account.spinPending, true);
});

test('queue rotates from claimed and ticketless accounts to the next account with work', async () => {
  const h = await harness();
  for (const id of [1410, 1411, 1412]) {
    await h.add(id); await h.enable(String(id));
    await h.send({ type: 'account:automation', accountId: String(id), spinEnabled: true });
  }
  h.claimed.set('synthetic-token-1410', true);
  h.lottery.set('synthetic-token-1410', { enabled: true, available_tickets: 0, draws_today: 0, remaining_today: 10 });
  h.profiles.delete('synthetic-token-1411'); h.requests.length = 0;
  await h.send({ type: 'queue:start' }); const state = await h.idle();
  assert.deepEqual(h.requests.filter((r) => r.method === 'POST').map((r) => [r.token, r.path]), [
    ['synthetic-token-1412', '/user/checkin'], ['synthetic-token-1412', '/lottery/draw'], ['synthetic-token-1412', '/lottery/draw'],
  ]);
  assert.equal(state.queue.completed, 3);
  assert.equal(state.accounts[0].lastSpinResult.kind, 'no-tickets', JSON.stringify({ error: state.accounts[0].error, dashboard: state.accounts[0].dashboard?.lottery, lastResult: state.accounts[0].lastResult }));
  assert.equal(state.accounts[1].status, 'expired');
  assert.equal(state.accounts[2].lastSpinResult.count, 2);
});

test('checkin failure does not prevent independent spins or the next account', async () => {
  const h = await harness({ route: (r) => r.token === 'synthetic-token-1413' && r.path === '/user/checkin' ? response(null, 503) : undefined });
  await h.add(1413); await h.add(1414); await h.enable('1413'); await h.enable('1414');
  await h.send({ type: 'account:automation', accountId: '1413', spinEnabled: true });
  await h.send({ type: 'queue:start' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.token === 'synthetic-token-1413' && r.path === '/lottery/draw').length, 2);
  assert.equal(h.requests.filter((r) => r.token === 'synthetic-token-1414' && r.method === 'POST').length, 1);
});

test('resuming a quarantined spin never runs the separately enabled checkin', async () => {
  let loseReply = true;
  const h = await harness({ route: (r) => {
    if (r.path === '/lottery/draw' && loseReply) throw new Error('Synthetic lost draw response');
  } });
  await h.add(2050); await h.enable('2050');
  await h.send({ type: 'account:automation', accountId: '2050', spinEnabled: true });
  h.claimed.set('synthetic-token-2050', true);
  h.lottery.set('synthetic-token-2050', { enabled: true, available_tickets: 1, daily_limit: 1, draws_today: 0, remaining_today: 1 });
  await h.send({ type: 'automation:wake' });
  assert.equal((await h.idle()).accounts[0].spinPending, true);
  loseReply = false;
  h.claimed.set('synthetic-token-2050', false);
  h.setTime('2026-11-28T10:00:00Z');
  h.requests.length = 0;
  const before = (await h.state()).history.filter((entry) => entry.action === 'checkin').length;
  assert.equal((await h.send({ type: 'spin:resume', accountId: '2050' })).ok, true);
  const state = await h.idle();
  assert.deepEqual(h.requests.filter((r) => r.method === 'POST').map((r) => r.path), ['/lottery/draw']);
  assert.equal(h.requests.some((r) => r.path === '/user/checkin'), false);
  assert.equal(state.accounts[0].enabled, true);
  assert.equal(state.accounts[0].spinPending, false);
  assert.equal(state.history.filter((entry) => entry.action === 'checkin').length, before);
});

for (const [name, result, updateWeeklyUsage] of [
  ['prize index', { prize_index: 0 }, false],
  ['prize kind', { prize_kind: 'balance' }, false],
  ['weekly usage without fresh daily allowance', {}, true],
]) test(`stale lottery allowance after ${name} cannot authorize another spin`, async () => {
  let status = { enabled: true, available_tickets: 1, daily_limit: 1, draws_today: 0,
    used_tickets: 3, reset_at: '2026-11-30T16:00:00Z' };
  const route = (r) => {
    if (r.path === '/lottery' && r.method === 'GET') return response(status);
    if (r.path === '/lottery/draw') {
      if (updateWeeklyUsage) status = { ...status, used_tickets: status.used_tickets + 1 };
      return response(result);
    }
  };
  const h = await harness({ route });
  await h.add(2051);
  await h.send({ type: 'account:automation', accountId: '2051', spinEnabled: true });
  await h.send({ type: 'automation:wake' });
  let state = await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
  assert.equal(state.accounts[0].spinPending, true);
  assert.equal(state.accounts[0].lastSpinResult.kind, 'uncertain');
  assert.ok(h.chrome.storage.local.data['xingchi.accounts.v1'][0].spinPending);
  h.advance(31000);
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
  const restored = await harness({ route, local: h.chrome.storage.local.data, session: {}, initialTime: '2026-11-27T09:02:00Z' });
  restored.profiles.set('synthetic-token-2051', { id: 2051 });
  await restored.send({ type: 'automation:wake' });
  state = await restored.idle();
  assert.equal(state.accounts[0].spinPending, true);
  assert.equal(restored.requests.some((r) => r.method === 'POST'), false);
  status = { ...status, available_tickets: 0, draws_today: 1 };
  assert.equal((await restored.send({ type: 'spin:resume', accountId: '2051' })).ok, true);
  state = await restored.idle();
  assert.equal(state.accounts[0].spinPending, false);
  assert.equal(state.accounts[0].lastSpinResult.count, 1);
  assert.equal(restored.requests.some((r) => r.method === 'POST'), false);
});

test('a spin reply without confirmed counter progress is quarantined before another POST', async () => {
  const h = await harness({ route: (r) => r.path === '/lottery/draw' ? response({ id: 900 }) : undefined });
  await h.add(1420); await h.send({ type: 'account:automation', accountId: '1420', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); const state = await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
  assert.equal(state.accounts[0].spinPending, true);
  h.advance(31000); await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
});

test('spin intent is committed before POST and stop during POST retains it on disk', async () => {
  const entered = deferred(); const gate = deferred();
  let h;
  h = await harness({ route: async (r) => {
    if (r.path === '/lottery/draw') {
      assert.ok(h.chrome.storage.local.data['xingchi.accounts.v1'][0].spinPending);
      entered.resolve(); await gate.promise;
    }
  } });
  await h.add(1421); await h.send({ type: 'account:automation', accountId: '1421', spinEnabled: true });
  await h.send({ type: 'automation:wake' }); await entered.promise;
  await h.send({ type: 'queue:stop' }); gate.resolve(); await h.idle();
  assert.equal(h.requests.filter((r) => r.path === '/lottery/draw').length, 1);
  assert.equal((await h.state()).accounts[0].spinPending, true);
  assert.ok(h.chrome.storage.local.data['xingchi.accounts.v1'][0].spinPending);
});

test('unresolved checkin cannot be automatically posted again before reset after worker recovery', async () => {
  const h = await harness({ route: (r) => r.path === '/user/checkin' && r.method === 'POST' ? response({}) : undefined });
  await h.add(1422); await h.enable('1422');
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal(h.requests.filter((r) => r.method === 'POST').length, 1);
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  restored.profiles.set('synthetic-token-1422', { id: 1422 });
  await restored.send({ type: 'automation:wake' }); await restored.idle();
  assert.equal(restored.requests.filter((r) => r.method === 'POST').length, 0);
});

test('the extension popup can read state when opened in its own browser tab', async () => {
  const h = await harness();
  const result = await h.send({ type: 'state:get' }, {
    id: h.chrome.runtime.id, tab: { id: 20 }, url: h.chrome.runtime.getURL('popup.html'),
  });
  assert.equal(result.ok, true);
  assert.deepEqual(result.state.accounts, []);
});

test('other extension resources and external extensions cannot retrieve account state', async () => {
  const h = await harness();
  for (const sender of [
    { id: h.chrome.runtime.id, url: h.chrome.runtime.getURL('site-bridge.js') },
    { id: h.chrome.runtime.id, url: h.chrome.runtime.getURL('popup.html.extra') },
    { id: 'different-extension', url: h.chrome.runtime.getURL('popup.html') },
  ]) {
    const result = await h.send({ type: 'state:get' }, sender);
    assert.equal(result.ok, false);
    assert.equal(result.error.code, 'UNTRUSTED_SENDER');
    assert.equal(result.state, undefined);
  }
});

test('website senders cannot control the queue or retrieve account state', async () => {
  const h = await harness(); await h.add(1101);
  h.requests.length = 0;
  const sender = { id: h.chrome.runtime.id, tab: { id: 10 }, url: 'https://xingchiapi.com/dashboard' };
  assert.equal((await h.send({ type: 'state:get' }, sender)).ok, false);
  assert.equal((await h.send({ type: 'queue:start' }, sender)).ok, false);
  assert.equal((await h.send({ type: 'account:toggle', accountId: '1101', enabled: 'true' })).ok, false);
  assert.equal(h.requests.length, 0);
});

test('the site bridge reads a session only for a permitted connection or trusted explicit capture', async () => {
  const source = await readFile(bridgePath, 'utf8');
  const onMessage = event(); const messages = []; const reads = []; const responses = [];
  let permit = null; let poll;
  const context = vm.createContext({
    chrome: { runtime: { id: 'synthetic-extension', getURL: (path) => `chrome-extension://synthetic-extension/${path}`, onMessage,
      async sendMessage(message) { messages.push(clone(message)); return message.type === 'site:capture-check' ? permit : undefined; } } },
    location: { origin: 'https://xingchiapi.com' },
    localStorage: { getItem(key) { reads.push(key); return 'synthetic-bridge-token'; }, setItem() { assert.fail('No site writes'); } },
    setInterval(callback) { poll = callback; },
  });
  vm.runInContext(source, context, { filename: 'site-bridge.js' });
  await tick();
  assert.equal(reads.length, 0, 'No credentials are read outside a user connection');
  assert.equal(messages.filter(m => m.type === 'site:token-detected').length, 0);
  permit = { nonce: 'synthetic-permit' };
  await poll(); await tick();
  assert.deepEqual(reads, ['auth_token', 'refresh_token']);
  const detected = messages.find(m => m.type === 'site:token-detected');
  assert.deepEqual(detected, { type: 'site:token-detected', token: 'synthetic-bridge-token', refreshToken: 'synthetic-bridge-token', nonce: 'synthetic-permit' });
  await poll(); await tick();
  assert.equal(messages.filter(m => m.type === 'site:token-detected').length, 1);
  reads.length = 0;
  const listener = onMessage.listeners[0];
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'external-extension' }, result => responses.push(result));
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'synthetic-extension', url: 'chrome-extension://synthetic-extension/popup.html' }, result => responses.push(result));
  assert.equal(reads.length, 0);
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'synthetic-extension', url: 'chrome-extension://synthetic-extension/service-worker.js' }, result => responses.push(result));
  assert.deepEqual(reads, ['auth_token', 'refresh_token']);
  assert.equal(responses.at(-1).nonce, 'synthetic-nonce');
  assert.equal(responses.at(-1).refreshToken, 'synthetic-bridge-token');
});

test('an expired access token is renewed with the refresh token and the rotated pair is persisted', async () => {
    let firstCheckin = true;
    const h = await harness({
      route: (record) => {
        if (record.path === '/auth/refresh') {
          return response({ refresh_token: 'synthetic-refresh-3001-new', access_token: 'synthetic-token-3001-new' });
        }
        if (record.path === '/user/checkin' && record.method === 'GET' && firstCheckin) {
          firstCheckin = false;
          return response(null, 401);
        }
        return undefined;
      },
    });
    await h.add(3001, 'synthetic-token-3001', undefined, true, 'synthetic-refresh-3001');
    h.profiles.set('synthetic-token-3001-new', { id: 3001, username: 'Synthetic 3001', email: 'synthetic-3001@example.invalid', balance: 10, token: 'server-echo-secret' });
    h.requests.length = 0;
    await h.send({ type: 'checkin:run', accountId: '3001' });
    await h.idle();
    const refreshCalls = h.requests.filter((request) => request.path === '/auth/refresh');
    assert.equal(refreshCalls.length, 1, 'Refreshes once via /auth/refresh');
    assert.equal(refreshCalls[0].refreshToken, 'synthetic-refresh-3001', 'Sends the stored rotation token');
    const retried = h.requests.find((request) => request.path === '/user/checkin' && request.token === 'synthetic-token-3001-new');
    assert.ok(retried, 'Retries the checkin with the renewed access token');
    assert.equal(h.chrome.storage.local.data[tokenKey('3001')], 'synthetic-token-3001-new', 'Persists the renewed access token');
    assert.equal(h.chrome.storage.local.data['xingchi.refresh.3001'], 'synthetic-refresh-3001-new', 'Persists the rotated refresh token');
    assert.ok(!JSON.stringify([await h.state(), h.broadcasts]).includes('synthetic-refresh-3001-new'), 'Rotated refresh token stays out of snapshots/broadcasts');
  });

test('an expired token mid-spin is renewed and the spin retries with the new access token', async () => {
  let firstLottery = true;
  const h = await harness({
    route: (record) => {
      if (record.path === '/auth/refresh') {
        return response({ refresh_token: 'synthetic-refresh-1307-new', access_token: 'synthetic-token-1307-new' });
      }
      if (record.path === '/lottery' && record.method === 'GET' && firstLottery) {
        firstLottery = false;
        return response(null, 401);
      }
      return undefined;
    },
  });
  await h.add(1307, 'synthetic-token-1307', undefined, false, 'synthetic-refresh-1307');
  h.profiles.set('synthetic-token-1307-new', { id: 1307, username: 'Synthetic 1307', email: 'synthetic-1307@example.invalid', balance: 10, token: 'server-echo-secret' });
  h.requests.length = 0;
  await h.send({ type: 'account:automation', accountId: '1307', spinEnabled: true });
  await h.send({ type: 'automation:wake' });
  await h.idle();
  const refreshCalls = h.requests.filter((r) => r.path === '/auth/refresh');
  assert.equal(refreshCalls.length, 1, 'Refreshes once mid-spin');
  const drew = h.requests.filter((r) => r.path === '/lottery/draw' && r.method === 'POST');
  assert.equal(drew.length, 2, 'Completes both spins after the renewal');
  assert.ok(drew.every((r) => r.token === 'synthetic-token-1307-new'), 'All draws use the renewed access token');
  assert.equal(h.chrome.storage.local.data[tokenKey('1307')], 'synthetic-token-1307-new', 'Persists the renewed access token');
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.1307'], 'synthetic-refresh-1307-new', 'Persists the rotated refresh token');
  assert.ok(!JSON.stringify([await h.state(), h.broadcasts]).includes('synthetic-refresh-1307-new'), 'Rotated refresh token stays out of snapshots/broadcasts');
});

test('activity journal survives browser exit with the volatile area empty and never stores raw credentials', async () => {
  const h = await harness(); await h.add(2001); await h.enable('2001');
  await h.send({ type: 'account:refresh', accountId: '2001' });
  await h.send({ type: 'checkin:run', accountId: '2001' });
  const before = await h.state();
  assert.deepEqual(before.history.map((entry) => entry.outcome), ['claimed', 'refreshed', 'connected']);
  const durable = h.chrome.storage.local.data['xingchi.insights.v1'];
  assert.ok(durable, 'Activity history must be saved to local storage');
  assert.doesNotMatch(JSON.stringify(durable), /synthetic-token|server-echo-secret|@|Synthetic/);
  const restored = await harness({ local: h.chrome.storage.local.data, session: {}, initialTime: '2026-11-27T09:01:00Z' });
  assert.deepEqual((await restored.state()).history, before.history);
  assert.equal((await restored.state()).accounts[0].status, 'ready');
});

test('clearing history does not clear pending intents and removal deletes only the removed account history', async () => {
  const h = await harness({ route: (r) => r.path === '/user/checkin' && r.method === 'POST' ? response({}) : undefined });
  await h.add(2002); await h.add(2003); await h.enable('2002');
  await h.send({ type: 'checkin:run', accountId: '2002' });
  let state = await h.state();
  assert.equal(state.history[0].outcome, 'submitted-unverified');
  const intent = h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinPendingUntil;
  assert.equal((await h.send({ type: 'history:clear' })).ok, true);
  assert.deepEqual((await h.state()).history, []);
  assert.equal(h.chrome.storage.local.data['xingchi.accounts.v1'][0].checkinPendingUntil, intent);
  await h.send({ type: 'account:refresh', accountId: '2003' });
  await h.send({ type: 'account:refresh', accountId: '2002' });
  await h.send({ type: 'account:remove', accountId: '2002' });
  state = await h.state();
  assert.ok(state.history.length > 0);
  assert.ok(state.history.every((entry) => entry.accountId === '2003'));
  assert.doesNotMatch(JSON.stringify(h.chrome.storage.local.data['xingchi.insights.v1']), /2002/);
});

test('the exact dashboard page can read state and refresh all accounts without any automatic POST', async () => {
  const h = await harness(); await h.add(2010); await h.add(2011);
  await h.enable('2010'); await h.enable('2011');
  await h.send({ type: 'account:automation', accountId: '2010', spinEnabled: true });
  h.requests.length = 0;
  const sender = { id: h.chrome.runtime.id, tab: { id: 30 }, url: h.chrome.runtime.getURL('dashboard.html') };
  assert.equal((await h.send({ type: 'state:get' }, sender)).ok, true);
  assert.equal(h.requests.length, 0);
  assert.equal((await h.send({ type: 'accounts:refresh' }, sender)).ok, true);
  const state = await h.idle();
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
  assert.equal(h.requests.filter((request) => request.path === '/usage/stats?period=today').length, 2);
  assert.equal(state.history.filter((entry) => entry.action === 'refresh').length, 2);
  assert.equal(state.history[0].action, 'queue');
  assert.equal(state.history[0].count, 2);
  assert.equal(state.history[0].outcome, 'completed');
  const opens = h.requests.length;
  assert.equal((await h.send({ type: 'dashboard:open' })).ok, true);
  assert.equal([...h.tabs.values()].at(-1).url, h.chrome.runtime.getURL('dashboard.html'));
  assert.equal(h.requests.length, opens);
  for (const url of ['dashboard.html?next=evil', 'dashboard.html.evil', 'dashboard.js']) {
    assert.equal((await h.send({ type: 'history:clear' }, { ...sender, url: h.chrome.runtime.getURL(url) })).ok, false);
  }
});

test('badge counts accounts needing attention while desktop notifications remain disabled by default', async () => {
  const h = await harness(); await h.add(2020);
  const noSession = await harness({ local: { 'xingchi.accounts.v1': h.chrome.storage.local.data['xingchi.accounts.v1'] } });
  const state = await noSession.state();
  assert.deepEqual(state.alerts, [{ accountId: '2020', code: 'NEEDS_LOGIN' }]);
  assert.equal(state.alertSettings.desktop, false);
  assert.equal(noSession.badges.at(-1)?.text, '1');
  assert.equal(noSession.notices.length, 0);
});

test('desktop alerts require actual optional permission, persist opt-in and deduplicate across worker recovery', async () => {
  const h = await harness(); await h.add(2021);
  await h.send({ type: 'account:refresh', accountId: '2021' });
  const settings = { desktop: true, lowBalance: 20, quietStart: 0, quietEnd: 0 };
  assert.equal((await h.send({ type: 'alerts:configure', ...settings })).ok, false);
  assert.equal((await h.state()).alertSettings.desktop, false);
  h.chrome.permissions.granted = true;
  assert.equal((await h.send({ type: 'alerts:configure', ...settings })).ok, true);
  assert.equal(h.notices.length, 1);
  // Badge giờ ưu tiên tổng vé quay khả dụng (mock mặc định 2), không phải số alert.
  assert.equal(h.badges.at(-1).text, '2');
  assert.doesNotMatch(JSON.stringify(h.notices), /synthetic-token|Synthetic|@example/);
  await h.send({ type: 'account:refresh', accountId: '2021' });
  assert.equal(h.notices.length, 1);
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()],
    notificationsGranted: true, initialTime: '2026-11-27T10:00:00Z' });
  assert.equal((await restored.state()).alertSettings.desktop, true);
  assert.equal(restored.notices.length, 0, 'The same unresolved alert is not sent again after worker restart');
  await restored.emit(restored.chrome.notifications.onClicked, 'xingchi.summary');
  assert.equal([...restored.tabs.values()].at(-1).url, restored.chrome.runtime.getURL('dashboard.html'));
});

test('quiet hours suppress desktop notices but keep badge and journal available', async () => {
  const h = await harness({ notificationsGranted: true }); await h.add(2022);
  await h.send({ type: 'account:refresh', accountId: '2022' });
  assert.equal((await h.send({ type: 'alerts:configure', desktop: true, lowBalance: 20, quietStart: 0, quietEnd: 23 })).ok, true);
  assert.equal(h.notices.length, 0);
  // Badge giờ ưu tiên tổng vé quay khả dụng (mock mặc định 2), không phải số alert.
  assert.equal(h.badges.at(-1).text, '2');
  assert.ok((await h.state()).history.length > 0);
  assert.equal((await h.send({ type: 'alerts:configure', desktop: false, lowBalance: -1, quietStart: 0, quietEnd: 0 })).ok, false);
});

test('usage freshness is attached to the usage GET rather than unrelated checkin work', async () => {
  const h = await harness(); await h.add(2030); await h.enable('2030');
  await h.send({ type: 'account:refresh', accountId: '2030' });
  const before = (await h.state()).accounts[0].usageCheckedAt;
  assert.equal(before, '2026-11-27T09:00:00.000Z');
  h.advance(86400000);
  await h.send({ type: 'checkin:run', accountId: '2030' });
  const account = (await h.state()).accounts[0];
  assert.notEqual(account.lastCheckedAt, before);
  assert.equal(account.usageCheckedAt, before);
});

test('journal records the actual reset trigger for both account results and queue summary', async () => {
  const h = await harness(); await h.add(2040); await h.enable('2040');
  const state = await h.emit(h.chrome.alarms.onAlarm, { name: 'xingchi.reset' });
  assert.equal(state.history.find((entry) => entry.action === 'checkin').source, 'reset');
  assert.equal(state.history[0].action, 'queue');
  assert.equal(state.history[0].source, 'reset');
});

test('unreadable spin eligibility is an actionable alert and cannot make a batch look successful', async () => {
  const h = await harness(); await h.add(2041);
  await h.send({ type: 'account:automation', accountId: '2041', spinEnabled: true });
  h.lottery.set('synthetic-token-2041', { enabled: true, available_tickets: 2 });
  await h.send({ type: 'queue:start' });
  const state = await h.idle();
  assert.deepEqual(state.alerts, [{ accountId: '2041', code: 'SPIN_UNKNOWN' }]);
  assert.equal(state.history.find((entry) => entry.action === 'spin').outcome, 'error');
  assert.equal(state.history[0].outcome, 'partial');
  assert.equal(h.requests.filter((request) => request.method === 'POST').length, 0);
});

test('stopping a read-only refresh-all aborts the active GET and prevents the next account', async () => {
  const entered = deferred(); const gate = deferred(); let held = false;
  const h = await harness({ route: async (request) => {
    if (held && request.path === '/user/profile') { entered.resolve(); await gate.promise; }
  } });
  await h.add(2042); await h.add(2043); h.requests.length = 0; held = true;
  await h.send({ type: 'accounts:refresh' }); await entered.promise;
  await h.send({ type: 'queue:stop' }); gate.resolve();
  const state = await h.idle();
  assert.equal(h.requests.some((request) => request.token === 'synthetic-token-2043'), false);
  assert.equal(state.history[0].action, 'queue');
  assert.equal(state.history[0].outcome, 'cancelled');
  assert.equal(h.requests.some((request) => request.method === 'POST'), false);
});

test('notification incidents resolve only after evidence and a new low balance respects the cooldown', async () => {
  const h = await harness({ notificationsGranted: true }); await h.add(2044);
  await h.send({ type: 'alerts:configure', desktop: true, lowBalance: 20, quietStart: 0, quietEnd: 0 });
  await h.send({ type: 'account:refresh', accountId: '2044' });
  assert.equal(h.notices.length, 1);
  h.profiles.get('synthetic-token-2044').balance = 25;
  await h.send({ type: 'account:refresh', accountId: '2044' });
  // Không còn alert, nhưng badge vẫn hiển thị số vé quay khả dụng (2).
  assert.equal(h.badges.at(-1).text, '2');
  h.profiles.get('synthetic-token-2044').balance = 5;
  await h.send({ type: 'account:refresh', accountId: '2044' });
  assert.equal(h.notices.length, 1, 'A new incident inside five minutes is batched rather than spammed');
  h.advance(5 * 60000);
  await h.send({ type: 'account:refresh', accountId: '2044' });
  assert.equal(h.notices.length, 2);
  const local = h.chrome.storage.local.data;
  const restored = await harness({ local, session: {}, notificationsGranted: true, initialTime: '2026-11-27T10:00:00Z' });
  restored.profiles.set('synthetic-token-2044', { id: 2044, balance: 5 });
  await restored.send({ type: 'account:refresh', accountId: '2044' });
  assert.equal(restored.notices.length, 0, 'No metrics after browser exit is not evidence that a low balance was resolved');
});

test('icon shows total available spins, falling back to alerts only when no tickets', async () => {
  const h = await harness(); await h.add(2050); await h.enable('2050'); await h.add(2051); await h.enable('2051');
  await h.send({ type: 'account:refresh', accountId: '2050' });
  await h.send({ type: 'account:refresh', accountId: '2051' });
  // Mặc định mock: 2 vé/tài khoản → tổng 4.
  assert.equal(h.badges.at(-1).text, '4');

  // Không còn vé nào → quay về số alert.
  h.lottery.set('synthetic-token-2050', { enabled: true, available_tickets: 0, remaining_today: 7, draws_today: 3 });
  h.lottery.set('synthetic-token-2051', { enabled: true, available_tickets: 0, remaining_today: 7, draws_today: 3 });
  await h.send({ type: 'account:refresh', accountId: '2050' });
  await h.send({ type: 'account:refresh', accountId: '2051' });
  assert.equal(h.badges.at(-1).text, '');

  // Vé quay ưu tiên số cảnh báo khi có cả hai.
  h.lottery.set('synthetic-token-2050', { enabled: true, available_tickets: 3, remaining_today: 7, draws_today: 3 });
  await h.send({ type: 'account:refresh', accountId: '2050' });
  assert.equal(h.badges.at(-1).text, '3');
});

test('quick register opens /register, fills via helper with in-memory credentials, and never persists the password', async () => {
  // Regression: a pre-existing session makes the real site bounce /register -> /login?redirect=/dashboard.
  // The extension must drop that session and re-navigate to /register so the helper can fill the form.
  const h = await harness({ legacyAuthToken: 'legacy.session.token.abc123' });
  const password = 'S3cret-Passw0rd!';
  const result = await h.send({ type: 'account:register', email: 'newbie@example.invalid', password, invite: 'INVITE9' });
  assert.equal(result.ok, true);
  const state = result.state;
  // Ends on /register, NOT the bounce target /login (site redirect was defeated).
  const tab = [...h.tabs.values()].at(-1);
  assert.equal(tab.url, 'https://xingchiapi.com/register');
  assert.ok(!tab.url.includes('/login?redirect'));
  // Legacy session is cleared so the new account's token is detected as new.
  assert.ok(h.injected.length >= 1);
  assert.ok(!tab.store.has('auth_token'), 'legacy token must be removed from the tab');
  assert.ok(h.updates.length >= 1);
  // The helper received the credentials to fill the form.
  assert.equal(h.registerStarts.length, 1);
  assert.equal(h.registerStarts[0].email, 'newbie@example.invalid');
  assert.equal(h.registerStarts[0].password, password);
  assert.equal(h.registerStarts[0].invite, 'INVITE9');
  assert.equal(h.registerStarts[0].tabId, tab.id);
  // Pending is an auto-confirm register flow awaiting the new session.
  assert.equal(state.pending.status, 'awaiting-capture');
  assert.equal(state.pending.accountId, null);
  assert.equal(state.register.code, 'opened');
  // The password must never land in storage, snapshots, broadcasts, or logs.
  const dump = JSON.stringify([state, h.chrome.storage.local.data, h.chrome.storage.session.data, h.broadcasts, h.logs, h.requests]);
  assert.ok(!dump.includes(password), 'password must not be persisted or logged');
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes('newbie@example.invalid'), 'email should not be parked in pending storage');
});

test('quick register rejects bad input without opening a tab', async () => {
  const h = await harness();
  const badEmail = await h.send({ type: 'account:register', email: 'not-an-email', password: 'longenough1' });
  assert.equal(badEmail.ok, false);
  assert.equal(badEmail.error.code, 'INVALID_REGISTER');
  const shortPass = await h.send({ type: 'account:register', email: 'ok@example.invalid', password: '123' });
  assert.equal(shortPass.ok, false);
  assert.equal(shortPass.error.code, 'INVALID_REGISTER');
  assert.equal(h.tabs.size, 0, 'no tab should open for invalid input');
  assert.equal(h.registerStarts.length, 0);
});

test('register progress from the helper updates the popup snapshot without a response channel', async () => {
  const h = await harness();
  await h.send({ type: 'account:register', email: 'newbie@example.invalid', password: 'longenough1' });
  assert.equal((await h.state()).register.code, 'opened');
  const tab = [...h.tabs.values()].at(-1);
  await h.dispatch({ type: 'register:progress', nonce: h.chrome.storage.session.data['xingchi.pending.v1'].nonce, code: 'filled' }, siteSender(h, tab.id));
  assert.equal((await h.state()).register.code, 'filled');
  await h.dispatch({ type: 'register:progress', nonce: h.chrome.storage.session.data['xingchi.pending.v1'].nonce, code: 'success', hasSession: true }, siteSender(h, tab.id));
  const state = await h.state();
  assert.equal(state.register.code, 'success');
  assert.equal(state.register.hasSession, true);
});

test('after registration the new session requires confirmation before being added', async () => {
  const h = await harness();
  const newToken = 'brand-new-register-session';
  h.profiles.set(newToken, { id: 3100, username: 'Newbie', email: 'newbie@example.invalid', balance: 5 });
  await h.send({ type: 'account:register', email: 'newbie@example.invalid', password: 'longenough1' });
  // The site logs the user in and the bridge detects the new token — but it must NOT
  // auto-add: the account waits for an explicit confirmation.
  const tab = [...h.tabs.values()].at(-1);
  tab.token = newToken;
  await reportSiteToken(h, tab, newToken);
  let state = await h.state();
  assert.equal(state.accounts.length, 0, 'new account is not auto-added');
  assert.ok(state.pending, 'a confirmation is pending');
  assert.equal(state.pending.accountId, '3100');
  assert.equal((await h.send({ type: 'account:confirm', accountId: '3100', label: 'Newbie' })).ok, true);
  state = await h.state();
  assert.equal(state.accounts.length, 1);
  assert.equal(state.accounts[0].accountId, '3100');
  assert.equal(state.accounts[0].label, 'Newbie');
  assert.equal(state.accounts[0].enabled, true, 'new account starts with automatic checkin enabled');
  assert.equal(state.accounts[0].spinEnabled, true, 'new account starts with automatic spin enabled');
  assert.equal(state.pending, null, 'pending is cleared after confirm');
  assert.equal(h.chrome.storage.local.data[tokenKey('3100')], newToken);
});

test('journal reads prune expired entries from disk without writing the same journal on every state read', async () => {
  const h = await harness(); await h.add(2045);
  const writes = () => h.chrome.storage.local.writes.filter((write) => write['xingchi.insights.v1']).length;
  const before = writes(); await h.state(); await h.state();
  assert.equal(writes(), before);
  h.advance(31 * 86400000);
  assert.deepEqual((await h.state()).history, []);
  assert.deepEqual(h.chrome.storage.local.data['xingchi.insights.v1'].history, []);
});

test('account:switch loads the source page as the clicked account', async () => {
  const h = await harness();
  await h.add(1206); await h.add(1207);
  await h.enable('1206'); await h.enable('1207');
  const result = await h.send({ type: 'account:switch', accountId: '1207' });
  assert.equal(result.ok, true);
  const switched = [...h.tabs.values()].find((tab) => (tab.url || '').includes('xingchiapi.com') && tab.store.get('auth_token') === 'synthetic-token-1207');
  assert.ok(switched, 'a source tab must carry the clicked account token');
  assert.match(switched.url, /\/dashboard/);
});

test('account:switch keeps the current source route instead of forcing /dashboard', async () => {
  const h = await harness();
  await h.add(1206); await h.add(1207);
  await h.enable('1206'); await h.enable('1207');
  const tabId = [...h.tabs.keys()][0];
  await h.chrome.tabs.update(tabId, { url: 'https://xingchiapi.com/usage' });
  const result = await h.send({ type: 'account:switch', accountId: '1207' });
  assert.equal(result.ok, true);
  const onUsage = [...h.tabs.values()].find((tab) => (tab.url || '').includes('/usage'));
  assert.ok(onUsage, 'the source tab should stay on /usage');
  assert.equal(onUsage.store.get('auth_token'), 'synthetic-token-1207');
  assert.doesNotMatch(onUsage.url, /\/dashboard/);
  });

  test('blind-box opening is opt-in and does nothing when the opt-in is off', async () => {
    const h = await harness({ route: (r) => r.path === '/lottery/blind-box' && r.method === 'GET' ? response({ available: 5, used: 0 }) : undefined });
    await h.add(1320, 'synthetic-token-1320', undefined, false); // blind-box stays off by default
    await h.send({ type: 'automation:wake' }); await h.idle();
    assert.equal(h.requests.filter((r) => r.path === '/lottery/blind-box/open').length, 0, 'No blind-box opens when the opt-in is off');
    assert.equal((await h.state()).accounts[0].lastBlindBoxResult, null);
  });

  test('blind-box opening is opt-in, opens every available box once, and does not repeat the same source day', async () => {
    let available = 5;
    const h = await harness({
      route: (record) => {
        if (record.path === '/lottery/blind-box' && record.method === 'GET') return response({ available, used: 0 });
        if (record.path === '/lottery/blind-box/open' && record.method === 'POST') {
          available = Math.max(0, available - 1);
          return response({ available });
        }
        return undefined;
      },
    });
    await h.add(1320, 'synthetic-token-1320', undefined, true);
      assert.equal((await h.send({ type: 'account:automation', accountId: '1320', spinEnabled: false, blindBoxEnabled: true })).ok, true);
    assert.equal((await h.state()).accounts[0].blindBoxEnabled, true, 'Opt-in flag is set');
    await h.send({ type: 'automation:wake' }); await h.idle();
    const opens = h.requests.filter((r) => r.path === '/lottery/blind-box/open' && r.method === 'POST');
    assert.equal(opens.length, 5, `Opens every available box; saw ${JSON.stringify(h.requests.map((r) => [r.method, r.path]))}`);
    assert.ok(opens.every((r) => r.token === 'synthetic-token-1320'), 'All opens use the account token');
    const state = await h.state();
    assert.deepEqual(state.accounts[0].lastBlindBoxResult, { kind: 'opened', count: 5 });
    assert.equal(state.accounts[0].dashboard.blindBox.available, 0);
    assert.ok(state.accounts[0].blindBoxDay, 'Remembers the source day so it does not re-open');
    assert.ok(!JSON.stringify(withoutTokens(h.chrome.storage.local.data)).includes('synthetic-token-1320'), 'Access token stays out of metadata');
    await h.send({ type: 'automation:wake' }); await h.idle();
    assert.equal(h.requests.filter((r) => r.path === '/lottery/blind-box/open').length, 5, 'Does not re-open on a later wake the same source day');
  });

  test('blind-box skips opening when nothing is available and stays retryable on a later wake', async () => {
    const h = await harness({
      route: (record) => (record.path === '/lottery/blind-box' && record.method === 'GET')
        ? response({ available: 0, used: 0 }) : undefined,
    });
    await h.add(1321, 'synthetic-token-1321', undefined, true);
    await h.send({ type: 'account:automation', accountId: '1321', spinEnabled: false, blindBoxEnabled: true });
      assert.equal((await h.state()).accounts[0].blindBoxEnabled, true, 'Opt-in flag is set');
      await h.send({ type: 'automation:wake' }); await h.idle();
    assert.equal(h.requests.filter((r) => r.path === '/lottery/blind-box/open').length, 0);
    const state = await h.state();
    assert.equal(state.accounts[0].lastBlindBoxResult.kind, 'no-boxes');
    assert.equal(state.accounts[0].blindBoxDay, null, 'Does not mark the day done when there was nothing to open');
  });

  test('a blind-box open that hits an expired token refreshes once and retries with the renewed token', async () => {
    let firstOpen = true;
    const h = await harness({
      route: (record) => {
        if (record.path === '/auth/refresh') return response({ refresh_token: 'synthetic-refresh-1322-new', access_token: 'synthetic-token-1322-new' });
        if (record.path === '/lottery/blind-box' && record.method === 'GET') return response({ available: 1, used: 0 });
        if (record.path === '/lottery/blind-box/open' && record.method === 'POST') {
          if (firstOpen) { firstOpen = false; return response(null, 401); }
          return response({ available: 0 });
        }
        return undefined;
      },
    });
    await h.add(1322, 'synthetic-token-1322', undefined, true, 'synthetic-refresh-1322');
    h.profiles.set('synthetic-token-1322-new', { id: 1322, username: 'Synthetic 1322', email: 'synthetic-1322@example.invalid', balance: 10, token: 'server-echo-secret' });
    await h.send({ type: 'account:automation', accountId: '1322', spinEnabled: false, blindBoxEnabled: true });
      assert.equal((await h.state()).accounts[0].blindBoxEnabled, true, 'Opt-in flag is set');
      await h.send({ type: 'automation:wake' }); await h.idle();
    const refreshCalls = h.requests.filter((r) => r.path === '/auth/refresh');
    assert.equal(refreshCalls.length, 1, 'Refreshes once for the blind-box open');
    assert.equal(refreshCalls[0].refreshToken, 'synthetic-refresh-1322');
    const opens = h.requests.filter((r) => r.path === '/lottery/blind-box/open' && r.method === 'POST');
    assert.equal(opens.length, 2, 'First 401 then retried with the renewed token');
    assert.equal(opens[0].token, 'synthetic-token-1322');
    assert.equal(opens[1].token, 'synthetic-token-1322-new');
    assert.equal(h.chrome.storage.local.data[tokenKey('1322')], 'synthetic-token-1322-new', 'Persists the renewed access token');
    assert.equal(h.chrome.storage.local.data['xingchi.refresh.1322'], 'synthetic-refresh-1322-new', 'Persists the rotated refresh token');
    const state = await h.state();
    assert.deepEqual(state.accounts[0].lastBlindBoxResult, { kind: 'opened', count: 1 });
    assert.ok(!JSON.stringify([state, h.broadcasts]).includes('synthetic-refresh-1322-new'), 'Rotated refresh token stays out of snapshots/broadcasts');
  });

  test('an ambiguous blind-box open response is marked uncertain and stops for the rest of the day', async () => {
    const h = await harness({
      route: (record) => (record.path === '/lottery/blind-box' && record.method === 'GET')
        ? response({ available: 2, used: 0 })
        : record.path === '/lottery/blind-box/open' && record.method === 'POST'
          ? response({}) // no `available` -> ambiguous
          : undefined,
    });
    await h.add(1323, 'synthetic-token-1323', undefined, true);
    await h.send({ type: 'account:automation', accountId: '1323', spinEnabled: false, blindBoxEnabled: true });
      assert.equal((await h.state()).accounts[0].blindBoxEnabled, true, 'Opt-in flag is set');
      await h.send({ type: 'automation:wake' }); await h.idle();
    const state = await h.state();
    assert.equal(state.accounts[0].lastBlindBoxResult.kind, 'uncertain');
    assert.ok(state.accounts[0].blindBoxDay !== null, 'Does not retry the rest of the day after an ambiguous result');
  });
test('re-login on an expired account reuses a valid source tab and reconnects with its token', async () => {
  const h = await harness();
  await h.add(201, 'synthetic-token-201', undefined, true);
  assert.equal((await h.state()).accounts[0].status, 'ready');

  // Invalidate the stored token so the account needs to sign in again.
  h.profiles.delete('synthetic-token-201');
  await h.send({ type: 'account:refresh', accountId: '201' });
  await h.idle();
  const expired = (await h.state()).accounts[0];
  assert.equal(expired.status, 'expired', 'Account is expired after the token was invalidated');
  assert.equal(h.chrome.storage.local.data[tokenKey('201')], undefined, 'Stored token is cleared when login expires');

  // A source page for the same account now holds a fresh session.
  await h.chrome.tabs.create({ url: 'https://xingchiapi.com/dashboard' });
  const sourceTab = [...h.tabs.values()].find((tab) => tab.url === 'https://xingchiapi.com/dashboard');
  sourceTab.token = 'synthetic-token-202';
  sourceTab.refreshToken = 'synthetic-refresh-202';
  h.profiles.set('synthetic-token-202', { id: 201, username: 'Synthetic 201', email: 'synthetic-201@example.invalid', balance: 10, token: 'server-echo-secret' });
  const tabsBefore = h.tabs.size;

  await h.send({ type: 'account:relogin', accountId: '201' });
  await h.idle();
  const state = await h.state();
  assert.equal(state.accounts[0].status, 'ready', 'Reconnected without a login tab');
  assert.equal(h.chrome.storage.local.data[tokenKey('201')], 'synthetic-token-202', 'Persists the source tab session token');
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.201'], 'synthetic-refresh-202', 'Persists the source tab refresh token');
  assert.equal(h.tabs.size, tabsBefore, 'Does not open a login tab when a source tab works');
});

test('re-login with no usable source tab opens a clean login tab for the account', async () => {
  const h = await harness();
  await h.add(202, 'synthetic-token-202', undefined, true);

  // No source page holds a usable session for this account.
  h.profiles.delete('synthetic-token-202');
  await h.send({ type: 'account:refresh', accountId: '202' });
  await h.idle();
  assert.equal((await h.state()).accounts[0].status, 'expired', 'Account is expired');

  const beforeIds = new Set([...h.tabs.keys()]);
  const result = await h.send({ type: 'account:relogin', accountId: '202' });
  await h.idle();
  assert.equal(result.ok, true, 'Relogin request succeeded');
  assert.deepEqual(new Set(h.tabs.keys()), beforeIds, 'Reuses the bot-owned tab');
  const login = h.tabs.get((await h.state()).pending.tabId);
  assert.equal(login.url, 'https://xingchiapi.com/login', 'The reused tab is a clean login page');
  assert.equal(login.store.has('auth_token'), false, 'The login tab starts without a stale session');
  const state = await h.state();
  assert.equal(state.accounts[0].status, 'expired', 'Account still needs a login until the user signs in');
});

test('re-login on a ready account does nothing', async () => {
  const h = await harness();
  await h.add(203, 'synthetic-token-203', undefined, true);
  const tabsBefore = h.tabs.size;
  const result = await h.send({ type: 'account:relogin', accountId: '203' });
  await h.idle();
  assert.equal(h.tabs.size, tabsBefore, 'Does not open a tab for a ready account');
  const state = await h.state();
  assert.equal(state.accounts[0].status, 'ready', 'Ready account stays ready');
  assert.equal(h.chrome.storage.local.data[tokenKey('203')], 'synthetic-token-203', 'Stored token is untouched');
});
test('a re-login target ignores a bridge login for a different account', async () => {
  const h = await harness();
  await h.add(202, 'synthetic-token-202', undefined, true);
  h.profiles.delete('synthetic-token-202');
  await h.send({ type: 'account:refresh', accountId: '202' });
  await h.idle();
  assert.equal((await h.state()).accounts[0].status, 'expired', 'Account is expired');

  // Start a re-login with no usable source tab: this sets the re-login target and opens a login tab.
  await h.send({ type: 'account:relogin', accountId: '202' });
  await h.idle();
  assert.equal((await h.state()).accounts[0].status, 'expired', 'Still expired awaiting the target sign-in');

  // The bridge sees a login for a DIFFERENT account (999) while 202 is the re-login target.
  h.profiles.set('synthetic-token-999', { id: 999, username: 'Synthetic 999', email: 'synthetic-999@example.invalid', balance: 1, token: 'server-echo-secret' });
  await reportSiteToken(h, [...h.tabs.values()].at(-1), 'synthetic-token-999', 'synthetic-refresh-999');
  assert.ok(h.requests.some(r => r.path === '/user/profile' && r.token === 'synthetic-token-999'));
  const after = await h.state();
  assert.equal(after.accounts[0].status, 'expired', 'Target account 202 is not reconnected by a foreign login');
  assert.equal(after.accounts.some((a) => a.accountId === '999'), false, 'Foreign account 999 is not added during a re-login');
});
test('re-login never logs in for the user: it waits, then reconnects after the user signs in', async () => {
  const h = await harness();
  await h.add(205, 'synthetic-token-205', undefined, true);

  // Expire the account with no usable source tab -> re-login must open a clean /login and stop.
  h.profiles.delete('synthetic-token-205');
  await h.send({ type: 'account:refresh', accountId: '205' });
  await h.idle();
  assert.equal((await h.state()).accounts[0].status, 'expired');

  const loginTabsBefore = [...h.tabs.values()].filter((t) => t.url === 'https://xingchiapi.com/login').length;
  await h.send({ type: 'account:relogin', accountId: '205' });
  await h.idle();

  // The extension only opens a clean /login tab; it does NOT sign in or touch credentials.
  const loginTabs = [...h.tabs.values()].filter((t) => t.url === 'https://xingchiapi.com/login');
  assert.equal(loginTabs.length, loginTabsBefore, 'Reuses the /login tab for the user');
  const loginTab = loginTabs.reduce((a, b) => (b.id > a.id ? b : a));
  assert.equal(loginTab.store.has('auth_token'), false, 'Login tab starts with no session — nothing was signed in or injected');
  assert.equal((await h.state()).accounts[0].status, 'expired', 'Still waiting for the user (the extension did not log in)');

  // The USER signs in manually on that tab; the site creates the session.
  loginTab.token = 'synthetic-token-205-new';
  loginTab.refreshToken = 'synthetic-refresh-205-new';
  h.profiles.set('synthetic-token-205-new', { id: 205, username: 'Synthetic 205', email: 'synthetic-205@example.invalid', balance: 10, token: 'server-echo-secret' });

  // The content script reports the login the user just did; the extension only detects + reconnects.
  await reportSiteToken(h, loginTab, 'synthetic-token-205-new', 'synthetic-refresh-205-new');
  const state = await h.state();
  assert.equal(state.accounts[0].status, 'ready', 'Reconnected after the user logged in');
  assert.equal(h.chrome.storage.local.data[tokenKey('205')], 'synthetic-token-205-new', 'Persists the token from the user login');
  assert.equal(h.chrome.storage.local.data['xingchi.refresh.205'], 'synthetic-refresh-205-new', 'Persists the refresh token from the user login');
});

test('re-login skips a stale source tab and falls back to opening /login instead of failing', async () => {
  const h = await harness();
  await h.add(206, 'synthetic-token-206', undefined, true);

  // A source tab holds a stale token (well-formed but rejected with 401).
  await h.chrome.tabs.create({ url: 'https://xingchiapi.com/dashboard' });
  const staleTab = [...h.tabs.values()].find((t) => t.url === 'https://xingchiapi.com/dashboard');
  staleTab.token = 'synthetic-token-206-stale'; // not in profiles -> /user/profile 401

  h.profiles.delete('synthetic-token-206');
  await h.send({ type: 'account:refresh', accountId: '206' });
  await h.idle();
  assert.equal((await h.state()).accounts[0].status, 'expired');

  const loginTabsBefore = [...h.tabs.values()].filter((t) => t.url === 'https://xingchiapi.com/login').length;
  const result = await h.send({ type: 'account:relogin', accountId: '206' });
  await h.idle();
  assert.equal(result.ok, true, 'Re-login does not fail because of a stale source tab');
  const loginTabs = [...h.tabs.values()].filter((t) => t.url === 'https://xingchiapi.com/login');
  assert.equal(loginTabs.length, loginTabsBefore, 'Reuses /login after skipping the stale tab');
  assert.equal((await h.state()).accounts[0].status, 'expired', 'Still waiting for the user after opening /login');
});

test('the login helper is only told tabs the extension opened for login', async () => {
  const h = await harness();
  await h.send({ type: 'account:add' }); // opens /login and marks it as an extension login tab
  const loginTab = [...h.tabs.values()].find((t) => (t.url || '').endsWith('/login'));
  assert.ok(loginTab, 'an add flow must open /login');
  const fromLogin = { id: h.chrome.runtime.id, tab: { id: loginTab.id }, url: 'chrome-extension://x/popup.html' };
  assert.equal((await h.send({ type: 'login:autosubmit-check' }, fromLogin)).extensionLogin, true, 'extension-opened /login tab');
  const fromOther = { id: h.chrome.runtime.id, tab: { id: 999999 }, url: 'chrome-extension://x/popup.html' };
  assert.equal((await h.send({ type: 'login:autosubmit-check' }, fromOther)).extensionLogin, false, 'a normal tab is not an extension login');
});

test('account:switch installs the clicked account access and refresh together', async () => {
  const h = await harness();
  await h.add(1206, 'synthetic-token-1206', undefined, true, 'synthetic-refresh-1206');
  await h.add(1207, 'synthetic-token-1207', undefined, true, 'synthetic-refresh-1207');
  const active = [...h.tabs.values()].find((t) => t.active) || [...h.tabs.values()].at(-1);
  await h.chrome.scripting.executeScript({ target: { tabId: active.id }, func: (v) => { try { localStorage.setItem('refresh_token', v); } catch {} }, args: ['stale-refresh-other-account'] });
  const result = await h.send({ type: 'account:switch', accountId: '1207' });
  assert.equal(result.ok, true);
  const switched = [...h.tabs.values()].find((t) => (t.url || '').includes('xingchiapi.com') && t.store.get('auth_token') === 'synthetic-token-1207');
  assert.ok(switched, 'source tab carries the clicked account token');
  assert.equal(switched.store.get('refresh_token'), 'synthetic-refresh-1207', 'the clicked account refresh is installed so the site session is consistent');
  assert.notEqual(switched.store.get('refresh_token'), 'stale-refresh-other-account', 'the stale refresh is replaced');
});

const apiKeyFixture = (userId, changes = {}) => ({
  id: 71, user_id: userId, key: `xc_api_secret_${userId}_AAAA`, name: 'Ứng dụng A', status: 'active',
  group_id: 5, expires_at: null, token: 'unexpected-secret', ...changes,
});
const keyPage = (items, page = 1, total = items.length, pages = 1) => ({ items, total, page, page_size: 10, pages });
async function keyVersion(h, accountId) {
  const version = (await h.state()).accounts.find((account) => account.accountId === accountId)?.keyViewVersion;
  assert.equal(typeof version, 'string', 'API key views need a non-secret account/worker cancellation version');
  return version;
}
async function assertKeysNotStored(h, secrets) {
  const saved = JSON.stringify([await h.state(), h.chrome.storage.local.data, h.chrome.storage.session.data,
    h.chrome.storage.local.writes, h.chrome.storage.session.writes, h.broadcasts, h.logs, h.notices]);
  for (const secret of secrets) assert.equal(saved.includes(secret), false, 'API key plaintext must not enter public or persisted data');
}

test('API key list is on demand, paginated and strips plaintext before returning metadata', async () => {
  const first = apiKeyFixture(3701); const second = apiKeyFixture(3701, { id: 72, key: 'xc_api_secret_3701_BBBB', name: 'Ứng dụng B', status: 'inactive' });
  const h = await harness({ route: (request) => request.path.startsWith('/keys?')
    ? response(keyPage([first, second], 2, 12, 2)) : undefined });
  const account = await h.add(3701);
  const version = await keyVersion(h, account.id);
  assert.equal(h.requests.some((request) => request.path.startsWith('/keys')), false);
  h.requests.length = 0;
  const result = await h.send({ type: 'account:keys:list', accountId: account.id, keyViewVersion: version, page: 2 });
  assert.deepEqual(result, { ok: true, accountId: '3701', keyViewVersion: version,
    items: [{ id: '71', name: 'Ứng dụng A', status: 'active' }, { id: '72', name: 'Ứng dụng B', status: 'inactive' }], page: 2, pages: 2, total: 12 });
  assert.deepEqual(h.requests.map(({ path, method }) => [path, method]), [['/user/profile', 'GET'], ['/keys?page=2&page_size=10', 'GET']]);
  await assertKeysNotStored(h, [first.key, second.key, 'unexpected-secret']);
});

test('API key metadata redacts every returned key and saved credential from names', async () => {
  const first = apiKeyFixture(3702); const second = apiKeyFixture(3702, { id: 72, key: 'xc_api_secret_3702_BBBB' });
  first.name = `${first.key} ${second.key} synthetic-token-3702 synthetic-refresh-3702`;
  const h = await harness({ route: (request) => request.path.startsWith('/keys?') ? response(keyPage([first, second])) : undefined });
  const account = await h.add(3702, undefined, undefined, false, 'synthetic-refresh-3702');
  const result = await h.send({ type: 'account:keys:list', accountId: account.id, keyViewVersion: await keyVersion(h, account.id), page: 1 });
  assert.equal(result.ok, true);
  const publicResult = JSON.stringify(result);
  for (const secret of [first.key, second.key, account.token, 'synthetic-refresh-3702']) assert.equal(publicResult.includes(secret), false);
  await assertKeysNotStored(h, [first.key, second.key]);
});

test('API key reveal returns only the selected owned key to the requesting UI', async () => {
  const key = apiKeyFixture(3703);
  const h = await harness({ route: (request) => request.path === '/keys/71' ? response(key) : undefined });
  const account = await h.add(3703);
  const before = (await h.state()).accounts[0];
  const version = await keyVersion(h, account.id);
  h.requests.length = 0;
  const result = await h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: version, keyId: '71' },
    { id: h.chrome.runtime.id, url: h.chrome.runtime.getURL('dashboard.html') });
  assert.deepEqual(result, { ok: true, accountId: '3703', keyViewVersion: version, keyId: '71', key: key.key });
  const after = (await h.idle()).accounts[0];
  for (const field of ['lastCheckedAt', 'lastResult', 'spinPending', 'enabled', 'spinEnabled', 'error', 'dashboard']) assert.deepEqual(after[field], before[field], field);
  assert.deepEqual(h.requests.map(({ path, method }) => [path, method]), [['/user/profile', 'GET'], ['/keys/71', 'GET']]);
  await assertKeysNotStored(h, [key.key, 'unexpected-secret']);
});

test('API key messages reject website, unrelated resources and other extensions without requests', async () => {
  const h = await harness(); const account = await h.add(3704);
  const version = await keyVersion(h, account.id); h.requests.length = 0;
  for (const from of [
    { id: h.chrome.runtime.id, url: 'https://xingchiapi.com/dashboard', tab: { id: 10 } },
    { id: h.chrome.runtime.id, url: h.chrome.runtime.getURL('site-bridge.js') },
    { id: h.chrome.runtime.id, url: h.chrome.runtime.getURL('popup.html?other') },
    { id: 'other-extension', url: h.chrome.runtime.getURL('dashboard.html') },
  ]) for (const type of ['account:keys:list', 'account:key:reveal']) {
    const result = await h.send({ type, accountId: account.id, keyViewVersion: version, page: 1, keyId: '71' }, from);
    assert.equal(result.ok, false); assert.equal(result.error.code, 'UNTRUSTED_SENDER'); assert.equal(result.state, undefined);
  }
  assert.equal(h.requests.length, 0);
});

test('API key messages reject stale versions and invalid page or key IDs before network access', async () => {
  const h = await harness(); const account = await h.add(3705);
  const version = await keyVersion(h, account.id); h.requests.length = 0;
  for (const page of [0, -1, 1.5, '1', 10001]) {
    const result = await h.send({ type: 'account:keys:list', accountId: account.id, keyViewVersion: version, page });
    assert.equal(result.ok, false); assert.equal(result.error.code, 'INVALID_MESSAGE');
  }
  for (const keyId of ['', '0', '../user/profile', '71?url=https://example.invalid', 71]) {
    const result = await h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: version, keyId });
    assert.equal(result.ok, false); assert.equal(result.error.code, 'INVALID_MESSAGE');
  }
  const stale = await h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: version + '-stale', keyId: '71' });
  assert.equal(stale.ok, false); assert.equal(stale.error.code, 'CANCELLED');
  assert.equal(h.requests.length, 0);
});

for (const fault of ['profile-owner', 'list-owner', 'detail-owner', 'detail-id']) {
  test(`API key ownership checks fail closed for ${fault}`, async () => {
    const secret = apiKeyFixture(3706);
    let armed = false;
    const h = await harness({ route: (request) => {
      if (!armed) return;
      if (request.path === '/user/profile' && fault === 'profile-owner') return response({ id: 9999, balance: 10 });
      if (request.path.startsWith('/keys?')) return response(keyPage([{ ...secret, user_id: 9999 }]));
      if (request.path === '/keys/71') return response({ ...secret, ...(fault === 'detail-owner' ? { user_id: 9999 } : { id: 72 }) });
    } });
    const account = await h.add(3706); armed = true; h.requests.length = 0;
    const list = fault === 'list-owner';
    const result = await h.send({ type: list ? 'account:keys:list' : 'account:key:reveal', accountId: account.id,
      keyViewVersion: await keyVersion(h, account.id), page: 1, keyId: '71' });
    assert.equal(result.ok, false);
    assert.equal(JSON.stringify(result).includes(secret.key), false);
    if (fault === 'profile-owner') assert.equal(h.requests.some((request) => request.path.startsWith('/keys')), false);
    await assertKeysNotStored(h, [secret.key]);
  });
}

for (const raw of ['', null, 123, 'abcd***efgh', 'abcdef...mnop', 'abcdef…mnop', 'short', '<img src=x onerror=1>']) {
  test(`API key reveal rejects unavailable or malformed key ${String(raw)}`, async () => {
    const h = await harness({ route: (request) => request.path === '/keys/71' ? response(apiKeyFixture(3707, { key: raw })) : undefined });
    const account = await h.add(3707);
    const result = await h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: await keyVersion(h, account.id), keyId: '71' });
    assert.equal(result.ok, false); assert.equal(result.key, undefined);
  });
}

for (const mutation of ['queue:stop', 'account:remove', 'account:toggle', 'reconnect']) {
  test(`API key response cannot escape after ${mutation} while detail is in flight`, async () => {
    const entered = deferred(); const release = deferred(); const key = apiKeyFixture(3708);
    const h = await harness({ route: async (request) => {
      if (request.path === '/keys/71') { entered.resolve(); await release.promise; return response(key); }
    } });
    const account = await h.add(3708);
    const version = await keyVersion(h, account.id);
    const reading = h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: version, keyId: '71' });
    await entered.promise;
    try {
      if (mutation === 'reconnect') {
        await h.send({ type: 'account:add' });
        const tab = [...h.tabs.values()].at(-1); tab.token = 'synthetic-token-3708-reconnected';
        h.profiles.set(tab.token, { id: 3708, username: 'Reconnected', balance: 10 });
        await h.send({ type: 'account:capture' });
        assert.equal((await h.send({ type: 'account:confirm', accountId: account.id })).ok, true);
      } else assert.equal((await h.send({ type: mutation, accountId: account.id, enabled: true })).ok, true);
    } finally { release.resolve(); }
    const result = await reading;
    assert.equal(result.ok, false); assert.equal(result.key, undefined);
    assert.equal(result.error.code, 'CANCELLED');
    if (mutation !== 'account:remove') assert.notEqual(await keyVersion(h, account.id), version);
    await assertKeysNotStored(h, [key.key]);
  });
}

test('API key view version survives balance publications and changes across worker recovery', async () => {
  const h = await harness(); const account = await h.add(3709);
  const version = await keyVersion(h, account.id);
  await h.emit(h.chrome.webRequest.onCompleted, balanceSiteEvent());
  assert.equal(await keyVersion(h, account.id), version);
  const recovered = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data, tabs: [...h.tabs.values()] });
  assert.notEqual(await keyVersion(recovered, account.id), version);
  assert.equal(recovered.requests.length, 0);
});

test('API key errors stay private and cannot replace automation outcomes or checkpoints', async () => {
  const secret = 'xc_api_error_secret_3710_AAAA';
  const h = await harness({ route: (request) => { if (request.path.startsWith('/keys')) throw new Error(secret); } });
  const account = await h.add(3710, undefined, undefined, true);
  h.lottery.set(account.token, { enabled: true, available_tickets: 0, daily_limit: 10, draws_today: 0 });
  await h.send({ type: 'queue:start' }); await h.idle();
  const before = (await h.state()).accounts[0]; const metadata = clone(h.chrome.storage.local.data['xingchi.accounts.v1']);
  const result = await h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: await keyVersion(h, account.id), keyId: '71' });
  assert.equal(result.ok, false); assert.equal(result.error.code, 'REQUEST_FAILED');
  const after = (await h.idle()).accounts[0];
  for (const field of ['lastResult', 'lastCheckedAt', 'spinPending', 'error', 'dashboard']) assert.deepEqual(after[field], before[field], field);
  assert.deepEqual(h.chrome.storage.local.data['xingchi.accounts.v1'], metadata);
  assert.equal(JSON.stringify(result).includes(secret), false);
  await assertKeysNotStored(h, [secret]);
});

test('API key reads renew a verified session once and keep both credentials out of metadata', async () => {
  const key = apiKeyFixture(3711); let expire = false;
  const h = await harness({ route: (request) => {
    if (request.path === '/auth/refresh') return response({ access_token: 'synthetic-token-3711-new', refresh_token: 'synthetic-refresh-3711-new' });
    if (request.path === '/user/profile' && expire && request.token === 'synthetic-token-3711') return response(null, 401);
    if (request.path === '/keys/71') return response(key);
  } });
  const account = await h.add(3711, undefined, undefined, false, 'synthetic-refresh-3711');
  h.profiles.set('synthetic-token-3711-new', { id: 3711, username: 'Renewed', balance: 12 }); expire = true;
  const version = await keyVersion(h, account.id); h.requests.length = 0;
  const result = await h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: version, keyId: '71' });
  assert.equal(result.ok, true); assert.equal(result.key, key.key);
  assert.equal(h.requests.filter((request) => request.path === '/auth/refresh').length, 1);
  assert.equal(h.requests.find((request) => request.path === '/keys/71').token, 'synthetic-token-3711-new');
  assert.equal(h.chrome.storage.local.data[tokenKey(account.id)], 'synthetic-token-3711-new');
  assert.equal(JSON.stringify([result, h.broadcasts]).includes('synthetic-refresh-3711'), false);
  await assertKeysNotStored(h, [key.key]);
});

test('API key authentication failure expires only its saved account and never returns a key', async () => {
  const h = await harness(); const first = await h.add(3712); const second = await h.add(3713);
  const version = await keyVersion(h, first.id); h.profiles.delete(first.token); h.requests.length = 0;
  const result = await h.send({ type: 'account:key:reveal', accountId: first.id, keyViewVersion: version, keyId: '71' });
  assert.equal(result.ok, false); assert.equal(result.error.code, 'LOGIN_EXPIRED');
  const after = await h.idle();
  assert.equal(after.accounts.find((account) => account.accountId === first.id).status, 'expired');
  assert.equal(after.accounts.find((account) => account.accountId === second.id).status, 'ready');
  assert.equal(h.chrome.storage.local.data[tokenKey(first.id)], undefined);
  assert.equal(h.chrome.storage.local.data[tokenKey(second.id)], second.token);
  assert.equal(h.requests.some((request) => request.path.startsWith('/keys')), false);
});

test('API key queued behind a balance read is canceled by Stop before its first network request', async () => {
  const entered = deferred(); const release = deferred(); let hold = false;
  const h = await harness({ route: async (request) => {
    if (hold && request.path === '/user/profile') { entered.resolve(); await release.promise; }
  } });
  const account = await h.add(3714); const version = await keyVersion(h, account.id); h.requests.length = 0; hold = true;
  for (const listener of h.chrome.webRequest.onCompleted.listeners) listener(balanceSiteEvent());
  await entered.promise;
  const reading = h.send({ type: 'account:key:reveal', accountId: account.id, keyViewVersion: version, keyId: '71' });
  for (let index = 0; index < 4; index++) await tick();
  assert.equal((await h.send({ type: 'queue:stop' })).ok, true); release.resolve();
  const result = await reading; await h.idle();
  assert.equal(result.ok, false); assert.equal(result.error.code, 'CANCELLED');
  assert.equal(h.requests.length, 1);
});

for (const broken of [null, { items: [], total: 0, page: 1, pages: 1 },
  keyPage([apiKeyFixture(3715), apiKeyFixture(3715)]),
  keyPage(Array.from({ length: 11 }, (_, index) => apiKeyFixture(3715, { id: index + 1 })))]) {
  test(`API key list rejects malformed or duplicate pagination ${JSON.stringify(broken).slice(0, 40)}`, async () => {
    const h = await harness({ route: (request) => request.path.startsWith('/keys?') ? response(broken) : undefined });
    const account = await h.add(3715);
    const result = await h.send({ type: 'account:keys:list', accountId: account.id, keyViewVersion: await keyVersion(h, account.id), page: 1 });
    assert.equal(result.ok, false); assert.equal(result.error.code, 'BAD_RESPONSE');
    await assertKeysNotStored(h, ['xc_api_secret_3715_AAAA']);
  });
}

test('API key metadata also redacts the previous refresh token after session rotation', async () => {
  let expire = false;
  const oldRefresh = 'synthetic-refresh-3717-old';
  const key = apiKeyFixture(3717, { name: oldRefresh });
  const h = await harness({ route: (request) => {
    if (request.path === '/auth/refresh') return response({ access_token: 'synthetic-token-3717-new', refresh_token: 'synthetic-refresh-3717-new' });
    if (request.path === '/user/profile' && expire && request.token === 'synthetic-token-3717') return response(null, 401);
    if (request.path.startsWith('/keys?')) return response(keyPage([key]));
  } });
  const account = await h.add(3717, undefined, undefined, false, oldRefresh);
  h.profiles.set('synthetic-token-3717-new', { id: 3717, balance: 10 }); expire = true;
  const result = await h.send({ type: 'account:keys:list', accountId: account.id, keyViewVersion: await keyVersion(h, account.id), page: 1 });
  assert.equal(result.ok, true);
  assert.equal(JSON.stringify(result).includes(oldRefresh), false, 'A rotated credential is still secret even after it leaves storage');
});

test('API key metadata redacts intermediate credentials when profile and list both renew', async () => {
  let expire = false;
  const middleAccess = 'intermediate_access_secret_3719_BBBB';
  const middleRefresh = 'intermediate_refresh_secret_3719_BBBB';
  const key = apiKeyFixture(3719, { name: `${middleAccess} ${middleRefresh}` });
  const h = await harness({ route: (request) => {
    if (!expire) return;
    if (request.path === '/auth/refresh') return response(request.refreshToken === 'synthetic-refresh-3719-old'
      ? { access_token: middleAccess, refresh_token: middleRefresh }
      : { access_token: 'synthetic-token-3719-final', refresh_token: 'synthetic-refresh-3719-final' });
    if (request.path === '/user/profile' && request.token === 'synthetic-token-3719') return response(null, 401);
    if (request.path.startsWith('/keys?')) return request.token === middleAccess ? response(null, 401) : response(keyPage([key]));
  } });
  const account = await h.add(3719, undefined, undefined, false, 'synthetic-refresh-3719-old');
  h.profiles.set(middleAccess, { id: 3719, balance: 10 });
  h.profiles.set('synthetic-token-3719-final', { id: 3719, balance: 10 }); expire = true;
  const result = await h.send({ type: 'account:keys:list', accountId: account.id, keyViewVersion: await keyVersion(h, account.id), page: 1 });
  assert.equal(result.ok, true);
  for (const credential of [middleAccess, middleRefresh]) assert.equal(JSON.stringify(result).includes(credential), false, 'Every credential used during this read must stay private');
  assert.equal(h.requests.filter((request) => request.path === '/auth/refresh').length, 2);
});

test('API key views in other extension pages receive an invalidation even when Stop is idle', async () => {
  const h = await harness(); const account = await h.add(3718);
  const version = await keyVersion(h, account.id); h.broadcasts.length = 0;
  assert.equal((await h.send({ type: 'queue:stop' })).ok, true);
  assert.equal(h.broadcasts.some((message) => message.type === 'state:changed'
    && message.state.accounts[0].keyViewVersion !== version), true, 'An idle Stop still clears previously revealed views in other open extension pages');
});

test('API key empty list is valid and does not turn into a fabricated key', async () => {
  const h = await harness({ route: (request) => request.path.startsWith('/keys?') ? response(keyPage([])) : undefined });
  const account = await h.add(3716);
  const result = await h.send({ type: 'account:keys:list', accountId: account.id, keyViewVersion: await keyVersion(h, account.id), page: 1 });
  assert.equal(result.ok, true); assert.deepEqual(result.items, []); assert.equal(result.total, 0); assert.equal(result.pages, 1);
});
