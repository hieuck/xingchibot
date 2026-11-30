import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { test } from 'node:test';
import { webcrypto } from 'node:crypto';

const workerPath = new URL('../service-worker.js', import.meta.url);
const bridgePath = new URL('../site-bridge.js', import.meta.url);
const clone = (value) => structuredClone(value);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};

function event() {
  const listeners = [];
  return { listeners, addListener: (listener) => listeners.push(listener) };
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

async function harness({ local = {}, session = {}, route, timeoutRequests = false } = {}) {
  let now = Date.parse('2026-11-27T09:00:00Z');
  let nextTab = 10;
  const requests = [];
  const broadcasts = [];
  const tabs = new Map();
  const alarms = new Map();
  const profiles = new Map();
  const claimed = new Map();
  const extensionURL = 'chrome-extension://synthetic-extension/';
  const chrome = {
    runtime: {
      id: 'synthetic-extension',
      getURL: (path) => extensionURL + path,
      onMessage: event(), onInstalled: event(), onStartup: event(),
      async sendMessage(message) { broadcasts.push(clone(message)); },
    },
    storage: { local: storageArea(local), session: storageArea(session) },
    tabs: {
      onRemoved: event(),
      async create(options) {
        const tab = { id: nextTab++, url: options.url, token: null };
        tabs.set(tab.id, tab);
        return clone(tab);
      },
      async get(id) { if (!tabs.has(id)) throw new Error('No tab'); return clone(tabs.get(id)); },
      async sendMessage(id, message, options) {
        const tab = tabs.get(id);
        assert.equal(message.type, 'site:capture');
        assert.equal(options.frameId, 0);
        return { ok: true, nonce: message.nonce, token: tab.token };
      },
    },
    alarms: {
      onAlarm: event(),
      async get(name) { return clone(alarms.get(name)); },
      async create(name, settings) { alarms.set(name, { name, ...clone(settings) }); },
      async clear(name) { return alarms.delete(name); },
    },
  };
  const fetchMock = async (url, options = {}) => {
    const parsed = new URL(url);
    assert.equal(parsed.origin, 'https://xingchiapi.com', 'Management calls must never target the inference gateway');
    assert.ok(parsed.pathname.startsWith('/api/v1/'));
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    const token = options.headers.Authorization?.replace(/^Bearer /, '');
    const timezone = parsed.searchParams.get('timezone');
    parsed.searchParams.delete('timezone');
    const record = { path: parsed.pathname.replace('/api/v1', '') + parsed.search, method: options.method || 'GET', token, at: now, timezone, headers: options.headers };
    requests.push(record);
    const overridden = await route?.(record, { profiles, claimed, options });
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
    if (record.path === '/lottery') return response({ enabled: true, available_tickets: 2, available_blind_boxes: 1, daily_limit: 10, draws_today: 3, remaining_today: 7, consume_per_ticket: 100, consumed_toward_next: 40, password: 'never-public' });
    return response({ enabled: true, available: 1, password: 'never-public', nested: { token: 'never-public' } });
  };
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const logs = [];
  const context = vm.createContext({
    chrome, fetch: fetchMock, URL, AbortController, crypto: webcrypto, Date: Clock,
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
  async function add(id, token = `synthetic-token-${id}`, label) {
    profiles.set(token, { id, username: `Synthetic ${id}`, email: `synthetic-${id}@example.invalid`, balance: 10, token: 'server-echo-secret' });
    assert.equal((await send({ type: 'account:add' })).ok, true);
    const tab = [...tabs.values()].at(-1);
    assert.equal(tab.url, 'https://xingchiapi.com/login');
    tab.token = token;
    const capture = await send({ type: 'account:capture' });
    assert.equal(capture.ok, true);
    assert.equal(capture.state.pending.accountId, String(id));
    assert.equal((await send({ type: 'account:confirm', accountId: String(id), label })).ok, true);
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
  return { chrome, requests, broadcasts, tabs, alarms, profiles, claimed, logs, send, state, add, enable, idle };
}

function response(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, async json() { return { code: status === 200 ? 0 : status, data }; } };
}

test('account capture verifies identity, defaults to opt-out and confines credentials to trusted session storage', async () => {
  const h = await harness();
  const account = await h.add(101);
  const state = await h.state();
  assert.equal(state.accounts[0].accountId, '101');
  assert.equal(state.accounts[0].enabled, false);
  assert.equal(state.accounts[0].identity.id, '101');
  assert.equal(h.requests.filter((request) => request.path === '/user/profile').length, 2);
  assert.equal(h.alarms.size, 0);
  assert.ok(h.chrome.storage.session.levels.some((level) => level.accessLevel === 'TRUSTED_CONTEXTS'));
  assert.ok(JSON.stringify(h.chrome.storage.session.data).includes(account.token));
  assert.ok(!JSON.stringify([state, h.broadcasts, h.chrome.storage.local.data, h.chrome.storage.local.writes, h.logs]).includes(account.token));
  assert.ok(!JSON.stringify(h.chrome.storage.local.data).includes('dashboard'));
  assert.ok(h.broadcasts.some((message) => message.type === 'state:changed'));
});

test('confirmation stores a display label separately from the verified id and duplicate ids reconnect in place', async () => {
  const h = await harness();
  await h.add(102);
  await h.send({ type: 'account:add' });
  const tab = [...h.tabs.values()].at(-1);
  tab.token = 'synthetic-reauth-102';
  h.profiles.set(tab.token, { id: 102, username: 'Synthetic renamed user' });
  await h.send({ type: 'account:capture' });
  const result = await h.send({ type: 'account:confirm', accountId: '102', label: 'Work account' });
  assert.equal(result.state.accounts.length, 1);
  assert.equal(result.state.accounts[0].label, 'Work account');
  assert.equal(result.state.accounts[0].identity.id, '102');
  assert.equal(result.state.accounts[0].enabled, false);
  assert.ok(!JSON.stringify(h.chrome.storage.session.data).includes('synthetic-token-102'));
});

test('labels are limited to 80 characters and restored independently of the verified account id', async () => {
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
  const restarted = await harness({ local: h.chrome.storage.local.data });
  const restartedState = await restarted.state();
  assert.equal(restartedState.accounts[0].label, 'N'.repeat(80));
  assert.equal(restartedState.accounts[0].status, 'needs-login');
  assert.ok(!JSON.stringify([saved, state, restartedState]).includes(account.token));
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
  assert.ok(!JSON.stringify([confirmed, h.broadcasts, h.chrome.storage.local.data]).includes(tab.token));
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
  const first = await h.add(301);
  const second = await h.add(302);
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
  const publicData = JSON.stringify([state, h.broadcasts, h.chrome.storage.local.data, h.chrome.storage.local.writes, h.logs]);
  for (const secret of [account.token, 'server-echo-secret', 'nested-secret', 'never-public']) assert.ok(!publicData.includes(secret));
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
  const originalSet = h.chrome.storage.session.set;
  h.chrome.storage.session.set = async (values) => {
    if (Object.values(values).includes(tab.token)) { writing.resolve(); await gate.promise; }
    return originalSet(values);
  };
  const reconnecting = h.send({ type: 'account:confirm', accountId: '1215' });
  await writing.promise;
  const removed = h.send({ type: 'account:remove', accountId: '1215' });
  await tick(); gate.resolve();
  await Promise.all([reconnecting, removed]);
  assert.equal((await h.state()).accounts.length, 0);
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

test('hourly alarms require per-account opt-in and browser restart never recovers tokens from local metadata', async () => {
  const h = await harness();
  await h.add(1001); await h.add(1002); await h.enable('1002');
  assert.equal(h.alarms.size, 1);
  const alarm = [...h.alarms.values()][0];
  assert.equal(alarm.periodInMinutes, 60);
  h.requests.length = 0;
  h.chrome.alarms.onAlarm.listeners[0](alarm);
  await h.idle();
  assert.ok(h.requests.every((request) => request.token === 'synthetic-token-1002'));
  const restarted = await harness({ local: h.chrome.storage.local.data });
  const state = await restarted.state();
  assert.equal(state.accounts.length, 2);
  assert.ok(state.accounts.every((account) => account.status === 'needs-login'));
  await restarted.send({ type: 'queue:start' }); await restarted.idle();
  assert.equal(restarted.requests.length, 0);
  await h.send({ type: 'account:toggle', accountId: '1002', enabled: false });
  assert.equal(h.alarms.size, 0);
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

test('the site bridge reads only auth_token on an explicit trusted capture and never writes or touches DOM', async () => {
  let source;
  try { source = await readFile(bridgePath, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; source = ''; }
  const onMessage = event(); const reads = []; const responses = [];
  const context = vm.createContext({
    chrome: { runtime: { id: 'synthetic-extension', getURL: (path) => `chrome-extension://synthetic-extension/${path}`, onMessage } },
    location: { origin: 'https://xingchiapi.com' },
    localStorage: { getItem(key) { reads.push(key); return 'synthetic-bridge-token'; }, setItem() { assert.fail('No site writes'); } },
  });
  vm.runInContext(source, context, { filename: 'site-bridge.js' });
  assert.equal(reads.length, 0);
  assert.equal(typeof onMessage.listeners[0], 'function', 'Bridge must listen for explicit capture');
  const listener = onMessage.listeners[0];
  listener({ type: 'state:get' }, { id: 'synthetic-extension' }, (result) => responses.push(result));
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'external-extension' }, (result) => responses.push(result));
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'synthetic-extension', url: 'chrome-extension://synthetic-extension/popup.html' }, (result) => responses.push(result));
  assert.equal(reads.length, 0);
  listener({ type: 'site:capture', nonce: 'synthetic-nonce' }, { id: 'synthetic-extension', url: 'chrome-extension://synthetic-extension/service-worker.js' }, (result) => responses.push(result));
  assert.deepEqual(reads, ['auth_token']);
  assert.equal(responses.at(-1).token, 'synthetic-bridge-token');
  assert.equal(responses.at(-1).nonce, 'synthetic-nonce');
});
