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

async function harness({ local = {}, session = {}, alarms: initialAlarms = [], route, timeoutRequests = false, localAccessLevel = true, sessionAccessLevel = true, notificationsGranted = false, initialTime = '2026-11-27T09:00:00Z', deferTabLoad = false, legacyAuthToken = null } = {}) {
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
  const tabs = new Map();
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
        if (options?.url) tab.url = options.url;
        if (options?.url) applySiteRedirect(tab);
        updates.push(tab.url);
        actions.push(`update:${id}:${tab.url}`);
        return clone(tab);
      },
      async reload(id) { reloads.push(id); actions.push(`reload:${id}`); },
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
            setItem: (k, v) => store.set(k, v),
            removeItem: (k) => store.delete(k),
            clear: () => store.clear(),
          } };
          const fnAsText = fn.toString();
          const runner = new Function('localStorage', `"use strict"; return (${fnAsText});`);
          try { runner(sandbox.localStorage)(...(injection.args || [])); } catch { /* ignore */ }
        }
        return { result: undefined };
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
      tab.url = '/login?redirect=/dashboard';
    }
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
      const tab = [...tabs.values()].at(-1);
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

test('account capture verifies identity, defaults to opt-in and confines credentials to the extension token store', async () => {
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
  const result = await h.send({ type: 'account:add' });
  assert.equal(result.ok, true);
  const tab = [...h.tabs.values()].at(-1);
  assert.equal(tab.url, 'https://xingchiapi.com/login');
  // Inject + reload happen in order, both on the new tab.
  assert.deepEqual(h.actions, [`inject:${tab.id}`, `reload:${tab.id}`]);
  assert.equal(h.injected.length, 1);
  // The injected snippet only drops the auth token, leaving other storage intact.
  const store = new Map([['auth_token', 'old-session-token'], ['keepme', 'value']]);
  const sandbox = { localStorage: {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, v),
    removeItem: (k) => store.delete(k),
  } };
  const run = new Function('localStorage', `return (${h.injected[0].func.toString()});`);
  run(sandbox.localStorage)();
  assert.equal(store.has('auth_token'), false, 'Injected code must remove the old auth token');
  assert.equal(store.get('keepme'), 'value', 'Injected code must not touch other keys');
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
  // Chỉ sau khi trang complete mới inject rồi reload.
  assert.deepEqual(h.actions, [`inject:${tab.id}`, `reload:${tab.id}`]);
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
  const resumed = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data });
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
  const resumed = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data });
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
  const restarted = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data });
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
  assert.ok(restarted.requests.some((request) => request.token === 'synthetic-token-1002' && request.path === '/user/checkin'));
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
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data });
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
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data });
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
  const restored = await harness({ local, session: h.chrome.storage.session.data });
  assert.equal((await restored.send({ type: 'account:automation', accountId: '1435', spinEnabled: true })).ok, true);
  assert.ok(!JSON.stringify(restored.chrome.storage.local.data).includes('synthetic-token-restored-reset'));
  assert.equal((await restored.state()).accounts[0].spinPending, true);
});

test('site capture cannot clear or replace a manual-token confirmation candidate', async () => {
  const h = await harness(); const token = 'synthetic-manual-capture';
  h.profiles.set(token, { id: 1430 });
  assert.equal((await h.send({ type: 'account:manual', token })).ok, true);
  const capture = await h.send({ type: 'account:capture' });
  assert.equal(capture.ok, false);
  assert.equal(capture.error.code, 'NO_PENDING_TAB');
  assert.equal(capture.state.pending.accountId, '1430');
  assert.equal((await h.send({ type: 'account:confirm', accountId: '1430' })).ok, true);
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

test('manual token import verifies the server identity and still requires explicit confirmation', async () => {
  const h = await harness();
  const token = 'synthetic-manual-secret';
  h.profiles.set(token, { id: 1401, username: 'Manual ' + token, email: 'manual@example.invalid' });
  const candidate = await h.send({ type: 'account:manual', token });
  assert.equal(candidate.ok, true);
  assert.equal(candidate.state.accounts.length, 0);
  assert.equal(candidate.state.pending.accountId, '1401');
  assert.equal(candidate.state.pending.tabId, null);
  assert.equal(h.tabs.size, 0);
  assert.equal((await h.send({ type: 'account:confirm', accountId: '1402', label: 'Wrong ID' })).ok, false);
  const result = await h.send({ type: 'account:confirm', accountId: '1401', label: 'Manual account' });
  assert.equal(result.ok, true);
  // New accounts (including manual import) start disabled until the user opts in via the popup toggle.
  assert.equal(result.state.accounts[0].enabled, false);
  assert.equal(result.state.accounts[0].spinEnabled, false);
  assert.equal(result.state.accounts[0].resetTimezone, 'Asia/Shanghai');
  assert.equal(h.requests.filter((r) => r.path === '/user/profile').length, 2);
  assert.ok(!JSON.stringify([candidate, result, h.broadcasts, withoutTokens(h.chrome.storage.local.data), h.logs]).includes(token));
  assert.equal(h.chrome.storage.local.data[tokenKey('1401')], token);
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes(token));
});

test('invalid manual tokens and website senders never create accounts or send profile requests', async () => {
  const h = await harness();
  for (const token of ['', null, 'bad token', 'x'.repeat(16385)]) {
    assert.equal((await h.send({ type: 'account:manual', token })).ok, false);
  }
  assert.equal((await h.send({ type: 'account:manual', token: 'synthetic-secret' }, {
    id: h.chrome.runtime.id, tab: { id: 1 }, url: 'https://xingchiapi.com/dashboard',
  })).ok, false);
  assert.equal(h.requests.length, 0);
  assert.equal((await h.state()).pending, null);
});

test('a failed manual import invalidates an old candidate rather than confirming the previous token', async () => {
  const h = await harness();
  h.profiles.set('synthetic-manual-1402', { id: 1402 });
  assert.equal((await h.send({ type: 'account:manual', token: 'synthetic-manual-1402' })).ok, true);
  assert.equal((await h.send({ type: 'account:manual', token: 'synthetic-expired-token' })).ok, false);
  assert.equal((await h.state()).pending, null);
  assert.equal((await h.send({ type: 'account:confirm', accountId: '1402' })).ok, false);
  assert.ok(!JSON.stringify(h.chrome.storage.local.data).includes('synthetic-manual-1402'));
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes('synthetic-manual-1402'));
});

test('reconnecting a manually imported ID preserves both toggles and the unresolved spin intent', async () => {
  const h = await harness({ route: (r) => { if (r.path === '/lottery/draw') throw new Error('Lost reply'); } });
  await h.add(1403); await h.enable('1403');
  await h.send({ type: 'account:automation', accountId: '1403', spinEnabled: true, resetTimezone: 'UTC' });
  await h.send({ type: 'automation:wake' }); await h.idle();
  assert.equal((await h.state()).accounts[0].spinPending, true);
  h.profiles.set('synthetic-reconnected-1403', { id: 1403 });
  assert.equal((await h.send({ type: 'account:manual', token: 'synthetic-reconnected-1403' })).ok, true);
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
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data });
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

test('the site bridge reads auth_token and refresh_token on an explicit trusted capture and never writes or touches DOM', async () => {
  let source;
  try { source = await readFile(bridgePath, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; source = ''; }
  const onMessage = event(); const sendMessage = event(); const reads = []; const responses = [];
  const context = vm.createContext({
    chrome: { runtime: { id: 'synthetic-extension', getURL: (path) => `chrome-extension://synthetic-extension/${path}`, onMessage, sendMessage: sendMessage.emit } },
    location: { origin: 'https://xingchiapi.com' },
    localStorage: { getItem(key) { reads.push(key); return 'synthetic-bridge-token'; }, setItem() { assert.fail('No site writes'); } },
  });
  vm.runInContext(source, context, { filename: 'site-bridge.js' });
  assert.equal(reads.length, 2, 'Auto-detect reads both tokens once on load');
    assert.equal(sendMessage.calls.length, 1, 'Auto-detect sends the session once');
    assert.equal(sendMessage.calls[0][0].type, 'site:token-detected');
    assert.equal(sendMessage.calls[0][0].refreshToken, 'synthetic-bridge-token', 'Auto-detect includes the refresh token');
  reads.length = 0; sendMessage.calls.length = 0;
  assert.equal(typeof onMessage.listeners[0], 'function', 'Bridge must listen for explicit capture');
  const listener = onMessage.listeners[0];
  listener({ type: 'state:get' }, { id: 'synthetic-extension' }, (result) => responses.push(result));
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'external-extension' }, (result) => responses.push(result));
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'synthetic-extension', url: 'chrome-extension://synthetic-extension/popup.html' }, (result) => responses.push(result));
  assert.equal(reads.length, 0, 'Manual capture only reads on explicit trusted request');
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'synthetic-extension', url: 'chrome-extension://synthetic-extension/service-worker.js' }, (result) => responses.push(result));
  assert.deepEqual(reads, ['auth_token', 'refresh_token']);
  assert.equal(responses.at(-1).token, 'synthetic-bridge-token');
    assert.equal(responses.at(-1).refreshToken, 'synthetic-bridge-token');
    assert.equal(responses.at(-1).nonce, 'synthetic-nonce');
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
  const restored = await harness({ local: h.chrome.storage.local.data, session: h.chrome.storage.session.data,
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
  await h.dispatch({ type: 'register:progress', code: 'filled' });
  assert.equal((await h.state()).register.code, 'filled');
  await h.dispatch({ type: 'register:progress', code: 'success', hasSession: true });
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
  await h.dispatch({ type: 'site:token-detected', token: newToken });
  let state = await h.state();
  assert.equal(state.accounts.length, 0, 'new account is not auto-added');
  assert.ok(state.pending, 'a confirmation is pending');
  assert.equal(state.pending.accountId, '3100');
  assert.equal((await h.send({ type: 'account:confirm', accountId: '3100', label: 'Newbie' })).ok, true);
  state = await h.state();
  assert.equal(state.accounts.length, 1);
  assert.equal(state.accounts[0].accountId, '3100');
  assert.equal(state.accounts[0].label, 'Newbie');
  assert.equal(state.accounts[0].enabled, false, 'new account starts disabled');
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
  const opened = [...h.tabs.values()].filter((tab) => !beforeIds.has(tab.id));
  assert.equal(opened.length, 1, 'Opens exactly one new tab');
  assert.equal(opened[0].url, 'https://xingchiapi.com/login', 'The new tab is a clean login page');
  assert.equal(opened[0].store.has('auth_token'), false, 'The login tab starts without a stale session');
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
  await h.dispatch({ type: 'site:token-detected', token: 'synthetic-token-999', refreshToken: 'synthetic-refresh-999' });
  // Wait until the auto-detect verification for the foreign token has run (it stops at the guard).
  for (let i = 0; i < 400; i++) {
    if (h.requests.some((r) => r.path === '/user/profile' && r.token === 'synthetic-token-999')) break;
    await new Promise((r) => setTimeout(r, 5));
  }
  await new Promise((r) => setTimeout(r, 30));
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
  assert.equal(loginTabs.length, loginTabsBefore + 1, 'Opens exactly one /login tab for the user');
  const loginTab = loginTabs.reduce((a, b) => (b.id > a.id ? b : a));
  assert.equal(loginTab.store.has('auth_token'), false, 'Login tab starts with no session — nothing was signed in or injected');
  assert.equal((await h.state()).accounts[0].status, 'expired', 'Still waiting for the user (the extension did not log in)');

  // The USER signs in manually on that tab; the site creates the session.
  loginTab.token = 'synthetic-token-205-new';
  loginTab.refreshToken = 'synthetic-refresh-205-new';
  h.profiles.set('synthetic-token-205-new', { id: 205, username: 'Synthetic 205', email: 'synthetic-205@example.invalid', balance: 10, token: 'server-echo-secret' });

  // The content script reports the login the user just did; the extension only detects + reconnects.
  h.dispatch({ type: 'site:token-detected', token: 'synthetic-token-205-new', refreshToken: 'synthetic-refresh-205-new' });

  let state = null;
  for (let i = 0; i < 400 && (!state || state.accounts[0].status !== 'ready'); i += 1) {
    await new Promise((r) => setTimeout(r, 5));
    state = await h.state();
  }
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
  assert.equal(loginTabs.length, loginTabsBefore + 1, 'Falls back to opening /login after skipping the stale tab');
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
  const active = [...h.tabs.values()].find((t) => t.active) || [...h.tabs.keys()].at(-1);
  await h.chrome.scripting.executeScript({ target: { tabId: active.id }, func: (v) => { try { localStorage.setItem('refresh_token', v); } catch {} }, args: ['stale-refresh-other-account'] });
  const result = await h.send({ type: 'account:switch', accountId: '1207' });
  assert.equal(result.ok, true);
  const switched = [...h.tabs.values()].find((t) => (t.url || '').includes('xingchiapi.com') && t.store.get('auth_token') === 'synthetic-token-1207');
  assert.ok(switched, 'source tab carries the clicked account token');
  assert.equal(switched.store.get('refresh_token'), 'synthetic-refresh-1207', 'the clicked account refresh is installed so the site session is consistent');
  assert.notEqual(switched.store.get('refresh_token'), 'stale-refresh-other-account', 'the stale refresh is replaced');
});
