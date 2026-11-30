/* Account credentials are read from storage.session only. No credential is part of UI state. */
(() => {
  'use strict';

  const API_ROOT = 'https://xingchiapi.com/api/v1';
  const SITE_ORIGIN = 'https://xingchiapi.com';
  const METADATA_KEY = 'xingchi.accounts.v1';
  const RUNTIME_KEY = 'xingchi.runtime.v1';
  const PENDING_KEY = 'xingchi.pending.v1';
  const TOKEN_PREFIX = 'xingchi.token.';
  const ALARM_NAME = 'xingchi.hourly-checkin';
  const CAPTURE_TTL = 10 * 60 * 1000;
  const REQUEST_TIMEOUT = 15000;
  const ACCOUNT_SPACING = 2000;
  const READ_PATHS = new Set([
    '/user/profile', '/user/checkin', '/user/welfare', '/user/dedicated-balance',
    '/usage/stats?period=today', '/lottery', '/lottery/blind-box',
  ]);
  const SECTIONS = [
    ['checkin', '/user/checkin'], ['welfare', '/user/welfare'],
    ['dedicatedBalance', '/user/dedicated-balance'], ['usage', '/usage/stats?period=today'],
    ['lottery', '/lottery'], ['blindBox', '/lottery/blind-box'],
  ];
  // Unknown server fields never pass to an extension page. Numeric token counts are public metrics.
  const METRIC_FIELDS = new Set((
    'id group_id group_name name title status enabled claimed_today claimed_at last_checkin_date ' +
    'last_checkin_at total_checkins checkin_count total_count total_reward total_quota reward reward_quota ' +
    'balance quota used remaining total available dedicated_balance dedicated_balances balances groups items amount total_amount per next_at granted ' +
    'daily_limit daily_used weekly_limit weekly_used monthly_limit monthly_used daily_usage weekly_usage ' +
    'daily_usage_usd weekly_usage_usd monthly_usage_usd daily_limit_usd weekly_limit_usd monthly_limit_usd ' +
    'total_requests today_requests total_tokens today_tokens input_tokens output_tokens cache_read_tokens ' +
    'cache_creation_tokens prompt_tokens completion_tokens total_cost actual_cost today_cost today_actual_cost ' +
    'average_duration_ms avg_duration_ms average_first_token_ms rpm tpm request_count tokens cost ' +
    'remaining_spins remaining_boxes spins boxes blind_boxes spin_count box_count available_spins available_boxes available_tickets available_blind_boxes ' +
    'draws_today remaining_today consume_per_ticket consumed_toward_next ' +
    'total_spins total_boxes used_spins used_boxes earned_spins earned_boxes spend spent spent_amount ' +
    'weekly_spend weekly_spent daily_spend daily_spent progress threshold next_threshold required_spend ' +
    'next_reward next_reset_at reset_at resets_at reset_time expires_at server_time timezone currency week_end week_start ' +
    'rebate rebated next_spend next_rebate earned spent_to_next total_spent spend_groups ' +
    'unit rate rate_multiplier percentage total_rebate claimed_rewards rewards tiers milestones ' +
    'today week month stats summary checkin welfare dedicated lottery blindBox data'
  ).split(/\s+/));
  const TEXT_FIELDS = new Set((
    'group_name name title status claimed_at last_checkin_date last_checkin_at next_reset_at reset_at ' +
    'resets_at reset_time expires_at server_time timezone currency unit week_end week_start'
  ).split(/\s+/));
  const ERROR_TEXT = {
    INVALID_MESSAGE: 'Lệnh không hợp lệ.', UNTRUSTED_SENDER: 'Chỉ trang của tiện ích được thực hiện thao tác này.',
    STORAGE_UNAVAILABLE: 'Không thể mở kho phiên an toàn.', NO_PENDING_TAB: 'Hãy mở trang đăng nhập bằng nút thêm tài khoản.',
    CAPTURE_EXPIRED: 'Bước thêm tài khoản đã hết hạn. Hãy thêm lại.', WRONG_TAB: 'Trang đăng nhập đã chuyển sang website khác.',
    CAPTURE_FAILED: 'Chưa nhận được phiên đăng nhập từ trang đã mở.', NO_TOKEN: 'Hãy đăng nhập trên trang đã mở rồi nhận phiên.',
    IDENTITY_MISMATCH: 'ID tài khoản không khớp. Hãy nhận lại phiên đăng nhập.', UNKNOWN_ACCOUNT: 'Không tìm thấy tài khoản.',
    LOGIN_EXPIRED: 'Phiên đã hết hạn. Hãy đăng nhập và nhận lại phiên.', INVALID_PROFILE: 'Website chưa trả ID tài khoản hợp lệ.',
    BAD_RESPONSE: 'Phản hồi website chưa có định dạng hợp lệ.', REQUEST_FAILED: 'Không thể hoàn tất yêu cầu website.',
    TIMEOUT: 'Website phản hồi quá lâu.', RATE_LIMITED: 'Website đang giới hạn số yêu cầu. Hãy thử lại sau.',
    API_ERROR: 'Website chưa hoàn tất yêu cầu.', CANCELLED: 'Đã dừng các bước chưa gửi.',
    DISABLED: 'Tự điểm danh chưa được bật cho tài khoản này.', CHECKIN_UNKNOWN: 'Chưa xác định được trạng thái điểm danh hôm nay.',
    BUSY: 'Tài khoản đang được xử lý.', CHECKIN_ALREADY_CLAIMED: 'Tài khoản đã nhận điểm danh hôm nay.',
  };

  const accounts = new Map();
  const jobs = new Map();
  let pending = null;
  let captureBusy = false;
  let confirmationBusy = false;
  let workTail = Promise.resolve();
  let storageTail = Promise.resolve();
  let alarmTail = Promise.resolve();
  let nextAccountAt = 0;
  let stopGeneration = 0;
  let revisionSequence = 0;
  let initializationFailed = false;
  const queue = { running: false, stopRequested: false, currentAccountId: null, completed: 0, total: 0 };

  class WorkerError extends Error {
    constructor(code) { super(ERROR_TEXT[code] || ERROR_TEXT.REQUEST_FAILED); this.code = code; }
  }
  const fail = (code) => { throw new WorkerError(code); };
  const publicError = (error) => {
    const code = error instanceof WorkerError && Object.hasOwn(ERROR_TEXT, error.code) ? error.code : 'REQUEST_FAILED';
    return { code, message: ERROR_TEXT[code] || ERROR_TEXT.REQUEST_FAILED };
  };
  const idOf = (value) => {
    if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
    return typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) ? value : null;
  };
  const text = (value, secret = '') => typeof value === 'string'
    ? (secret ? value.split(secret).join('[ẩn]') : value).slice(0, 160) : '';
  const tokenKey = (accountId) => TOKEN_PREFIX + accountId;
  const validToken = (value) => typeof value === 'string' && value.length > 0 && value.length <= 16384 && !/[\s\x00-\x1f\x7f]/.test(value);
  const browserTimezone = () => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
  };
  const identityOf = (profile, token = '') => {
    const id = idOf(profile?.id);
    if (!id) fail('INVALID_PROFILE');
    return { id, username: text(profile.username, token), email: text(profile.email, token) };
  };
  const metrics = (value, token = '', depth = 0) => {
    if (depth > 5 || value == null) return null;
    if (Array.isArray(value)) return value.slice(0, 100).map((entry) => metrics(entry, token, depth + 1));
    if (typeof value !== 'object') return typeof value === 'number' && Number.isFinite(value) ? value : null;
    const result = {};
    for (const [key, entry] of Object.entries(value)) {
      if (!METRIC_FIELDS.has(key)) continue;
      if (typeof entry === 'number' && Number.isFinite(entry) || typeof entry === 'boolean' || entry === null) result[key] = entry;
      else if (typeof entry === 'string' && TEXT_FIELDS.has(key)) result[key] = text(entry, token);
      else if (key === 'spend_groups' && Array.isArray(entry)) {
        result[key] = entry.slice(0, 100).map((group) => typeof group === 'string' ? text(group, token) : metrics(group, token, depth + 1));
      } else if (typeof entry === 'object') result[key] = metrics(entry, token, depth + 1);
    }
    return result;
  };

  function restoreDashboard(value, token) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const dashboard = {};
    for (const section of ['profile', ...SECTIONS.map(([name]) => name)]) {
      const source = section === 'dedicatedBalance' && !Object.hasOwn(value, section) ? 'dedicated' : section;
      if (Object.hasOwn(value, source)) dashboard[section] = metrics(value[source], token);
    }
    if (value.errors && typeof value.errors === 'object' && !Array.isArray(value.errors)) {
      dashboard.errors = {};
      for (const [section] of SECTIONS) {
        const source = section === 'dedicatedBalance' && !Object.hasOwn(value.errors, section) ? 'dedicated' : section;
        if (!Object.hasOwn(value.errors, source)) continue;
        const code = value.errors[source]?.code;
        dashboard.errors[section] = publicError(new WorkerError(typeof code === 'string' && Object.hasOwn(ERROR_TEXT, code) ? code : 'REQUEST_FAILED'));
      }
    }
    return dashboard;
  }

  function snapshot() {
    return {
      accounts: [...accounts.values()].map((account) => {
        const dashboard = account.dashboard && { ...account.dashboard };
        // Keep the original public name while the popup uses dedicatedBalance.
        if (dashboard && Object.hasOwn(dashboard, 'dedicatedBalance')) dashboard.dedicated = dashboard.dedicatedBalance;
        if (dashboard?.errors && Object.hasOwn(dashboard.errors, 'dedicatedBalance')) {
          dashboard.errors = { ...dashboard.errors, dedicated: dashboard.errors.dedicatedBalance };
        }
        return {
          accountId: account.accountId, identity: { ...account.identity }, label: account.label, enabled: account.enabled,
          status: account.status, busy: account.busy, dashboard,
          lastCheckedAt: account.lastCheckedAt, lastResult: account.lastResult, error: account.error,
        };
      }),
      pending: pending ? {
        tabId: pending.tabId, accountId: pending.accountId, identity: pending.identity,
        status: pending.accountId ? 'awaiting-confirmation' : 'awaiting-capture', expiresAt: pending.expiresAt,
      } : null,
      queue: { ...queue, stopping: queue.stopRequested },
    };
  }

  function store(operation) {
    const task = storageTail.then(operation);
    storageTail = task.catch(() => {});
    return task;
  }

  function saveMetadata() {
    const metadata = [...accounts.values()].map(({ accountId, identity, label, enabled }) => ({ accountId, identity: { ...identity }, label, enabled }));
    return store(() => chrome.storage.local.set({ [METADATA_KEY]: metadata }));
  }

  async function publish() {
    const state = snapshot();
    await store(() => chrome.storage.session.set({ [RUNTIME_KEY]: state.accounts }));
    try { await chrome.runtime.sendMessage({ type: 'state:changed', state }); } catch { /* The popup may be closed. */ }
  }

  function ensureAlarm() {
    const task = alarmTail.then(async () => {
      if ([...accounts.values()].some((account) => account.enabled)) {
        const alarm = await chrome.alarms.get(ALARM_NAME);
        if (!alarm || alarm.periodInMinutes !== 60) await chrome.alarms.create(ALARM_NAME, { delayInMinutes: 60, periodInMinutes: 60 });
      } else await chrome.alarms.clear(ALARM_NAME);
    });
    alarmTail = task.catch(() => {});
    return task;
  }

  async function initialize() {
    await chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    const [local, session] = await Promise.all([
      chrome.storage.local.get(METADATA_KEY), chrome.storage.session.get(null),
    ]);
    const previous = Array.isArray(session[RUNTIME_KEY]) ? session[RUNTIME_KEY] : [];
    for (const entry of Array.isArray(local[METADATA_KEY]) ? local[METADATA_KEY] : []) {
      const accountId = idOf(entry?.accountId);
      if (!accountId || idOf(entry?.identity?.id) !== accountId) continue;
      const credential = session[tokenKey(accountId)];
      const saved = previous.find((item) => item.accountId === accountId);
      accounts.set(accountId, {
        accountId, identity: identityOf(entry.identity, credential), label: text(entry.label, credential).slice(0, 80), enabled: entry.enabled === true,
        revision: ++revisionSequence, busy: false, controller: null,
        status: validToken(credential) ? 'ready' : 'needs-login',
        dashboard: restoreDashboard(saved?.dashboard, credential),
        lastCheckedAt: typeof saved?.lastCheckedAt === 'string' && Number.isFinite(Date.parse(saved.lastCheckedAt)) ? saved.lastCheckedAt : null,
        lastResult: null, error: null,
      });
    }
    const candidate = session[PENDING_KEY];
    if (candidate && Number.isInteger(candidate.tabId) && candidate.expiresAt > Date.now()) {
      pending = {
        tabId: candidate.tabId, nonce: text(candidate.nonce), expiresAt: candidate.expiresAt,
        accountId: idOf(candidate.accountId), identity: candidate.identity ? identityOf(candidate.identity, candidate.token) : null,
      };
    } else await chrome.storage.session.remove(PENDING_KEY);
    await ensureAlarm();
  }

  const ready = initialize().catch(() => { initializationFailed = true; });

  async function request(path, token, method = 'GET', controller = new AbortController()) {
    if (!validToken(token)) fail('LOGIN_EXPIRED');
    if (!(method === 'GET' && READ_PATHS.has(path) || method === 'POST' && path === '/user/checkin')) fail('INVALID_MESSAGE');
    if (controller.signal.aborted) fail('CANCELLED');
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT);
    try {
      const url = new URL(API_ROOT + path);
      if (method === 'GET') url.searchParams.set('timezone', browserTimezone());
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'X-User-UI-Request': '1',
      };
      if (method === 'POST') headers['Content-Type'] = 'application/json';
      const response = await fetch(url.href, {
        method, credentials: 'omit', redirect: 'error', cache: 'no-store',
        headers, signal: controller.signal,
      });
      if (response.status === 401) fail('LOGIN_EXPIRED');
      if (response.status === 429) fail('RATE_LIMITED');
      let body;
      try { body = await response.json(); } catch { fail(timedOut ? 'TIMEOUT' : controller.signal.aborted ? 'CANCELLED' : 'BAD_RESPONSE'); }
      if (controller.signal.aborted) fail(timedOut ? 'TIMEOUT' : 'CANCELLED');
      if (!body || typeof body !== 'object') fail('BAD_RESPONSE');
      const reasons = [body.reason, body.error?.reason, body.data?.reason, body.data?.error?.reason];
      if (method === 'POST' && reasons.includes('CHECKIN_ALREADY_CLAIMED')) fail('CHECKIN_ALREADY_CLAIMED');
      if (!response.ok) fail('API_ERROR');
      if ('code' in body) {
        if (body.code === 401) fail('LOGIN_EXPIRED');
        if (body.code !== 0 && body.code !== 200) fail('API_ERROR');
        if (!('data' in body)) fail('BAD_RESPONSE');
        return body.data;
      }
      return body;
    } catch (error) {
      if (error instanceof WorkerError) throw error;
      fail(timedOut ? 'TIMEOUT' : controller.signal.aborted ? 'CANCELLED' : 'REQUEST_FAILED');
    } finally { clearTimeout(timeout); }
  }

  function loginTab(tab) {
    try { return new URL(tab.url).origin === SITE_ORIGIN; } catch { return false; }
  }

  function currentPending() {
    if (!pending) fail('NO_PENDING_TAB');
    if (pending.expiresAt <= Date.now()) fail('CAPTURE_EXPIRED');
    return pending;
  }

  async function addAccount() {
    if (captureBusy || confirmationBusy) fail('BUSY');
    const tab = await chrome.tabs.create({ url: SITE_ORIGIN + '/login', active: true });
    pending = { tabId: tab.id, nonce: crypto.randomUUID(), expiresAt: Date.now() + CAPTURE_TTL, accountId: null, identity: null };
    await store(() => chrome.storage.session.set({ [PENDING_KEY]: pending }));
    await publish();
  }

  async function captureAccount() {
    if (captureBusy || confirmationBusy) fail('BUSY');
    const candidate = currentPending();
    captureBusy = true;
    try {
      candidate.accountId = null;
      candidate.identity = null;
      await store(() => chrome.storage.session.set({ [PENDING_KEY]: candidate }));
      const tab = await chrome.tabs.get(candidate.tabId);
      if (!loginTab(tab)) fail('WRONG_TAB');
      const captured = await chrome.tabs.sendMessage(candidate.tabId, { type: 'site:capture', nonce: candidate.nonce }, { frameId: 0 });
      if (pending !== candidate || candidate.expiresAt <= Date.now()) fail('CAPTURE_EXPIRED');
      if (!loginTab(await chrome.tabs.get(candidate.tabId))) fail('WRONG_TAB');
      if (!captured?.ok) fail(captured?.code === 'NO_TOKEN' ? 'NO_TOKEN' : 'CAPTURE_FAILED');
      if (captured.nonce !== candidate.nonce) fail('CAPTURE_FAILED');
      if (!validToken(captured.token)) fail('NO_TOKEN');
      const identity = identityOf(await request('/user/profile', captured.token), captured.token);
      if (pending !== candidate || candidate.expiresAt <= Date.now()) fail('CAPTURE_EXPIRED');
      candidate.accountId = identity.id;
      candidate.identity = identity;
      await store(() => chrome.storage.session.set({ [PENDING_KEY]: { ...candidate, token: captured.token } }));
      if (pending !== candidate) {
        await store(() => chrome.storage.session.remove(PENDING_KEY));
        fail('CAPTURE_EXPIRED');
      }
      await publish();
    } finally { captureBusy = false; }
  }

  async function confirmAccount(accountId, label) {
    if (captureBusy || confirmationBusy) fail('BUSY');
    const candidate = currentPending();
    if (!candidate.accountId || candidate.accountId !== accountId) fail('IDENTITY_MISMATCH');
    confirmationBusy = true;
    try {
      const stored = (await chrome.storage.session.get(PENDING_KEY))[PENDING_KEY];
      if (!stored || stored.nonce !== candidate.nonce || !validToken(stored.token)) fail('NO_TOKEN');
      const identity = identityOf(await request('/user/profile', stored.token), stored.token);
      if (identity.id !== accountId) fail('IDENTITY_MISMATCH');
      if (pending !== candidate || candidate.expiresAt <= Date.now()) fail('CAPTURE_EXPIRED');
      const previous = accounts.get(accountId);
      if (previous) { previous.revision = ++revisionSequence; previous.controller?.abort(); previous.status = 'needs-login'; }
      const previousRevision = previous?.revision;
      await store(() => chrome.storage.session.set({ [tokenKey(accountId)]: stored.token }));
      if (pending !== candidate || accounts.get(accountId) !== previous || previous?.revision !== previousRevision) {
        await store(() => chrome.storage.session.remove(tokenKey(accountId)));
        fail('CANCELLED');
      }
      accounts.set(accountId, {
        accountId, identity, label: text(label ?? previous?.label ?? identity.username, stored.token).trim().slice(0, 80),
        enabled: previous?.enabled === true, revision: ++revisionSequence,
        status: 'ready', busy: false, controller: null, dashboard: null,
        lastCheckedAt: null, lastResult: null, error: null,
      });
      pending = null;
      await store(() => chrome.storage.session.remove(PENDING_KEY));
      await saveMetadata(); await ensureAlarm(); await publish();
    } finally { confirmationBusy = false; }
  }

  function accountFor(accountId) {
    const account = accounts.get(accountId);
    if (!account) fail('UNKNOWN_ACCOUNT');
    return account;
  }

  async function changeAccount(accountId, enabled, remove = false) {
    const account = accountFor(accountId);
    account.revision = ++revisionSequence;
    account.controller?.abort();
    if (remove) {
      accounts.delete(accountId);
      await store(() => chrome.storage.session.remove(tokenKey(accountId)));
      if (pending?.accountId === accountId) {
        pending = null;
        await store(() => chrome.storage.session.remove(PENDING_KEY));
      }
    } else account.enabled = enabled;
    await saveMetadata(); await ensureAlarm(); await publish();
  }

  function assertCurrent(account, revision, generation, kind) {
    if (accounts.get(account.accountId) !== account || account.revision !== revision || generation !== stopGeneration) fail('CANCELLED');
    if (kind === 'checkin' && !account.enabled) fail('DISABLED');
  }

  async function executeJob(accountId, kind, generation, expectedAccount, revision) {
    const account = accounts.get(accountId);
    if (!account || account !== expectedAccount || account.revision !== revision || generation !== stopGeneration || kind === 'checkin' && !account.enabled) return { kind: 'skipped' };
    const token = (await chrome.storage.session.get(tokenKey(accountId)))[tokenKey(accountId)];
    assertCurrent(account, revision, generation, kind);
    if (!validToken(token)) {
      account.status = account.status === 'expired' ? 'expired' : 'needs-login';
      await publish();
      return { kind: 'needs-login' };
    }
    const controller = new AbortController();
    account.controller = controller;
    account.busy = true;
    account.error = null;
    try {
      await publish();
      const profile = await request('/user/profile', token, 'GET', controller);
      assertCurrent(account, revision, generation, kind);
      if (identityOf(profile, token).id !== accountId) fail('IDENTITY_MISMATCH');
      account.dashboard = account.dashboard || {};
      account.dashboard.profile = metrics(profile, token);
      if (kind === 'refresh') {
        const errors = {};
        for (const [section, path] of SECTIONS) {
          assertCurrent(account, revision, generation, kind);
          try {
            const data = await request(path, token, 'GET', controller);
            assertCurrent(account, revision, generation, kind);
            account.dashboard[section] = metrics(data, token);
          } catch (error) {
            assertCurrent(account, revision, generation, kind);
            if (error.code === 'LOGIN_EXPIRED' || controller.signal.aborted) throw error;
            account.dashboard[section] = null;
            errors[section] = publicError(error);
          }
        }
        account.dashboard.errors = errors;
        account.lastResult = { kind: Object.keys(errors).length ? 'partial' : 'refreshed' };
        if (Object.keys(errors).length) account.error = publicError(new WorkerError('API_ERROR'));
      } else {
        const status = await request('/user/checkin', token, 'GET', controller);
        assertCurrent(account, revision, generation, kind);
        account.dashboard.checkin = metrics(status, token);
        if (status?.enabled === false) account.lastResult = { kind: 'disabled' };
        else if (status?.claimed_today === true) account.lastResult = { kind: 'already-claimed' };
        else if (status?.enabled === true && status?.claimed_today === false) {
          assertCurrent(account, revision, generation, kind);
          let alreadyClaimed = false;
          try { await request('/user/checkin', token, 'POST', controller); }
          catch (error) {
            if (error.code !== 'CHECKIN_ALREADY_CLAIMED') throw error;
            alreadyClaimed = true;
          }
          assertCurrent(account, revision, generation, kind);
          const verified = await request('/user/checkin', token, 'GET', controller);
          assertCurrent(account, revision, generation, kind);
          account.dashboard.checkin = metrics(verified, token);
          account.lastResult = { kind: verified?.claimed_today === true ? alreadyClaimed ? 'already-claimed' : 'claimed' : 'submitted-unverified' };
        } else fail('CHECKIN_UNKNOWN');
      }
      assertCurrent(account, revision, generation, kind);
      account.status = 'ready';
      account.lastCheckedAt = new Date().toISOString();
      return account.lastResult;
    } catch (error) {
      if (accounts.get(accountId) !== account || account.revision !== revision) return { kind: 'cancelled' };
      account.error = publicError(error);
      account.lastResult = { kind: error.code === 'CANCELLED' ? 'cancelled' : 'error' };
      if (error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') {
        account.status = error.code === 'LOGIN_EXPIRED' ? 'expired' : 'identity-mismatch';
        account.dashboard = null;
        await store(() => chrome.storage.session.remove(tokenKey(accountId)));
      }
      return account.lastResult;
    } finally {
      if (accounts.get(accountId) === account) {
        account.busy = false;
        account.controller = null;
      }
      nextAccountAt = Date.now() + ACCOUNT_SPACING;
      await publish();
    }
  }

  function scheduleJob(accountId, kind, generation = stopGeneration) {
    const expectedAccount = accounts.get(accountId);
    const revision = expectedAccount?.revision;
    const key = `${accountId}:${kind}:${generation}:${revision}`;
    if (jobs.has(key)) return jobs.get(key);
    const task = workTail.catch(() => {}).then(async () => {
      const wait = Math.max(0, nextAccountAt - Date.now());
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      return executeJob(accountId, kind, generation, expectedAccount, revision);
    });
    jobs.set(key, task);
    workTail = task.finally(() => {
      if (jobs.get(key) === task) jobs.delete(key);
      if (!queue.running && queue.stopRequested && jobs.size === 0) {
        queue.stopRequested = false;
        void publish().catch(() => {});
      }
    });
    workTail.catch(() => {});
    return task;
  }

  async function startQueue() {
    if (queue.running) return;
    if (jobs.size > 0) fail('BUSY');
    const selected = [...accounts.values()].filter((account) => account.enabled).map((account) => ({ account, revision: account.revision }));
    const generation = stopGeneration;
    Object.assign(queue, { running: true, stopRequested: false, currentAccountId: null, completed: 0, total: selected.length });
    await publish();
    void (async () => {
      try {
        for (const { account, revision } of selected) {
          const accountId = account.accountId;
          if (generation !== stopGeneration) break;
          if (accounts.get(accountId) !== account || account.revision !== revision || !account.enabled) continue;
          queue.currentAccountId = accountId;
          await publish();
          if (generation !== stopGeneration) break;
          await scheduleJob(accountId, 'checkin', generation);
          queue.completed++;
        }
      } catch { /* An unavailable store cannot make the next operation safe. Stop this batch. */ }
      finally {
        Object.assign(queue, { running: false, stopRequested: false, currentAccountId: null });
        try { await publish(); } catch { /* Storage failures are reported by the next UI request. */ }
      }
    })();
  }

  async function stopQueue() {
    const active = queue.running || jobs.size > 0 || [...accounts.values()].some((account) => account.busy);
    if (!active) return;
    stopGeneration++;
    queue.stopRequested = true;
    for (const account of accounts.values()) account.controller?.abort();
    await publish();
  }

  function trustedUI(sender) {
    return sender?.id === chrome.runtime.id && !sender.tab && typeof sender.url === 'string'
      && sender.url.startsWith(chrome.runtime.getURL(''));
  }

  async function handle(message, sender) {
    await ready;
    if (!trustedUI(sender)) fail('UNTRUSTED_SENDER');
    if (initializationFailed) fail('STORAGE_UNAVAILABLE');
    if (!message || typeof message.type !== 'string') fail('INVALID_MESSAGE');
    const accountId = idOf(message.accountId);
    switch (message.type) {
      case 'state:get': break;
      case 'account:add': await addAccount(); break;
      case 'account:capture': await captureAccount(); break;
      case 'account:confirm':
        if (!accountId) fail('INVALID_MESSAGE');
        if (message.label !== undefined && typeof message.label !== 'string') fail('INVALID_MESSAGE');
        await confirmAccount(accountId, message.label); break;
      case 'account:remove':
        if (!accountId) fail('INVALID_MESSAGE');
        await changeAccount(accountId, false, true); break;
      case 'account:toggle':
        if (!accountId || typeof message.enabled !== 'boolean') fail('INVALID_MESSAGE');
        await changeAccount(accountId, message.enabled); break;
      case 'account:refresh':
      case 'checkin:run': {
        if (!accountId) fail('INVALID_MESSAGE');
        const account = accountFor(accountId);
        if (message.type === 'checkin:run' && !account.enabled) fail('DISABLED');
        const result = await scheduleJob(accountId, message.type === 'account:refresh' ? 'refresh' : 'checkin');
        if (result.kind === 'error') fail(account.error?.code || 'REQUEST_FAILED');
        if (result.kind === 'needs-login') fail('LOGIN_EXPIRED');
        break;
      }
      case 'queue:start': await startQueue(); break;
      case 'queue:stop': await stopQueue(); break;
      default: fail('INVALID_MESSAGE');
    }
    return { ok: true, state: snapshot() };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'state:changed') return false;
    handle(message, sender).then(sendResponse, (error) => {
      sendResponse({ ok: false, error: publicError(error), ...(trustedUI(sender) ? { state: snapshot() } : {}) });
    });
    return true;
  });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === ALARM_NAME) void ready.then(() => {
      if (!initializationFailed) return startQueue();
    }).catch(() => {});
  });
  for (const event of [chrome.runtime.onInstalled, chrome.runtime.onStartup]) event.addListener(() => {
    void ready.then(() => { if (!initializationFailed) return ensureAlarm(); }).catch(() => {});
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    if (pending?.tabId === tabId) {
      pending = null;
      void store(() => chrome.storage.session.remove(PENDING_KEY)).then(publish).catch(() => {});
    }
  });
})();
