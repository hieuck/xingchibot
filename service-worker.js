/* Credentials persist only in the dedicated, trusted extension token store; never in UI state. */
importScripts('insights.js');
(() => {
  'use strict';

  const API_ROOT = 'https://xingchiapi.com/api/v1';
  const SITE_ORIGIN = 'https://xingchiapi.com';
  const METADATA_KEY = 'xingchi.accounts.v1';
  const RUNTIME_KEY = 'xingchi.runtime.v1';
  const PENDING_KEY = 'xingchi.pending.v1';
  const SOURCE_TAB_KEY = 'xingchi.source-tab.v1';
  const SOURCE_OWNER_KEY = 'xingchi.source-owner.v1';
  const SOURCE_MARKER_KEY = 'xingchi.bot-tab.v1';
  const INSIGHTS_KEY = 'xingchi.insights.v1';
  const insightsAPI = globalThis.XingchiInsights;
  const TOKEN_PREFIX = 'xingchi.token.';
  const REFRESH_PREFIX = 'xingchi.refresh.';
  const ALARM_NAME = 'xingchi.reset';
  const TICKET_ALARM_NAME = 'xingchi.tickets';
  const CAPTURE_ALARM_NAME = 'xingchi.capture';
  const RESET_ZONES = { 'Asia/Shanghai': 8, 'Asia/Ho_Chi_Minh': 7, UTC: 0 };
  const DEFAULT_RESET_ZONE = 'Asia/Shanghai';
  const DAY = 24 * 60 * 60 * 1000;
  const RESET_GRACE = 30000;
  const EVENT_COOLDOWN = 30000;
  const MAX_SPINS_PER_EVENT = 20;
  const MAX_BLIND_BOXES_PER_EVENT = 10;
  const CAPTURE_TTL = 10 * 60 * 1000;
  const REQUEST_TIMEOUT = 15000;
  const ACCOUNT_SPACING = 2000;
  const KEY_PAGE_SIZE = 10;
  const workerInstance = crypto.randomUUID();
  const keyViewVersion = (account) => `${workerInstance}:${account.revision}:${stopGeneration}`;
  const keyReadPath = (path) => /^\/keys\?page=(?:[1-9]\d{0,3}|10000)&page_size=10$/.test(path)
    || /^\/keys\/[1-9]\d{0,18}$/.test(path);
  const READ_PATHS = new Set([
    '/user/profile', '/user/checkin', '/user/welfare', '/user/dedicated-balance',
    '/usage/stats?period=today', '/lottery', '/lottery/blind-box',
  ]);
  const BALANCE_EVENTS = new Set([
    'GET /api/v1/user/profile', 'GET /api/v1/auth/me',
    'POST /api/v1/user/checkin', 'POST /api/v1/lottery/draw', 'POST /api/v1/lottery/blind-box/open',
    'POST /api/v1/redeem', 'POST /api/v1/user/aff/transfer',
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
    'draws_today remaining_today total_tickets used_tickets consume_per_ticket consumed_toward_next prize_index prize_kind prize_amount reward_type reward_value moreAvailable ' +
    'total_spins total_boxes used_spins used_boxes earned_spins earned_boxes spend spent spent_amount ' +
    'weekly_spend weekly_spent daily_spend daily_spent progress threshold next_threshold required_spend ' +
    'next_reward next_reset_at reset_at resets_at reset_time expires_at server_time timezone currency week_end week_start ' +
    'rebate rebated next_spend next_rebate earned spent_to_next total_spent spend_groups ' +
    'unit rate rate_multiplier percentage total_rebate claimed_rewards rewards tiers milestones ' +
    'today week month stats summary checkin welfare dedicated lottery blindBox data'
  ).split(/\s+/));
  const TEXT_FIELDS = new Set((
    'group_name name title status claimed_at last_checkin_date last_checkin_at next_reset_at reset_at ' +
    'resets_at reset_time expires_at server_time timezone currency unit week_end week_start prize_kind reward_type'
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
    SPIN_UNKNOWN: 'Chưa xác định được số vé hoặc giới hạn quay của tài khoản.',
    SPIN_UNCERTAIN: 'Chưa xác minh được lượt quay trước. Kiểm tra lịch sử trước khi cho phép tiếp tục.',
    INVALID_REGISTER: 'Thông tin đăng ký chưa hợp lệ. Nhập email hợp lệ và mật khẩu tối thiểu 6 ký tự.',
    NOTIFICATIONS_DENIED: 'Chưa được cấp quyền thông báo. Bật quyền trực tiếp trong bảng tổng hợp.',
  };

  const insights = { history: [], settings: insightsAPI.settingsOf(null), notified: {}, lastNoticeAt: 0 };
  const accounts = new Map();
  const jobs = new Map();
  // Tabs the extension opened for /login (add / re-login). The login helper only
  // auto-submits on these, never on a normal visit to the login page.
  const extensionLoginTabs = new Set();
  let sourceTabId = null;
  let sourceTabNonce = null;
  let sourceTabClaimId = null;
  let browserStarting = false;
  let sourceStartup = Promise.resolve();
  let pending = null;
  let registerProgress = null;
  let captureBusy = false;
  let confirmationBusy = false;
  let connectionError = null;
  let workTail = Promise.resolve();
  let storageTail = Promise.resolve();
  let alarmTail = Promise.resolve();
  let alertTail = Promise.resolve();
  let notificationListenerInstalled = false;
  let nextAccountAt = 0;
  let stopGeneration = 0;
  let revisionSequence = 0;
  let initializationFailed = false;
  let queueTask = null;
  let queueAgain = false;
  let balanceTask = null;
  let balancesDirty = false;
  let ticketRecheckPending = false;
  let lastSourceWake = -Infinity;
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

  const calendarReset = (zone, now = Date.now()) => {
    const offset = (RESET_ZONES[zone] ?? RESET_ZONES[DEFAULT_RESET_ZONE]) * 60 * 60 * 1000;
    const today = Math.floor((now + offset) / DAY) * DAY - offset + RESET_GRACE;
    return today > now ? today : today + DAY;
  };
  const resetTimestamp = (value) => {
    const match = typeof value === 'string'
      ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?(Z|[+-](?:0\d|1\d|2[0-3]):[0-5]\d)$/.exec(value)
      : null;
    if (!match) return null;
    const [, yearText, monthText, dayText, hourText, minuteText, secondText, , offset] = match;
    const year = Number(yearText); const month = Number(monthText); const day = Number(dayText);
    const hour = Number(hourText); const minute = Number(minuteText); const second = Number(secondText);
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (month < 1 || month > 12 || day < 1 || day > daysInMonth[month - 1]
      || hour > 23 || minute > 59 || second > 59) return null;
    if (offset !== 'Z' && Number(offset.slice(1, 3)) > 23) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
  };
  const explicitReset = (value) => {
    const normalized = resetTimestamp(value);
    return normalized ? Date.parse(normalized) + RESET_GRACE : null;
  };
  const checkinReset = (account) => {
    const supplied = explicitReset(account.dashboard?.checkin?.next_reset_at);
    return supplied > Date.now() ? supplied : calendarReset(account.resetTimezone);
  };
  const restoreCompletion = (value) => Number.isSafeInteger(value) && value > Date.now()
    && value <= Date.now() + DAY + RESET_GRACE ? value : 0;
  function rememberCheckin(account, status, token) {
    account.dashboard.checkin = metrics(status, token);
    account.checkinDoneUntil = status?.claimed_today === true ? checkinReset(account) : 0;
    if (status?.claimed_today === true) account.checkinPendingUntil = 0;
    const pendingUntil = account.checkinPendingUntil > Date.now() ? account.checkinPendingUntil : 0;
    account.nextCheckinAt = account.checkinDoneUntil || pendingUntil
      ? new Date(account.checkinDoneUntil || pendingUntil).toISOString() : null;
  }
  function rememberLottery(account, status, token) {
    account.dashboard.lottery = metrics(status, token);
    account.spinEmptyUntil = !account.spinPending && status?.enabled === true && status?.available_tickets === 0
      ? calendarReset(account.resetTimezone) : 0;
  }
  function restoreSpinPending(value) {
    if (!value || !Number.isSafeInteger(value.tickets) || value.tickets < 0 || !Number.isSafeInteger(value.draws) || value.draws < 0
      || !Number.isFinite(value.at) || value.at < 0) return null;
    return {
      tickets: value.tickets, draws: value.draws,
      used: Number.isSafeInteger(value.used) && value.used >= 0 ? value.used : null,
      resetAt: resetTimestamp(value.resetAt), at: value.at,
    };
  }

  function restoreDashboard(value, token) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const dashboard = {};
    for (const section of ['profile', ...SECTIONS.map(([name]) => name)]) {
      const source = section === 'dedicatedBalance' && !Object.hasOwn(value, section) ? 'dedicated' : section;
      if (Object.hasOwn(value, source)) dashboard[section] = metrics(value[source], token);
    }
    if (value.errors && typeof value.errors === 'object' && !Array.isArray(value.errors)) {
      dashboard.errors = {};
      for (const section of ['profile', ...SECTIONS.map(([name]) => name)]) {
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
          spinEnabled: account.spinEnabled, resetTimezone: account.resetTimezone, spinPending: Boolean(account.spinPending),
          nextCheckinAt: account.nextCheckinAt, lastSpinResult: account.lastSpinResult, automationNotBefore: account.automationNotBefore,
          blindBoxEnabled: account.blindBoxEnabled, blindBoxDay: account.blindBoxDay, lastBlindBoxResult: account.lastBlindBoxResult,
          status: account.status, busy: account.busy, busyKind: account.busy ? account.busyKind : null, dashboard,
          keyViewVersion: keyViewVersion(account),
          lastCheckedAt: account.lastCheckedAt, usageCheckedAt: account.usageCheckedAt, lastResult: account.lastResult, error: account.error,
        };
      }),
      register: registerProgress,
      connectionError,
      pending: pending ? {
        tabId: pending.tabId, accountId: pending.accountId, identity: pending.identity,
        status: pending.accountId ? 'awaiting-confirmation' : 'awaiting-capture', expiresAt: pending.expiresAt,
      } : null,
      queue: { ...queue, stopping: queue.stopRequested },
      history: insightsAPI.cleanHistory(insights.history, new Set(accounts.keys())),
      alerts: insightsAPI.alertsFor(accounts.values(), insights.settings),
      alertSettings: { ...insights.settings },
    };
  }

  function store(operation) {
    const task = storageTail.then(operation);
    storageTail = task.catch(() => {});
    return task;
  }

  function saveInsights(force = false) {
    return store(async () => {
      const previous = JSON.stringify([insights.history, insights.notified]);
      insights.history = insightsAPI.cleanHistory(insights.history, new Set(accounts.keys()));
      insights.notified = insightsAPI.cleanNotified(insights.notified, new Set(accounts.keys()));
      if (force || previous !== JSON.stringify([insights.history, insights.notified])) {
        await chrome.storage.local.set({ [INSIGHTS_KEY]: insights });
      }
    });
  }

  function installNotificationListener() {
    if (notificationListenerInstalled || !chrome.notifications?.onClicked) return;
    notificationListenerInstalled = true;
    chrome.notifications.onClicked.addListener((id) => {
      if (id !== 'xingchi.summary') return;
      void chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html'), active: true }).catch(() => {});
      void chrome.notifications.clear(id).catch(() => {});
    });
  }

  function totalAvailableSpins() {
    let total = 0;
    let hasData = false;
    for (const account of accounts.values()) {
      const lottery = account.dashboard?.lottery;
      if (!lottery || lottery.enabled === false) continue;
      const spins = Number(lottery.available_tickets);
      if (Number.isFinite(spins)) { total += Math.max(0, spins); hasData = true; }
    }
    return hasData ? total : null;
  }

  async function syncIcon(alerts = insightsAPI.alertsFor(accounts.values(), insights.settings)) {
    try {
      const spins = totalAvailableSpins();
      // Ưu tiên số vé quay khả dụng; không có dữ liệu vé thì hiển thị số cảnh báo.
      const text = spins !== null && spins > 0
        ? (spins > 99 ? '99+' : String(spins))
        : (alerts.length ? (alerts.length > 99 ? '99+' : String(alerts.length)) : '');
      await chrome.action?.setBadgeBackgroundColor({ color: spins ? '#0d9488' : '#b45309' });
      await chrome.action?.setBadgeText({ text });
    } catch { /* A badge failure must not interrupt a safely locked job. */ }
  }

  function syncAlerts(summary = null) {
    const task = alertTail.then(async () => {
      const alerts = insightsAPI.alertsFor(accounts.values(), insights.settings);
      await syncIcon(alerts);
      installNotificationListener();
      if (queue.running || [...accounts.values()].some((account) => account.busy)) return;
      const active = new Set(alerts.map((alert) => alert.accountId));
      let changed = false;
      for (const [accountId, mark] of Object.entries(insights.notified)) {
        const account = accounts.get(accountId);
        const balance = account?.dashboard?.profile?.balance;
        const resolvedBalance = mark.code !== 'LOW_BALANCE' || insights.settings.lowBalance === null
          || typeof balance === 'number' && Number.isFinite(balance) && balance >= insights.settings.lowBalance;
        const checkedAt = mark.code === 'LOW_BALANCE'
          ? Math.max(Date.parse(account?.lastCheckedAt) || 0, account?.balanceCheckedAt || 0) : Date.parse(account?.lastCheckedAt);
        if (!account || !active.has(accountId) && resolvedBalance && checkedAt > mark.at) {
          delete insights.notified[accountId]; changed = true;
        }
      }
      if (changed) await saveInsights(true);
      if (!insights.settings.desktop || insightsAPI.isQuietTime(insights.settings)
        || !chrome.notifications?.create || !await chrome.permissions?.contains({ permissions: ['notifications'] })) return;
      const noticeCode = (code) => ['LOGIN_EXPIRED', 'IDENTITY_MISMATCH', 'NEEDS_LOGIN'].includes(code) ? 'NEEDS_LOGIN' : code;
      const fresh = alerts.filter((alert) => insights.notified[alert.accountId]?.code !== noticeCode(alert.code));
      const now = Date.now();
      if (now - insights.lastNoticeAt < (fresh.length ? 5 * 60000 : 30 * 60000) || !fresh.length && !summary) return;
      for (const alert of fresh) insights.notified[alert.accountId] = { code: noticeCode(alert.code), at: now };
      insights.lastNoticeAt = now;
      // Commit anti-spam markers first; a worker crash cannot cause repeated notifications.
      await saveInsights(true);
      await chrome.notifications.create('xingchi.summary', {
        type: 'basic', iconUrl: chrome.runtime.getURL('icon-128.png'), title: 'XingchiBot',
        message: summary
          ? `Đã xử lý ${summary.completed}/${summary.total} tài khoản; ${alerts.length} tài khoản cần chú ý. Mở bảng tổng hợp để xem kết quả.`
          : `${alerts.length} tài khoản cần chú ý. Mở bảng tổng hợp để kiểm tra.`,
      });
    });
    alertTail = task.catch(() => {});
    return alertTail;
  }

  async function configureAlerts(message) {
    if (!insightsAPI.validSettings(message)) fail('INVALID_MESSAGE');
    if (message.desktop && !await chrome.permissions?.contains({ permissions: ['notifications'] })) fail('NOTIFICATIONS_DENIED');
    insights.settings = insightsAPI.settingsOf(message);
    await saveInsights(true);
    await publish();
  }

  function recordActivity(fields) {
    const entry = { ...fields, id: crypto.randomUUID(), at: new Date().toISOString() };
    return store(async () => {
      insights.history = insightsAPI.cleanHistory([entry, ...insights.history], new Set(accounts.keys()));
      await chrome.storage.local.set({ [INSIGHTS_KEY]: insights });
    });
  }

  async function recordJob(account, kind, source) {
    const result = account.lastResult || { kind: 'error' };
    const log = (action, outcome) => recordActivity({
      accountId: account.accountId, action, source,
      outcome: action === 'spin' && account.spinPending ? 'uncertain'
        : action === 'checkin' && account.checkinPendingUntil > Date.now() ? 'submitted-unverified' : outcome.kind,
      count: outcome.count ?? null, errorCode: account.error?.code ?? null,
    });
    if (kind === 'refresh') await log('refresh', result);
    else if (kind === 'checkin') await log('checkin', result);
    else if (result.kind === 'automated') {
      if (result.checkin) await log('checkin', result.checkin);
      if (result.spin) await log('spin', result.spin);
    } else if (['claimed', 'already-claimed', 'disabled', 'submitted-unverified'].includes(result.kind)) await log('checkin', result);
    else if (account.spinPending) await log('spin', { kind: 'uncertain', count: account.lastSpinResult?.count });
    else if (account.checkinPendingUntil > Date.now()) await log('checkin', { kind: 'submitted-unverified' });
    else await log('automation', result);
  }

  async function readToken(accountId) {
    return (await chrome.storage.local.get(tokenKey(accountId)))[tokenKey(accountId)] ?? null;
  }

  // The token is the one credential that must outlive the browser, so it stays in the
  // extension's own storage. It is never part of metadata, snapshots, broadcasts or logs.
  function writeToken(accountId, token) {
    return store(() => chrome.storage.local.set({ [tokenKey(accountId)]: token }))
      .then(() => store(() => chrome.storage.session.remove(tokenKey(accountId))));
  }

  const refreshKey = (accountId) => REFRESH_PREFIX + accountId;
  async function readRefreshToken(accountId) {
    return (await chrome.storage.local.get(refreshKey(accountId)))[refreshKey(accountId)] ?? null;
  }
  function writeRefreshToken(accountId, value) {
    if (!validToken(value)) return Promise.resolve();
    return store(() => chrome.storage.local.set({ [refreshKey(accountId)]: value }))
      .then(() => store(() => chrome.storage.session.remove(refreshKey(accountId))));
  }
  async function clearRefreshToken(accountId) {
    await store(() => chrome.storage.local.remove(refreshKey(accountId)));
    await store(() => chrome.storage.session.remove(refreshKey(accountId)));
  }
  async function saveSession(accountId, token, refreshToken) {
    await writeToken(accountId, token);
    if (validToken(refreshToken)) await writeRefreshToken(accountId, refreshToken);
    else await clearRefreshToken(accountId);
  }
  async function saveConnectionSession(accountId, token, refreshToken, candidate, expected, revision) {
    const keys = [tokenKey(accountId), refreshKey(accountId)];
    const previous = await chrome.storage.local.get(keys);
    const sameAccount = () => accounts.get(accountId) === expected && expected?.revision === revision;
    if (!sameAccount()) fail('CANCELLED');
    if (candidate) await assertPending(candidate);
    await saveSession(accountId, token, refreshToken);
    if (!sameAccount() || candidate && (pending !== candidate || candidate.expiresAt <= Date.now())) {
      if (sameAccount()) {
        await store(async () => {
          await chrome.storage.local.remove(keys);
          if (Object.keys(previous).length) await chrome.storage.local.set(previous);
        });
      } else await clearToken(accountId);
      if (candidate) await assertPending(candidate);
      fail('CANCELLED');
    }
  }

  async function clearToken(accountId) {
    await store(() => chrome.storage.local.remove(tokenKey(accountId)));
    await store(() => chrome.storage.session.remove(tokenKey(accountId)));
    await clearRefreshToken(accountId);
  }

  function saveMetadata() {
    const metadata = [...accounts.values()].map(({ accountId, identity, label, enabled, spinEnabled, resetTimezone, spinPending, checkinPendingUntil, checkinDoneUntil, spinEmptyUntil, blindBoxEnabled, blindBoxDay, lastCheckedAt, dashboard }) => (
      { accountId, identity: { ...identity }, label, enabled, spinEnabled, resetTimezone, spinPending, checkinPendingUntil, checkinDoneUntil, spinEmptyUntil, blindBoxEnabled, blindBoxDay, lastCheckedAt,
        balance: Number.isFinite(dashboard?.profile?.balance) ? dashboard.profile.balance : null }
    ));
    return store(() => chrome.storage.local.set({ [METADATA_KEY]: metadata }));
  }

  async function publish(summary = null) {
    const state = snapshot();
    await store(() => chrome.storage.session.set({ [RUNTIME_KEY]: state.accounts }));
    await syncAlerts(summary);
    try { await chrome.runtime.sendMessage({ type: 'state:changed', state }); } catch { /* The popup may be closed. */ }
  }

  function ensureAlarm() {
    const task = alarmTail.then(async () => {
      await chrome.alarms.clear('xingchi.hourly-checkin');
      await chrome.alarms.clear('xingchi.daily-checkin');
      const deadlines = [...accounts.values()].flatMap((account) => [
        ...(account.enabled ? [account.checkinDoneUntil > Date.now() ? account.checkinDoneUntil : checkinReset(account)] : []),
        ...(account.spinEnabled ? [calendarReset(account.resetTimezone)] : []),
      ]);
      if (deadlines.length) {
        const when = Math.min(...deadlines);
        const alarm = await chrome.alarms.get(ALARM_NAME);
        if (!alarm || alarm.periodInMinutes || (alarm.scheduledTime ?? alarm.when) !== when) {
          await chrome.alarms.create(ALARM_NAME, { when });
        }
      } else await chrome.alarms.clear(ALARM_NAME);
    });
    alarmTail = task.catch(() => {});
    return task;
  }

  async function initialize() {
    await chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    if (typeof chrome.storage.local.setAccessLevel === 'function') {
      await chrome.storage.local.setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
    }
    const [stored, session] = await Promise.all([
      chrome.storage.local.get(null), chrome.storage.session.get(null),
    ]);
    // Move verified legacy tokens to their durable credential keys; only the last
    // finite profile balance joins metadata, while other dashboard metrics stay session-only.
    const migratedTokens = {};
    const sessionTokenKeys = [];
    for (const [key, value] of Object.entries(session)) {
      if (!key.startsWith(TOKEN_PREFIX)) continue;
      sessionTokenKeys.push(key);
      if (validToken(value) && !stored[key]) migratedTokens[key] = value;
    }
    if (Object.keys(migratedTokens).length) {
      await chrome.storage.local.set(migratedTokens);
      Object.assign(stored, migratedTokens);
    }
    // Only drop the session copies after the durable copy is in place, so a failed
    // write cannot lose a credential the user already verified.
    if (sessionTokenKeys.length) await chrome.storage.session.remove(sessionTokenKeys);
    const local = stored;
    const previous = Array.isArray(session[RUNTIME_KEY]) ? session[RUNTIME_KEY] : [];
    for (const entry of Array.isArray(local[METADATA_KEY]) ? local[METADATA_KEY] : []) {
      const accountId = idOf(entry?.accountId);
      if (!accountId || idOf(entry?.identity?.id) !== accountId) continue;
      const credential = local[tokenKey(accountId)];
      const saved = previous.find((item) => item.accountId === accountId);
      const checkinDoneUntil = Object.hasOwn(entry, 'checkinDoneUntil') ? restoreCompletion(entry.checkinDoneUntil)
        : saved?.dashboard?.checkin?.claimed_today === true ? restoreCompletion(Date.parse(saved.nextCheckinAt)) : 0;
      const spinEmptyUntil = restoreCompletion(entry.spinEmptyUntil);
      let dashboard = restoreDashboard(saved?.dashboard, credential);
      // Durable values, including a cleared balance, can be newer than the session snapshot.
      const balance = Object.hasOwn(entry, 'balance') ? entry.balance : dashboard?.profile?.balance;
      if (dashboard || Number.isFinite(balance)) {
        dashboard = dashboard || {};
        dashboard.profile = { ...dashboard.profile, balance: Number.isFinite(balance) ? balance : null };
      }
      if (checkinDoneUntil || spinEmptyUntil) {
        dashboard = dashboard || {};
        if (checkinDoneUntil) dashboard.checkin = { ...dashboard.checkin, claimed_today: true };
        if (spinEmptyUntil) dashboard.lottery = { ...dashboard.lottery, enabled: true, available_tickets: 0 };
      }
      accounts.set(accountId, {
        accountId, identity: identityOf(entry.identity, credential), label: text(entry.label, credential).slice(0, 80), enabled: entry.enabled === true,
        spinEnabled: entry.spinEnabled === true,
        blindBoxEnabled: entry.blindBoxEnabled === true,
        blindBoxDay: typeof entry.blindBoxDay === 'string' ? entry.blindBoxDay : null,
        resetTimezone: Object.hasOwn(RESET_ZONES, entry.resetTimezone) ? entry.resetTimezone : DEFAULT_RESET_ZONE,
        spinPending: restoreSpinPending(entry.spinPending),
        checkinPendingUntil: Number.isFinite(entry.checkinPendingUntil) && entry.checkinPendingUntil > 0 ? entry.checkinPendingUntil : 0,
        checkinDoneUntil, spinEmptyUntil,
        nextCheckinAt: checkinDoneUntil ? new Date(checkinDoneUntil).toISOString()
          : typeof saved?.nextCheckinAt === 'string' && Number.isFinite(Date.parse(saved.nextCheckinAt)) ? saved.nextCheckinAt : null,
        lastSpinResult: restoreSpinPending(entry.spinPending) ? { kind: 'uncertain', count: 0 }
          : spinEmptyUntil ? { kind: 'no-tickets', count: 0 } : null,
        lastBlindBoxResult: null,
        automationNotBefore: Number.isFinite(saved?.automationNotBefore) && saved.automationNotBefore < Date.now() + EVENT_COOLDOWN ? saved.automationNotBefore : 0,
        revision: ++revisionSequence, busy: false, controller: null,
        status: validToken(credential) ? 'ready' : 'needs-login',
        dashboard,
        lastCheckedAt: resetTimestamp(entry.lastCheckedAt) || resetTimestamp(saved?.lastCheckedAt),
        usageCheckedAt: resetTimestamp(saved?.usageCheckedAt),
        lastResult: null, error: null,
      });
    }
    const savedInsights = local[INSIGHTS_KEY];
    insights.history = insightsAPI.cleanHistory(savedInsights?.history, new Set(accounts.keys()));
    const checkedOutcomes = new Set(['refreshed', 'partial', 'claimed', 'already-claimed', 'disabled', 'spun', 'no-tickets', 'daily-limit']);
    for (const account of accounts.values()) {
      if (!account.lastCheckedAt) {
        const checked = insights.history.find((event) => event.accountId === account.accountId
          && ['refresh', 'checkin', 'spin'].includes(event.action) && checkedOutcomes.has(event.outcome));
        account.lastCheckedAt = checked?.at || null;
      }
    }
    await saveMetadata();
    insights.settings = insightsAPI.settingsOf(savedInsights?.settings);
    insights.notified = insightsAPI.cleanNotified(savedInsights?.notified, new Set(accounts.keys()));
    insights.lastNoticeAt = Number.isFinite(savedInsights?.lastNoticeAt) && savedInsights.lastNoticeAt <= Date.now()
      && savedInsights.lastNoticeAt >= 0 ? savedInsights.lastNoticeAt : 0;
    await saveInsights(true);
    await syncAlerts();
    const savedOwner = local[SOURCE_OWNER_KEY];
    if (!browserStarting && Number.isInteger(savedOwner?.tabId) && savedOwner.tabId >= 0
      && typeof savedOwner.nonce === 'string' && /^[0-9a-f-]{36}$/.test(savedOwner.nonce)) {
      sourceTabId = savedOwner.tabId;
      sourceTabNonce = savedOwner.nonce;
      try { await assertSourceTab(sourceTabId); } catch { await forgetSourceTab(sourceTabId); }
    } else if (!browserStarting && !Object.hasOwn(local, SOURCE_OWNER_KEY)
      && Number.isInteger(session[SOURCE_TAB_KEY]) && session[SOURCE_TAB_KEY] >= 0) {
      // The old session record is still trusted; it cannot be recovered after a reload.
      try { await claimSourceTab(session[SOURCE_TAB_KEY]); } catch { await forgetSourceTab(sourceTabId); }
    } else await store(async () => {
      await chrome.storage.session.remove(SOURCE_TAB_KEY);
      await chrome.storage.local.remove(SOURCE_OWNER_KEY);
    });
    const candidate = session[PENDING_KEY];
    if (!browserStarting && candidate?.prepared === true && Number.isInteger(candidate.tabId) && candidate.tabId >= 0 && candidate.tabId === sourceTabId
      && typeof candidate.nonce === 'string' && candidate.nonce.length > 0 && candidate.nonce.length <= 160
      && Number.isFinite(candidate.expiresAt) && candidate.expiresAt > Date.now() && candidate.expiresAt <= Date.now() + CAPTURE_TTL) {
      pending = {
        tabId: candidate.tabId, nonce: text(candidate.nonce), expiresAt: candidate.expiresAt,
        accountId: idOf(candidate.accountId), identity: candidate.identity ? identityOf(candidate.identity, candidate.token) : null,
        mode: candidate.mode, targetAccountId: idOf(candidate.targetAccountId), prepared: true,
        retiredDocumentId: typeof candidate.retiredDocumentId === 'string' ? candidate.retiredDocumentId : null,
      };
      await chrome.alarms.create(CAPTURE_ALARM_NAME, { when: pending.expiresAt });
    } else {
      if (candidate) connectionError = publicError(new WorkerError('CAPTURE_EXPIRED'));
      await chrome.storage.session.remove(PENDING_KEY);
      await chrome.alarms.clear(CAPTURE_ALARM_NAME);
    }
    await ensureAlarm();
  }

  const ready = initialize().catch(() => { initializationFailed = true; });

  async function request(path, token, method = 'GET', controller = new AbortController(), timezone = browserTimezone()) {
    if (!validToken(token)) fail('LOGIN_EXPIRED');
    if (!(method === 'GET' && (READ_PATHS.has(path) || keyReadPath(path)) || method === 'POST' && ['/user/checkin', '/lottery/draw', '/lottery/blind-box/open'].includes(path))) fail('INVALID_MESSAGE');
    if (controller.signal.aborted) fail('CANCELLED');
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT);
    try {
      const url = new URL(API_ROOT + path);
      if (method === 'GET') url.searchParams.set('timezone', timezone);
      const headers = {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'X-User-UI-Request': '1',
      };
      if (method === 'POST' && path === '/user/checkin') headers['Content-Type'] = 'application/json';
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

  // Renewal shares the job's cancellation guard; a late reply may not restore old credentials.
  async function refreshSession(accountId, controller, current) {
    const refreshToken = await readRefreshToken(accountId);
    current();
    if (!validToken(refreshToken)) return false;
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT);
    let access; let nextRefresh;
    try {
      const response = await fetch(API_ROOT + '/auth/refresh', {
        method: 'POST', credentials: 'omit', redirect: 'error', cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }), signal: controller.signal,
      });
      if (timedOut) fail('TIMEOUT');
      current();
      if (response.status === 401) return false;
      if (response.status === 429) fail('RATE_LIMITED');
      if (!response.ok) fail('API_ERROR');
      const payload = await response.json();
      if (timedOut) fail('TIMEOUT');
      current();
      if (payload?.code === 401) return false;
      if (payload && 'code' in payload && payload.code !== 0 && payload.code !== 200) fail('API_ERROR');
      const data = payload?.data ?? payload;
      access = data?.access_token ?? data?.accessToken;
      nextRefresh = data?.refresh_token ?? data?.refreshToken ?? refreshToken;
      if (!validToken(access) || !validToken(nextRefresh)) fail('BAD_RESPONSE');
    } catch (error) {
      if (timedOut) fail('TIMEOUT');
      current();
      if (error instanceof WorkerError) throw error;
      fail('REQUEST_FAILED');
    } finally { clearTimeout(timeout); }
    const profile = await request('/user/profile', access, 'GET', controller);
    current();
    if (identityOf(profile, access).id !== accountId) fail('IDENTITY_MISMATCH');
    const keys = [tokenKey(accountId), refreshKey(accountId)];
    await store(async () => {
      current();
      const previous = await chrome.storage.local.get(keys);
      await chrome.storage.session.remove(keys);
      current();
      await chrome.storage.local.set({ [tokenKey(accountId)]: access, [refreshKey(accountId)]: nextRefresh });
      try { current(); } catch (error) {
        // Restore inside storageTail, before a queued removal or reconnection can write.
        await chrome.storage.local.remove(keys);
        if (Object.keys(previous).length) await chrome.storage.local.set(previous);
        throw error;
      }
    });
    current();
    return true;
  }

  // Retry once only after a definite 401 and verified renewal of this same account.
  async function authedRequest(accountId, path, method = 'GET', controller = new AbortController(), timezone = browserTimezone()) {
    const account = accounts.get(accountId);
    const revision = account?.revision;
    const generation = stopGeneration;
    const current = () => {
      if (!account || controller.signal.aborted) fail('CANCELLED');
      assertCurrent(account, revision, generation);
    };
    let token = await readToken(accountId);
    current();
    if (!validToken(token)) fail('LOGIN_EXPIRED');
    try {
      const result = await request(path, token, method, controller, timezone);
      current();
      return result;
    } catch (error) {
      if (error?.code !== 'LOGIN_EXPIRED') throw error;
      current();
      if (!await refreshSession(accountId, controller, current)) throw error;
      token = await readToken(accountId);
      current();
      if (!validToken(token)) throw error;
      const result = await request(path, token, method, controller, timezone);
      current();
      return result;
    }
  }

  function loginTab(tab) {
    try { return new URL(tab.url).origin === SITE_ORIGIN; } catch { return false; }
  }

  // A newly opened tab can expose only pendingUrl before its first commit.
  function initialSourceLoad(tab) {
    return tab?.status === 'loading' && (!tab.url || tab.url === 'about:blank')
      && loginTab({ url: tab.pendingUrl });
  }

  // True for the auth endpoints (login/register), which must be left before switching.
  function isAuthPageUrl(url) {
    try {
      const path = new URL(url).pathname;
      return path === '/login' || path === '/register' || path.startsWith('/login/') || path.startsWith('/register/');
    } catch { return false; }
  }

  // A durable ID is only a hint; the exact tab must also retain its own marker.
  async function forgetSourceTab(tabId) {
    if (sourceTabId !== tabId) return;
    sourceTabId = null;
    sourceTabNonce = null;
    if (sourceTabClaimId === tabId) sourceTabClaimId = null;
    extensionLoginTabs.delete(tabId);
    await store(async () => {
      await chrome.storage.session.remove(SOURCE_TAB_KEY);
      await chrome.storage.local.remove(SOURCE_OWNER_KEY);
    });
  }

  async function claimSourceTab(tabId) {
    const tab = await chrome.tabs.get(tabId);
    if ((!loginTab(tab) && !initialSourceLoad(tab)) || tab.pendingUrl && !loginTab({ url: tab.pendingUrl })) fail('WRONG_TAB');
    const nonce = crypto.randomUUID();
    sourceTabId = tabId;
    sourceTabNonce = nonce;
    sourceTabClaimId = tabId;
    try {
      if (!await waitForTabComplete(tabId)) fail('CAPTURE_FAILED');
      const loaded = await chrome.tabs.get(tabId);
      if (sourceTabId !== tabId || sourceTabNonce !== nonce || !loginTab(loaded)
        || loaded.pendingUrl && !loginTab({ url: loaded.pendingUrl })) fail('WRONG_TAB');
      const marked = await chrome.scripting.executeScript({
        target: { tabId },
        func: (key, value) => {
          if (location.origin !== 'https://xingchiapi.com') return false;
          sessionStorage.setItem(key, value);
          return sessionStorage.getItem(key) === value;
        },
        args: [SOURCE_MARKER_KEY, nonce],
      });
      if (marked?.[0]?.result !== true) fail('CAPTURE_FAILED');
      if (sourceTabId !== tabId || sourceTabNonce !== nonce) fail('WRONG_TAB');
      await assertSourceTab(tabId);
      await store(async () => {
        if (sourceTabId !== tabId || sourceTabNonce !== nonce) fail('WRONG_TAB');
        await chrome.storage.local.set({ [SOURCE_OWNER_KEY]: { tabId, nonce } });
        await chrome.storage.session.set({ [SOURCE_TAB_KEY]: tabId });
      });
      return loaded;
    } finally {
      if (sourceTabClaimId === tabId) sourceTabClaimId = null;
    }
  }

  async function sourceTab(url) {
    if (sourceTabId !== null) {
      const id = sourceTabId;
      let tab;
      try { tab = await assertSourceTab(id); } catch { /* The old tab is no longer owned. */ }
      if (tab) {
        await chrome.tabs.update(id, { active: true });
        const destination = isAuthPageUrl(url) ? url : tab.url;
        return await navigateSourceTab(id, destination === tab.url ? null : destination);
      }
      await forgetSourceTab(id);
    }
    const tab = await chrome.tabs.create({ url, active: true });
    return claimSourceTab(tab.id);
  }

  async function assertSourceTab(tabId) {
    let tab;
    try { tab = await chrome.tabs.get(tabId); } catch { /* A closed tab has no ownership. */ }
    const nonce = sourceTabNonce;
    let matches = false;
    if (sourceTabId === tabId && nonce && loginTab(tab) && (!tab.pendingUrl || loginTab({ url: tab.pendingUrl }))) {
      try {
        const result = await chrome.scripting.executeScript({
          target: { tabId },
          func: (key, value) => location.origin === 'https://xingchiapi.com' && sessionStorage.getItem(key) === value,
          args: [SOURCE_MARKER_KEY, nonce],
        });
        matches = result?.[0]?.result === true;
      } catch { /* A discarded or unavailable document cannot prove ownership. */ }
    }
    if (!matches || sourceTabId !== tabId || sourceTabNonce !== nonce) {
      await forgetSourceTab(tabId);
      fail('WRONG_TAB');
    }
    return tab;
  }

  async function resetConnection() {
    extensionLoginTabs.clear();
    registerProgress = null;
    await clearPending();
  }

  // Install listeners before navigation: tabs.update/reload resolves before the
  // replacement document finishes loading. Never prepare capture on the old one.
  async function navigateSourceTab(tabId, url = null) {
    await assertSourceTab(tabId);
    let finish;
    let started = false;
    const completion = new Promise((resolve) => { finish = resolve; });
    const listener = (id, changeInfo, tab) => {
      if (id !== tabId) return;
      if (!loginTab(tab) || tab.pendingUrl && !loginTab({ url: tab.pendingUrl })) { finish(false); return; }
      if (changeInfo.status === 'loading') started = true;
      if (started && changeInfo.status === 'complete') finish(true);
    };
    const removed = (id) => { if (id === tabId) finish(false); };
    chrome.tabs.onUpdated.addListener(listener);
    chrome.tabs.onRemoved.addListener(removed);
    const timer = setTimeout(() => finish(false), 20000);
    try {
      if (url) await chrome.tabs.update(tabId, { url });
      else await chrome.tabs.reload(tabId);
      if (!await completion) fail('CAPTURE_FAILED');
      return await assertSourceTab(tabId);
    } finally {
      clearTimeout(timer);
      chrome.tabs.onUpdated.removeListener(listener);
      chrome.tabs.onRemoved.removeListener(removed);
    }
  }

  // Switch only the managed source tab; keep its non-auth route and install the
  // matching access/refresh pair. Manual source tabs are never injection targets.
  async function switchSourceAccount(accountId) {
    if (captureBusy || confirmationBusy) fail('BUSY');
    const account = accounts.get(accountId);
    if (!account) fail('UNKNOWN_ACCOUNT');
    if (account.status !== 'ready') fail('LOGIN_EXPIRED');
    captureBusy = true;
    const revision = account.revision;
    const assertAccount = () => {
      if (accounts.get(accountId) !== account || account.revision !== revision || account.status !== 'ready') fail('CANCELLED');
    };
    try {
      await resetConnection();
      const token = await readToken(accountId);
      const refreshToken = await readRefreshToken(accountId);
      assertAccount();
      if (!validToken(token)) fail('NO_TOKEN');
      const target = await sourceTab(SITE_ORIGIN + '/dashboard');
      if (!await waitForTabComplete(target.id)) fail('CAPTURE_FAILED');
      await assertSourceTab(target.id);
      assertAccount();
      const installed = await chrome.scripting.executeScript({
        target: { tabId: target.id },
        func: (value, refresh, key, nonce) => {
          if (typeof nonce !== 'string' || !nonce || location.origin !== 'https://xingchiapi.com' || sessionStorage.getItem(key) !== nonce) return false;
          localStorage.setItem('auth_token', value);
          if (refresh) localStorage.setItem('refresh_token', refresh);
          else localStorage.removeItem('refresh_token');
          return true;
        },
        args: [token, refreshToken, SOURCE_MARKER_KEY, sourceTabNonce],
      });
      if (installed?.[0]?.result !== true) fail('WRONG_TAB');
      const tab = await assertSourceTab(target.id);
      assertAccount();
      await navigateSourceTab(tab.id, isAuthPageUrl(tab.url) ? SITE_ORIGIN + '/dashboard' : null);
      try { if (tab.windowId != null && chrome.windows?.update) await chrome.windows.update(tab.windowId, { focused: true }); } catch {}
      await publish();
    } finally { captureBusy = false; }
  }

  async function clearPending(candidate = pending, error = null) {
    if (pending !== candidate) return;
    pending = null;
    connectionError = error;
    await store(async () => {
      await chrome.storage.session.remove(PENDING_KEY);
      await chrome.alarms.clear(CAPTURE_ALARM_NAME);
    });
  }

  async function expirePending() {
    if (!pending || pending.expiresAt > Date.now()) return false;
    await clearPending(pending, publicError(new WorkerError('CAPTURE_EXPIRED')));
    return true;
  }

  async function currentPending() {
    await expirePending();
    if (!pending) fail(connectionError?.code || 'NO_PENDING_TAB');
    return pending;
  }

  async function assertPending(candidate) {
    await expirePending();
    if (pending !== candidate) fail('CAPTURE_EXPIRED');
  }

  async function beginPending(tabId, mode = 'add', targetAccountId = null) {
    connectionError = null;
    const candidate = { tabId, mode, targetAccountId, prepared: false, nonce: crypto.randomUUID(), expiresAt: Date.now() + CAPTURE_TTL, accountId: null, identity: null };
    pending = candidate;
    await store(async () => {
      await chrome.storage.session.set({ [PENDING_KEY]: candidate });
      await chrome.alarms.create(CAPTURE_ALARM_NAME, { when: candidate.expiresAt });
    });
    return candidate;
  }

  async function finishPreparing(candidate) {
    await assertPending(candidate);
    await assertSourceTab(candidate.tabId);
    const results = await chrome.scripting.executeScript({
      target: { tabId: candidate.tabId }, func: () => location.origin === 'https://xingchiapi.com',
    });
    await assertPending(candidate);
    if (Array.isArray(results) && results[0]?.result !== true) fail('WRONG_TAB');
    if (typeof results?.[0]?.documentId === 'string') candidate.deliveryDocumentId = results[0].documentId;
    candidate.prepared = true;
    await store(() => chrome.storage.session.set({ [PENDING_KEY]: candidate }));
    await assertPending(candidate);
  }

  function connectionSender(sender) {
    return pending?.prepared === true && sender?.id === chrome.runtime.id && sender.frameId === 0
      && Number.isInteger(sender.tab?.id) && sender.tab.id === pending?.tabId && loginTab(sender)
      && (!pending.retiredDocumentId || sender.documentId !== pending.retiredDocumentId);
  }

  async function waitForTabComplete(tabId, timeoutMs = 20000) {
    try {
      const existing = await chrome.tabs.get(tabId);
      if (existing.status === 'complete') return true;
    } catch { return false; }
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve(ok);
      };
      const listener = (id, changeInfo) => { if (id === tabId && changeInfo.status === 'complete') finish(true); };
      const timer = setTimeout(() => finish(false), timeoutMs);
      chrome.tabs.onUpdated.addListener(listener);
    });
  }

  async function prepareLogin(mode = 'add', accountId = null) {
    await resetConnection();
    const tab = await sourceTab(SITE_ORIGIN + '/login');
    const candidate = await beginPending(tab.id, mode, accountId);
    try {
      if (!await waitForTabComplete(tab.id)) fail('CAPTURE_FAILED');
      await assertPending(candidate);
      await assertSourceTab(tab.id);
      const cleaned = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: (key, nonce) => {
          if (typeof nonce !== 'string' || !nonce || location.origin !== 'https://xingchiapi.com' || sessionStorage.getItem(key) !== nonce) return false;
          localStorage.removeItem('auth_token');
          localStorage.removeItem('refresh_token');
          sessionStorage.clear();
          sessionStorage.setItem(key, nonce);
          return true;
        },
        args: [SOURCE_MARKER_KEY, sourceTabNonce],
      });
      if (cleaned?.[0]?.result !== true) fail('WRONG_TAB');
      if (typeof cleaned?.[0]?.documentId === 'string') candidate.retiredDocumentId = cleaned[0].documentId;
      await assertPending(candidate);
      const current = await assertSourceTab(tab.id);
      extensionLoginTabs.add(tab.id);
      await navigateSourceTab(tab.id, new URL(current.url).pathname === '/login' ? null : SITE_ORIGIN + '/login');
      await finishPreparing(candidate);
      return tab;
    } catch (error) {
      extensionLoginTabs.delete(tab.id);
      await clearPending(candidate);
      if (error instanceof WorkerError) throw error;
      fail('CAPTURE_FAILED');
    }
  }

  async function addAccount() {
    if (captureBusy || confirmationBusy) fail('BUSY');
    captureBusy = true;
    try {
      await prepareLogin();
      await publish();
    } finally { captureBusy = false; }
  }

  async function registerAccount(email, password, invite) {
    if (captureBusy || confirmationBusy) fail('BUSY');
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('INVALID_REGISTER');
    if (typeof password !== 'string' || password.length < 6) fail('INVALID_REGISTER');
    if (invite !== undefined && invite !== null && (typeof invite !== 'string' || invite.length > 120)) fail('INVALID_MESSAGE');
    captureBusy = true;
    let candidate = null;
    try {
      await resetConnection();
      const tab = await sourceTab(SITE_ORIGIN + '/register');
      candidate = await beginPending(tab.id, 'register');
      if (!await waitForTabComplete(tab.id)) fail('CAPTURE_FAILED');
      // Hard navigation destroys the old helper job, even when already on /register.
      for (let attempt = 0; attempt < 3; attempt++) {
        await assertPending(candidate);
        await assertSourceTab(tab.id);
        const cleaned = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: (key, nonce) => {
            if (typeof nonce !== 'string' || !nonce || location.origin !== 'https://xingchiapi.com' || sessionStorage.getItem(key) !== nonce) return false;
            localStorage.removeItem('auth_token');
            localStorage.removeItem('refresh_token');
            sessionStorage.clear();
            sessionStorage.setItem(key, nonce);
            return true;
          },
          args: [SOURCE_MARKER_KEY, sourceTabNonce],
        });
        if (cleaned?.[0]?.result !== true) fail('WRONG_TAB');
        if (typeof cleaned?.[0]?.documentId === 'string') candidate.retiredDocumentId = cleaned[0].documentId;
        await assertPending(candidate);
        const current = await navigateSourceTab(tab.id, SITE_ORIGIN + '/register');
        if (new URL(current.url).pathname === '/register') break;
      }
      const current = await assertSourceTab(tab.id);
      await assertPending(candidate);
      if (new URL(current.url).pathname !== '/register') fail('CAPTURE_FAILED');
      // Preparation precedes delivery so the helper's synchronous progress is not
      // dropped. captureBusy still blocks any session capture until delivery ends.
      await finishPreparing(candidate);
      registerProgress = { code: 'opened', at: Date.now(), hasSession: false };
      let delivered = false;
      for (let attempt = 0; attempt < 10 && !delivered; attempt++) {
        await assertPending(candidate);
        await assertSourceTab(tab.id);
        try {
          const acknowledgement = await chrome.tabs.sendMessage(tab.id, { type: 'register:start', nonce: candidate.nonce, email, password, invite: invite || '' },
            { frameId: 0, ...(candidate.deliveryDocumentId ? { documentId: candidate.deliveryDocumentId } : {}) });
          if (acknowledgement?.ok !== true) fail('CAPTURE_FAILED');
          delivered = true;
        } catch {
          if (attempt < 9) await new Promise((resolve) => setTimeout(resolve, 250));
        }
      }
      await assertPending(candidate);
      if (!delivered) {
        await clearPending(candidate);
        registerProgress = { code: 'error', at: Date.now(), hasSession: false, note: 'helper-unavailable' };
      }
      await publish();
    } catch (error) {
      if (candidate) await clearPending(candidate);
      if (error instanceof WorkerError) throw error;
      fail('CAPTURE_FAILED');
    } finally { captureBusy = false; }
  }

  async function acceptSession(candidate, token, refreshToken) {
    const identity = identityOf(await request('/user/profile', token), token);
    await assertPending(candidate);
    if (candidate.targetAccountId && identity.id !== candidate.targetAccountId) fail('IDENTITY_MISMATCH');
    if (candidate.targetAccountId) {
      await reconnectSession(candidate.targetAccountId, token, refreshToken, identity, candidate);
    } else {
      candidate.accountId = identity.id;
      candidate.identity = identity;
      await store(() => chrome.storage.session.set({ [PENDING_KEY]: { ...candidate, token, refreshToken } }));
      await assertPending(candidate);
    }
    connectionError = null;
    await publish();
  }

  async function autoDetectToken(message, sender) {
    await expirePending();
    if (!connectionSender(sender) || !pending || pending.accountId || message.nonce !== pending.nonce
      || captureBusy || confirmationBusy || !validToken(message.token)) return;
    const candidate = pending;
    captureBusy = true;
    try {
      await acceptSession(candidate, message.token, validToken(message.refreshToken) ? message.refreshToken : null);
    } catch (error) {
      // A failed website credential cannot identify which saved account owns it.
      if (pending === candidate) connectionError = publicError(error);
      await publish();
    } finally { captureBusy = false; }
  }

  async function captureAccount() {
    if (captureBusy || confirmationBusy) fail('BUSY');
    captureBusy = true;
    try {
      const candidate = await currentPending();
      candidate.accountId = null;
      candidate.identity = null;
      connectionError = null;
      await store(() => chrome.storage.session.set({ [PENDING_KEY]: candidate }));
      const tab = await chrome.tabs.get(candidate.tabId);
      if (!loginTab(tab)) fail('WRONG_TAB');
      const captured = await chrome.tabs.sendMessage(candidate.tabId, { type: 'site:capture', nonce: candidate.nonce }, { frameId: 0 });
      await assertPending(candidate);
      if (!loginTab(await chrome.tabs.get(candidate.tabId))) fail('WRONG_TAB');
      if (!captured?.ok) fail(captured?.code === 'NO_TOKEN' ? 'NO_TOKEN' : 'CAPTURE_FAILED');
      if (captured.nonce !== candidate.nonce) fail('CAPTURE_FAILED');
      if (!validToken(captured.token)) fail('NO_TOKEN');
      await acceptSession(candidate, captured.token, validToken(captured.refreshToken) ? captured.refreshToken : null);
    } finally { captureBusy = false; }
  }

  async function confirmAccount(accountId, label) {
    if (captureBusy || confirmationBusy) fail('BUSY');
    confirmationBusy = true;
    try {
      const candidate = await currentPending();
      if (!candidate.accountId || candidate.accountId !== accountId) fail('IDENTITY_MISMATCH');
      const stored = (await chrome.storage.session.get(PENDING_KEY))[PENDING_KEY];
      if (!stored || stored.nonce !== candidate.nonce || !validToken(stored.token)) fail('NO_TOKEN');
      const identity = identityOf(await request('/user/profile', stored.token), stored.token);
      if (identity.id !== accountId) fail('IDENTITY_MISMATCH');
      await assertPending(candidate);
      const previous = accounts.get(accountId);
      const previousStatus = previous?.status;
      if (previous) { previous.revision = ++revisionSequence; previous.controller?.abort(); previous.status = 'needs-login'; }
      const previousRevision = previous?.revision;
      try {
        await saveConnectionSession(accountId, stored.token, stored.refreshToken, candidate, previous, previousRevision);
      } catch (error) {
        if (previous && accounts.get(accountId) === previous && previous.revision === previousRevision) previous.status = previousStatus;
        throw error;
      }
      accounts.set(accountId, {
        accountId, identity, label: text(label ?? previous?.label ?? identity.username, stored.token).trim().slice(0, 80),
        enabled: previous?.enabled ?? true, spinEnabled: previous?.spinEnabled ?? true,
        blindBoxEnabled: previous?.blindBoxEnabled ?? false,
        blindBoxDay: previous?.blindBoxDay || null,
        resetTimezone: Object.hasOwn(RESET_ZONES, previous?.resetTimezone) ? previous.resetTimezone : DEFAULT_RESET_ZONE,
        spinPending: restoreSpinPending(previous?.spinPending),
        checkinPendingUntil: Number.isFinite(previous?.checkinPendingUntil) ? previous.checkinPendingUntil : 0,
        checkinDoneUntil: previous?.checkinDoneUntil || 0, spinEmptyUntil: 0,
        nextCheckinAt: previous?.nextCheckinAt || null,
        lastSpinResult: previous?.lastSpinResult || null,
        lastBlindBoxResult: previous?.lastBlindBoxResult || null,
        automationNotBefore: 0,
        revision: ++revisionSequence,
        status: 'ready', busy: false, controller: null, dashboard: previous?.dashboard || null,
        lastCheckedAt: previous?.lastCheckedAt || null, usageCheckedAt: previous?.usageCheckedAt || null, lastResult: null, error: null,
      });
      await clearPending(candidate);
      await saveMetadata();
      await recordActivity({ accountId, action: 'connection', outcome: 'connected', source: 'manual' });
      await ensureAlarm(); await publish();
    } finally { confirmationBusy = false; }
  }

  async function reconnectSession(accountId, token, refreshToken, identity, candidate = null) {
    const account = accounts.get(accountId);
    if (!account) return;
    account.revision = ++revisionSequence;
    const revision = account.revision;
    account.controller?.abort();
    await saveConnectionSession(accountId, token, refreshToken, candidate, account, revision);
    if (candidate) await clearPending(candidate);
    if (accounts.get(accountId) !== account || account.revision !== revision) fail('CANCELLED');
    account.status = 'ready';
    account.identity = identity;
    account.error = null;
    await saveMetadata();
    await recordActivity({ accountId, action: 'connection', outcome: 'reconnected', source: 'manual' });
    await ensureAlarm(); await publish();
  }

  async function reloginAccount(accountId) {
    if (captureBusy || confirmationBusy) fail('BUSY');
    const account = accounts.get(accountId);
    if (!account) fail('UNKNOWN_ACCOUNT');
    if (account.status === 'ready') return { alreadyConnected: true };
    captureBusy = true;
    try {
      await resetConnection();
      const sourceTabs = (await chrome.tabs.query({ url: `${SITE_ORIGIN}/*` }))
        .filter((tab) => tab.status === 'complete' && !isAuthPageUrl(tab.url));
      for (const tab of sourceTabs) {
        const nonce = crypto.randomUUID();
        let captured = null;
        let identity = null;
        try {
          captured = await chrome.tabs.sendMessage(tab.id, { type: 'site:capture', nonce }, { frameId: 0 });
          if (captured?.ok && captured.nonce === nonce && validToken(captured.token)) {
            identity = identityOf(await request('/user/profile', captured.token), captured.token);
          }
        } catch {
          // Tab nguồn hết phiên/lỗi (ví dụ site trả 401 với token cũ): bỏ qua, thử tab
          // khác thay vì hủy cả lượt đăng nhập lại.
          identity = null;
        }
        if (!identity || identity.id !== accountId) continue;
        await reconnectSession(accountId, captured.token, validToken(captured.refreshToken) ? captured.refreshToken : null, identity);
        return { reconnected: true };
      }
      const tab = await prepareLogin('relogin', accountId);
      await publish();
      return { openedLogin: true, tabId: tab.id };
    } finally { captureBusy = false; }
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
      await saveInsights();
      await clearToken(accountId);
      if (pending?.accountId === accountId || pending?.targetAccountId === accountId) await clearPending();
    } else account.enabled = enabled;
    await saveMetadata(); await ensureAlarm(); await publish();
  }

  async function changeAutomation(accountId, options) {
    const account = accountFor(accountId);
    const hasSpin = Object.hasOwn(options, 'spinEnabled');
    const hasBox = Object.hasOwn(options, 'blindBoxEnabled');
    const hasZone = Object.hasOwn(options, 'resetTimezone');
    if ((!hasSpin && !hasBox && !hasZone) || (hasSpin && typeof options.spinEnabled !== 'boolean')
      || (hasBox && typeof options.blindBoxEnabled !== 'boolean')
      || (hasZone && !Object.hasOwn(RESET_ZONES, options.resetTimezone))) fail('INVALID_MESSAGE');
    account.revision = ++revisionSequence;
    account.controller?.abort();
    if (hasSpin) {
      account.spinEnabled = options.spinEnabled;
      if (options.spinEnabled) account.spinEmptyUntil = 0;
    }
    if (hasBox) account.blindBoxEnabled = options.blindBoxEnabled;
    if (hasZone) {
      account.resetTimezone = options.resetTimezone;
      account.nextCheckinAt = null;
      account.checkinDoneUntil = 0;
      account.spinEmptyUntil = 0;
    }
    await saveMetadata(); await ensureAlarm(); await publish();
  }

  function assertCurrent(account, revision, generation, kind) {
    if (accounts.get(account.accountId) !== account || account.revision !== revision || generation !== stopGeneration) fail('CANCELLED');
    if (kind === 'checkin' && !account.enabled) fail('DISABLED');
  }

  async function refreshProfile(account, controller, revision, generation, kind) {
    const profile = await authedRequest(account.accountId, '/user/profile', 'GET', controller);
    assertCurrent(account, revision, generation, kind);
    const token = await readToken(account.accountId);
    assertCurrent(account, revision, generation, kind);
    if (identityOf(profile, token).id !== account.accountId) fail('IDENTITY_MISMATCH');
    account.dashboard = account.dashboard || {};
    account.dashboard.profile = { ...metrics(profile, token), balance: Number.isFinite(profile.balance) ? profile.balance : null };
    account.balanceCheckedAt = Date.now();
    if (account.dashboard.errors) delete account.dashboard.errors.profile;
  }

  function profileError(account, error) {
    account.dashboard = account.dashboard || {};
    account.dashboard.errors = { ...account.dashboard.errors, profile: publicError(error) };
  }

  async function mutateAndRefresh(account, path, controller, revision, generation, kind) {
    let result; let actionError;
    try { result = await authedRequest(account.accountId, path, 'POST', controller); }
    catch (error) { actionError = error; }
    if (actionError?.code === 'LOGIN_EXPIRED' || actionError?.code === 'IDENTITY_MISMATCH') throw actionError;
    assertCurrent(account, revision, generation, kind);
    // Balance failures must not abort the action's counter verification.
    const balanceController = new AbortController();
    account.controller = balanceController;
    try {
      await refreshProfile(account, balanceController, revision, generation, kind);
      await saveMetadata(); await publish();
    } catch (error) {
      assertCurrent(account, revision, generation, kind);
      if (error.code === 'CANCELLED' || error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') throw error;
      if (error.code !== 'CANCELLED') profileError(account, error);
    } finally {
      if (accounts.get(account.accountId) === account && account.controller === balanceController) account.controller = controller;
    }
    if (actionError) throw actionError;
    return result;
  }

  function sourceDay(value, zone) {
    const offset = (RESET_ZONES[zone] ?? RESET_ZONES[DEFAULT_RESET_ZONE]) * 60 * 60 * 1000;
    return Math.floor((value + offset) / DAY);
  }

  function lotteryCounters(value) {
    return value?.enabled === true
      && Number.isSafeInteger(value.available_tickets) && value.available_tickets >= 0
      && Number.isSafeInteger(value.draws_today) && value.draws_today >= 0
      && Number.isSafeInteger(value.daily_limit) && value.daily_limit >= 0;
  }

  function spinConfirmed(after, intent, zone) {
    const confirmedResetAt = resetTimestamp(after?.reset_at);
    const weeklyUsage = typeof intent.resetAt === 'string' && intent.resetAt === confirmedResetAt
      && Number.isSafeInteger(intent.used) && Number.isSafeInteger(after?.used_tickets) && after.used_tickets === intent.used + 1;
    const sameSourceDay = sourceDay(intent.at, zone) === sourceDay(Date.now(), zone);
    // A prize or weekly usage alone cannot refresh cached ticket/daily allowances.
    // Keep the durable intent until the counters used to authorize the next POST agree.
    return after?.available_tickets === intent.tickets - 1
      && (sameSourceDay ? after?.draws_today === intent.draws + 1 : weeklyUsage);
  }

  async function checkinTask(account, token, controller, revision, generation, kind, force = false) {
    if (!account.enabled) return { kind: 'disabled' };
    if (!force && account.checkinDoneUntil > Date.now()) {
      return { kind: 'already-claimed' };
    }
    const status = await authedRequest(account.accountId, '/user/checkin', 'GET', controller, account.resetTimezone);
    assertCurrent(account, revision, generation, kind);
    account.dashboard = account.dashboard || {};
    rememberCheckin(account, status, token);
    if (status?.claimed_today === true) {
      account.checkinPendingUntil = 0;
      await saveMetadata();
      return { kind: 'already-claimed' };
    }
    if (status?.enabled === false) return { kind: 'disabled' };
    if (status?.enabled !== true || status?.claimed_today !== false) fail('CHECKIN_UNKNOWN');
    if (account.checkinPendingUntil > Date.now()) return { kind: 'submitted-unverified' };
    account.checkinPendingUntil = 0;
    account.spinEmptyUntil = 0;
    assertCurrent(account, revision, generation, kind);
    account.checkinPendingUntil = checkinReset(account);
    await saveMetadata();
    let alreadyClaimed = false;
    try { await mutateAndRefresh(account, '/user/checkin', controller, revision, generation, kind); }
    catch (error) {
      if (error.code !== 'CHECKIN_ALREADY_CLAIMED') throw error;
      alreadyClaimed = true;
    }
    assertCurrent(account, revision, generation, kind);
    const verified = await authedRequest(account.accountId, '/user/checkin', 'GET', controller, account.resetTimezone);
    assertCurrent(account, revision, generation, kind);
    rememberCheckin(account, verified, token);
    await saveMetadata();
    return { kind: verified?.claimed_today === true ? alreadyClaimed ? 'already-claimed' : 'claimed' : 'submitted-unverified' };
  }

  async function spinTask(account, token, controller, revision, generation, kind, resume = false) {
    if (!account.spinEnabled) return { kind: 'disabled', count: 0 };
    account.dashboard = account.dashboard || {};
    let status = await authedRequest(account.accountId, '/lottery', 'GET', controller, account.resetTimezone);
    assertCurrent(account, revision, generation, kind);
    rememberLottery(account, status, token);
    let count = 0;
    if (!account.spinPending && status?.enabled === false) {
      account.lastSpinResult = { kind: 'disabled', count };
      return account.lastSpinResult;
    }
    if (!account.spinPending && status?.enabled === true && status?.available_tickets === 0) {
      account.lastSpinResult = { kind: 'no-tickets', count };
      return account.lastSpinResult;
    }
    if (!lotteryCounters(status)) {
      account.error = publicError(new WorkerError('SPIN_UNKNOWN'));
      account.lastSpinResult = { kind: 'error', count };
      return account.lastSpinResult;
    }
    if (account.spinPending) {
      if (!resume) {
        account.lastSpinResult = { kind: 'uncertain', count };
        return account.lastSpinResult;
      }
      if (spinConfirmed(status, account.spinPending, account.resetTimezone)) count = 1;
      account.spinPending = null;
      rememberLottery(account, status, token);
      await saveMetadata();
    }
    while (count < MAX_SPINS_PER_EVENT) {
      if (!lotteryCounters(status)) break;
      if (status.available_tickets === 0) {
        account.lastSpinResult = { kind: count ? 'spun' : 'no-tickets', count };
        return account.lastSpinResult;
      }
      if (status.daily_limit > 0 && status.draws_today >= status.daily_limit) {
        account.lastSpinResult = { kind: count ? 'spun' : 'daily-limit', count };
        return account.lastSpinResult;
      }
      assertCurrent(account, revision, generation, kind);
      const intent = {
        tickets: status.available_tickets, draws: status.draws_today,
        used: Number.isSafeInteger(status.used_tickets) ? status.used_tickets : null,
        resetAt: resetTimestamp(status.reset_at), at: Date.now(),
      };
      account.spinPending = intent;
      await saveMetadata();
      let result;
      try {
        result = await mutateAndRefresh(account, '/lottery/draw', controller, revision, generation, kind);
        assertCurrent(account, revision, generation, kind);
        status = await authedRequest(account.accountId, '/lottery', 'GET', controller, account.resetTimezone);
        assertCurrent(account, revision, generation, kind);
      } catch (error) {
        account.lastSpinResult = { kind: 'uncertain', count };
        if (error.code === 'CANCELLED' || error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') throw error;
        account.error = publicError(new WorkerError('SPIN_UNCERTAIN'));
        return account.lastSpinResult;
      }
      account.dashboard.lottery = metrics(status, token);
      if (!spinConfirmed(status, intent, account.resetTimezone)) {
        account.lastSpinResult = { kind: 'uncertain', count };
        account.error = publicError(new WorkerError('SPIN_UNCERTAIN'));
        return account.lastSpinResult;
      }
      count++;
      account.spinPending = null;
      rememberLottery(account, status, token);
      account.lastSpinResult = { kind: 'spun', count, result: metrics(result, token) };
      await saveMetadata();
    }
    if (count >= MAX_SPINS_PER_EVENT) account.lastSpinResult = { kind: 'spun', count, moreAvailable: true };
    return account.lastSpinResult || { kind: 'no-tickets', count };
  }

  async function blindBoxTask(account, token, controller, revision, generation, kind) {
    if (!account.blindBoxEnabled) return { kind: 'disabled' };
    const today = sourceDay(Date.now(), account.resetTimezone);
    if (account.blindBoxDay === today) return { kind: 'already-opened', count: 0 };
    account.dashboard = account.dashboard || {};
    const status = await authedRequest(account.accountId, '/lottery/blind-box', 'GET', controller, account.resetTimezone);
    assertCurrent(account, revision, generation, kind);
    let available = Number.isFinite(status?.available) ? status.available : 0;
    if (available <= 0) {
      account.lastBlindBoxResult = { kind: 'no-boxes', count: 0 };
      return account.lastBlindBoxResult;
    }
    const usedBefore = Number.isFinite(status?.used) ? status.used : 0;
    let count = 0;
    try {
      while (count < MAX_BLIND_BOXES_PER_EVENT && available > 0) {
        assertCurrent(account, revision, generation, kind);
        const result = await mutateAndRefresh(account, '/lottery/blind-box/open', controller, revision, generation, kind);
        assertCurrent(account, revision, generation, kind);
        if (!Number.isFinite(result?.available)) {
          account.blindBoxDay = today;
          account.lastBlindBoxResult = { kind: 'uncertain', count };
          return account.lastBlindBoxResult;
        }
        available = result.available;
        count += 1;
        account.dashboard.blindBox = { ...(account.dashboard.blindBox || {}), available, used: usedBefore + count };
      }
    } catch (error) {
      if (error.code === 'CANCELLED' || error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') throw error;
      account.blindBoxDay = today;
      account.lastBlindBoxResult = { kind: 'error', count };
      return account.lastBlindBoxResult;
    }
    account.blindBoxDay = today;
    account.lastBlindBoxResult = { kind: 'opened', count };
    await saveMetadata();
    return account.lastBlindBoxResult;
  }

  async function executeJob(accountId, kind, generation, expectedAccount, revision, source) {
    const automated = kind === 'automation' || kind === 'resumeSpin';
    const account = accounts.get(accountId);
    if (!account || account !== expectedAccount || account.revision !== revision || generation !== stopGeneration
      || kind === 'checkin' && !account.enabled || kind === 'resumeSpin' && !account.spinEnabled) return { kind: 'skipped' };
    const token = await readToken(accountId);
    assertCurrent(account, revision, generation, kind);
    if (!validToken(token)) {
      account.status = account.status === 'expired' ? 'expired' : 'needs-login';
      await recordActivity({ accountId, action: kind === 'refresh' ? 'refresh' : kind === 'checkin' ? 'checkin' : 'automation',
        outcome: 'needs-login', source, errorCode: 'NEEDS_LOGIN' });
      await publish();
      return { kind: 'needs-login' };
    }
    const controller = new AbortController();
    account.controller = controller;
    account.busy = true;
    account.busyKind = kind;
    if (kind === 'balance') {
      try {
        await publish();
        await refreshProfile(account, controller, revision, generation, kind);
      } catch (error) {
        if (accounts.get(accountId) !== account || account.revision !== revision || generation !== stopGeneration) return { kind: 'cancelled' };
        if (error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') {
          account.status = error.code === 'LOGIN_EXPIRED' ? 'expired' : 'identity-mismatch';
          account.dashboard = null; account.error = publicError(error);
          await clearToken(accountId);
        } else if (error.code !== 'CANCELLED') profileError(account, error);
      } finally {
        if (accounts.get(accountId) === account) {
          account.busy = false; account.busyKind = null; account.controller = null;
          await saveMetadata();
        }
        nextAccountAt = Date.now() + ACCOUNT_SPACING;
        await publish();
      }
      return { kind: 'balance' };
    }
    account.error = null;
    try {
      await publish();
      await refreshProfile(account, controller, revision, generation, kind);
      if (kind === 'refresh') {
        const errors = {};
        for (const [section, path] of SECTIONS) {
          assertCurrent(account, revision, generation, kind);
          try {
            const data = await authedRequest(accountId, path, 'GET', controller, section === 'checkin' || section === 'lottery' ? account.resetTimezone : browserTimezone());
            assertCurrent(account, revision, generation, kind);
            if (section === 'checkin') rememberCheckin(account, data, token);
            else if (section === 'lottery') rememberLottery(account, data, token);
            else account.dashboard[section] = metrics(data, token);
            if (section === 'usage') account.usageCheckedAt = new Date().toISOString();
          } catch (error) {
            assertCurrent(account, revision, generation, kind);
            if (error.code === 'LOGIN_EXPIRED' || controller.signal.aborted) throw error;
            account.dashboard[section] = null;
            if (section === 'checkin') account.checkinDoneUntil = 0;
            if (section === 'lottery') account.spinEmptyUntil = 0;
            if (section === 'usage') account.usageCheckedAt = null;
            errors[section] = publicError(error);
          }
        }
        account.dashboard.errors = errors;
        account.lastResult = { kind: Object.keys(errors).length ? 'partial' : 'refreshed' };
        if (Object.keys(errors).length) account.error = publicError(new WorkerError('API_ERROR'));
      } else if (kind === 'checkin') {
        account.lastResult = await checkinTask(account, token, controller, revision, generation, kind, true);
      } else if (automated) {
        const outcome = {};
        if (kind === 'automation' && account.enabled) {
          try { outcome.checkin = await checkinTask(account, token, controller, revision, generation, kind); }
          catch (error) {
            if (error.code === 'CANCELLED' || error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') throw error;
            account.error = publicError(error);
            outcome.checkin = { kind: 'error' };
          }
        }
        if (account.spinEnabled && (account.spinPending || !(account.spinEmptyUntil > Date.now())) && !controller.signal.aborted) {
          try { outcome.spin = await spinTask(account, token, controller, revision, generation, kind, kind === 'resumeSpin'); }
          catch (error) {
            if (error.code === 'CANCELLED' || error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') throw error;
            account.error = publicError(error);
            outcome.spin = { kind: 'error' };
          }
        }
        if (account.blindBoxEnabled && !controller.signal.aborted) {
          try { outcome.blindBox = await blindBoxTask(account, token, controller, revision, generation, kind); }
          catch (error) {
            if (error.code === 'CANCELLED' || error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH') throw error;
            account.error = publicError(error);
            outcome.blindBox = { kind: 'error' };
          }
        }
        account.lastResult = (account.spinEnabled || account.blindBoxEnabled) ? { kind: 'automated', ...outcome } : (outcome.checkin || { kind: 'automated' });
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
        await clearToken(accountId);
      }
      return account.lastResult;
    } finally {
      if (accounts.get(accountId) === account) {
        account.busy = false;
        account.busyKind = null;
        account.controller = null;
      }
      nextAccountAt = Date.now() + ACCOUNT_SPACING;
      if (accounts.get(accountId) === account && account.revision === revision) {
        await saveMetadata();
        await recordJob(account, kind, source);
      }
      await ensureAlarm();
      await publish();
    }
  }

  function scheduleJob(accountId, kind, generation = stopGeneration, source = 'manual') {
    const expectedAccount = accounts.get(accountId);
    const revision = expectedAccount?.revision;
    const key = `${accountId}:${kind}:${generation}:${revision}`;
    if (jobs.has(key)) return jobs.get(key);
    const task = workTail.catch(() => {}).then(async () => {
      const wait = Math.max(0, nextAccountAt - Date.now());
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
      return executeJob(accountId, kind, generation, expectedAccount, revision, source);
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

  function refreshBalances() {
    balancesDirty = true;
    if (balanceTask) return balanceTask;
    const generation = stopGeneration;
    const task = Promise.resolve().then(async () => {
      while (balancesDirty && generation === stopGeneration) {
        balancesDirty = false;
        const selected = [...accounts.values()].filter((account) => account.status === 'ready')
          .map((account) => ({ account, revision: account.revision }));
        for (const { account, revision } of selected) {
          if (generation !== stopGeneration) return;
          if (accounts.get(account.accountId) !== account || account.revision !== revision || account.status !== 'ready') continue;
          await scheduleJob(account.accountId, 'balance', generation, 'source');
        }
      }
    });
    balanceTask = task;
    task.finally(() => {
      if (balanceTask !== task) return;
      balanceTask = null;
      if (balancesDirty) void refreshBalances().catch(() => {});
    }).catch(() => {});
    return task;
  }

  function automationDue(account) {
    return account.enabled && !(account.checkinDoneUntil > Date.now())
      || account.spinEnabled && (account.spinPending || !(account.spinEmptyUntil > Date.now()))
      || account.blindBoxEnabled && account.blindBoxDay !== sourceDay(Date.now(), account.resetTimezone);
  }

  function recheckEmptyTickets() {
    if (!ticketRecheckPending) return;
    ticketRecheckPending = false;
    for (const account of accounts.values()) account.spinEmptyUntil = 0;
  }

  function keyMetadata(data, accountId, page, credentials) {
    if (!data || !Array.isArray(data.items) || data.items.length > KEY_PAGE_SIZE || data.page !== page
      || data.page_size !== KEY_PAGE_SIZE || !Number.isSafeInteger(data.total) || data.total < data.items.length
      || !Number.isSafeInteger(data.pages) || data.pages < 1 || data.pages > 10000 || page > data.pages) fail('BAD_RESPONSE');
    const secrets = [...credentials, ...data.items.map((item) => item?.key)].filter((value) => typeof value === 'string' && value.length);
    const ids = new Set();
    const items = data.items.map((item) => {
      const id = idOf(item?.id);
      if (!id || ids.has(id) || idOf(item?.user_id) !== accountId) fail('BAD_RESPONSE');
      ids.add(id);
      let name = typeof item.name === 'string' ? item.name : '';
      for (const secret of secrets) name = name.split(secret).join('[ẩn]');
      name = name.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 80) || 'API key';
      return { id, name, status: ['active', 'inactive', 'quota_exhausted', 'expired'].includes(item.status) ? item.status : 'unknown' };
    });
    return { items, page, pages: data.pages, total: data.total };
  }

  function readAccountKeys(accountId, version, page, keyId = null) {
    const account = accountFor(accountId);
    const revision = account.revision;
    const generation = stopGeneration;
    const controller = new AbortController();
    const current = () => {
      assertCurrent(account, revision, generation);
      if (controller.signal.aborted || version !== keyViewVersion(account)) fail('CANCELLED');
    };
    current();
    if (account.status !== 'ready') fail('LOGIN_EXPIRED');
    let resolveResult; let rejectResult;
    const result = new Promise((resolve, reject) => { resolveResult = resolve; rejectResult = reject; });
    const jobId = `${accountId}:keys:${generation}:${revision}:${crypto.randomUUID()}`;
    // Resolve the request separately: shared scheduler promises must never retain a key.
    const completion = workTail.catch(() => {}).then(async () => {
      let payload; let failure;
      try {
        const wait = Math.max(0, nextAccountAt - Date.now());
        if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
        current();
        if (account.status !== 'ready') fail('LOGIN_EXPIRED');
        account.controller = controller; account.busy = true; account.busyKind = 'keys';
        await publish(); current();
        const initialToken = await readToken(accountId); current();
        const initialRefresh = keyId ? null : await readRefreshToken(accountId); current();
        const profile = await authedRequest(accountId, '/user/profile', 'GET', controller); current();
        if (identityOf(profile, initialToken).id !== accountId) fail('IDENTITY_MISMATCH');
        const profileToken = keyId ? null : await readToken(accountId); current();
        const profileRefresh = keyId ? null : await readRefreshToken(accountId); current();
        const path = keyId ? `/keys/${keyId}` : `/keys?page=${page}&page_size=${KEY_PAGE_SIZE}`;
        const data = await authedRequest(accountId, path, 'GET', controller); current();
        if (keyId) {
          if (idOf(data?.id) !== keyId || idOf(data?.user_id) !== accountId
            || typeof data.key !== 'string' || !/^[A-Za-z0-9_-]{16,4096}$/.test(data.key)) fail('BAD_RESPONSE');
          payload = { ok: true, accountId, keyViewVersion: version, keyId, key: data.key };
        } else {
          const token = await readToken(accountId); current();
          const refresh = await readRefreshToken(accountId); current();
          payload = { ok: true, accountId, keyViewVersion: version, ...keyMetadata(data, accountId, page, [initialToken, initialRefresh, profileToken, profileRefresh, token, refresh]) };
        }
      } catch (error) {
        failure = error;
        if (accounts.get(accountId) === account && account.revision === revision && generation === stopGeneration
          && (error.code === 'LOGIN_EXPIRED' || error.code === 'IDENTITY_MISMATCH')) {
          account.status = error.code === 'LOGIN_EXPIRED' ? 'expired' : 'identity-mismatch';
          account.dashboard = null; account.error = publicError(error);
          await store(async () => {
            current();
            const keys = [tokenKey(accountId), refreshKey(accountId)];
            await chrome.storage.local.remove(keys);
            await chrome.storage.session.remove(keys);
          });
          await saveMetadata();
        }
      } finally {
        if (accounts.get(accountId) === account && account.controller === controller) {
          account.busy = false; account.busyKind = null; account.controller = null;
        }
        nextAccountAt = Date.now() + ACCOUNT_SPACING;
        await publish();
      }
      if (failure) rejectResult(failure);
      else {
        try { current(); resolveResult(payload); }
        catch (error) { rejectResult(error); }
      }
      payload = null;
    });
    jobs.set(jobId, completion);
    workTail = completion.finally(() => {
      jobs.delete(jobId);
      if (!queue.running && queue.stopRequested && jobs.size === 0) {
        queue.stopRequested = false;
        void publish().catch(() => {});
      }
    }).catch((error) => { rejectResult(error); });
    return result;
  }

  function hasNonBalanceJobs() {
    return [...jobs.keys()].some((key) => key.split(':')[1] !== 'balance');
  }

  async function startQueue(wait = false, rerun = false, source = 'manual', mode = 'automation') {
    if (queue.running) {
      if (mode === 'refresh' || queue.mode === 'refresh' && !rerun) fail('BUSY');
      if (rerun && queue.mode !== 'refresh') queueAgain = true;
      if (wait) await queueTask;
      return;
    }
    const startBehindBalances = mode === 'automation' && !queue.stopRequested && !hasNonBalanceJobs();
    if (jobs.size > 0 && !startBehindBalances) {
      if (wait) { await workTail.catch(() => {}); return startQueue(true, rerun, source, mode); }
      if (rerun) {
        queueAgain = true;
        void workTail.then(() => {
          if (!queue.running && queueAgain && jobs.size === 0) { queueAgain = false; void startQueue(false, false, source).catch(() => {}); }
        }).catch(() => {});
        return;
      }
      fail('BUSY');
    }
    if (mode !== 'refresh') {
      if (source === 'manual' && !rerun) ticketRecheckPending = true;
      recheckEmptyTickets();
      if (![...accounts.values()].some(automationDue)) return;
    }
    const generation = stopGeneration;
    Object.assign(queue, { running: true, mode, stopRequested: false, currentAccountId: null,
      completed: 0, total: 0, succeeded: 0, failed: 0, uncertain: 0, skipped: 0 });
    await publish();
    await ensureAlarm();
    const task = (async () => {
      let repeat = true;
      let failed = false;
      try {
        while (repeat && generation === stopGeneration) {
          queueAgain = false;
          if (mode !== 'refresh') recheckEmptyTickets();
          const selected = [...accounts.values()].filter((account) => mode === 'refresh' || automationDue(account))
            .map((account) => ({ account, revision: account.revision }));
          queue.total += selected.length;
          for (const { account, revision } of selected) {
            const accountId = account.accountId;
            if (generation !== stopGeneration) break;
            if (accounts.get(accountId) !== account || account.revision !== revision
              || mode !== 'refresh' && !automationDue(account)) { queue.skipped++; continue; }
            queue.currentAccountId = accountId;
            await publish();
            if (generation !== stopGeneration) break;
            const result = await scheduleJob(accountId, mode === 'refresh' ? 'refresh' : 'automation', generation, source);
            queue.completed++;
            if (account.spinPending || account.checkinPendingUntil > Date.now()) queue.uncertain++;
            else if (['needs-login', 'skipped', 'disabled', 'cancelled'].includes(result?.kind)) queue.skipped++;
            else if (result?.kind === 'error' || result?.kind === 'partial' || account.error) queue.failed++;
            else queue.succeeded++;
          }
          repeat = mode !== 'refresh' && queueAgain && generation === stopGeneration;
        }
      } catch { failed = true; /* Stop the batch when durable state cannot be committed. */ }
      finally {
        const summary = { ...queue };
        const outcome = generation !== stopGeneration ? 'cancelled' : failed ? 'error'
          : summary.failed || summary.uncertain || summary.skipped ? 'partial' : 'completed';
        Object.assign(queue, { running: false, stopRequested: false, currentAccountId: null });
        queueAgain = false;
        try {
          if (summary.total) await recordActivity({ accountId: null, action: 'queue', outcome, source, count: summary.completed });
          await ensureAlarm(); await publish(summary.total ? summary : null);
        } catch { /* The next worker event will reconcile the schedule. */ }
      }
    })();
    queueTask = task;
    task.finally(() => { if (queueTask === task) queueTask = null; }).catch(() => {});
    if (wait) await task;
  }

  async function runAutomation(force = false, source = 'automation', recheckTickets = false) {
    const generation = stopGeneration;
    if (recheckTickets && (queue.running ? queue.mode === 'refresh' : hasNonBalanceJobs())) {
      await chrome.alarms.create(TICKET_ALARM_NAME, { when: Date.now() + EVENT_COOLDOWN });
      return;
    }
    if (!force) {
      const now = Date.now();
      if (now - lastSourceWake < EVENT_COOLDOWN) {
        if (queue.running && queue.mode !== 'refresh') {
          queueAgain = true;
          ticketRecheckPending ||= recheckTickets;
        } else if (recheckTickets && [...accounts.values()].some((account) => account.spinEnabled)) {
          await chrome.alarms.create(TICKET_ALARM_NAME, { when: lastSourceWake + EVENT_COOLDOWN });
        }
        return;
      }
      lastSourceWake = now;
    }
    if (recheckTickets) {
      lastSourceWake = Date.now();
      ticketRecheckPending = true;
      await chrome.alarms.clear(TICKET_ALARM_NAME);
    }
    if (generation !== stopGeneration) return;
    await startQueue(false, true, source);
  }

  async function stopQueue() {
    const active = queue.running || jobs.size > 0 || balanceTask !== null || [...accounts.values()].some((account) => account.busy);
    stopGeneration++;
    ticketRecheckPending = false;
    balancesDirty = false;
    if (active) {
      queue.stopRequested = true;
      queueAgain = false;
      for (const account of accounts.values()) account.controller?.abort();
    }
    await chrome.alarms.clear(TICKET_ALARM_NAME);
    await publish();
  }

  function trustedUI(sender) {
    return sender?.id === chrome.runtime.id
      && ['popup.html', 'dashboard.html'].some((page) => sender.url === chrome.runtime.getURL(page));
  }

  async function handle(message, sender) {
    await ready;
    await sourceStartup;
    if (!trustedUI(sender)) fail('UNTRUSTED_SENDER');
    if (initializationFailed) fail('STORAGE_UNAVAILABLE');
    if (!message || typeof message.type !== 'string') fail('INVALID_MESSAGE');
    await expirePending();
    const accountId = idOf(message.accountId);
    switch (message.type) {
      case 'state:get': await saveInsights(); await syncAlerts(); break;
      case 'account:keys:list':
        if (!accountId || typeof message.keyViewVersion !== 'string' || !Number.isSafeInteger(message.page)
          || message.page < 1 || message.page > 10000) fail('INVALID_MESSAGE');
        return readAccountKeys(accountId, message.keyViewVersion, message.page);
      case 'account:key:reveal':
        if (!accountId || typeof message.keyViewVersion !== 'string' || typeof message.keyId !== 'string' || !idOf(message.keyId)) fail('INVALID_MESSAGE');
        return readAccountKeys(accountId, message.keyViewVersion, null, message.keyId);
      case 'alerts:configure': await configureAlerts(message); break;
      case 'dashboard:open': await chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html'), active: true }); break;
      case 'accounts:refresh': await startQueue(false, false, 'manual', 'refresh'); break;
      case 'history:clear':
        await store(async () => { insights.history = []; await chrome.storage.local.set({ [INSIGHTS_KEY]: insights }); });
        await publish(); break;
      case 'account:add': await addAccount(); break;
      case 'account:register':
        if (typeof message.email !== 'string' || typeof message.password !== 'string') fail('INVALID_MESSAGE');
        await registerAccount(message.email, message.password, message.invite);
        break;
      case 'account:capture': await captureAccount(); break;
      case 'account:confirm':
        if (!accountId) fail('INVALID_MESSAGE');
        if (message.label !== undefined && typeof message.label !== 'string') fail('INVALID_MESSAGE');
        await confirmAccount(accountId, message.label);
        break;
      case 'account:remove':
        if (!accountId) fail('INVALID_MESSAGE');
        await changeAccount(accountId, false, true); break;
      case 'account:toggle':
        if (!accountId || typeof message.enabled !== 'boolean') fail('INVALID_MESSAGE');
        await changeAccount(accountId, message.enabled); break;
      case 'account:automation':
        if (!accountId) fail('INVALID_MESSAGE');
        await changeAutomation(accountId, message); break;
      case 'account:switch':
        if (!accountId) fail('INVALID_MESSAGE');
        await switchSourceAccount(accountId); break;
      case 'account:relogin':
        if (!accountId) fail('INVALID_MESSAGE');
        await reloginAccount(accountId); break;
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
      case 'spin:resume': {
        if (!accountId) fail('INVALID_MESSAGE');
        const account = accountFor(accountId);
        if (!account.spinEnabled) fail('DISABLED');
        const result = await scheduleJob(accountId, 'resumeSpin');
        if (result.kind === 'error') fail(account.error?.code || 'REQUEST_FAILED');
        break;
      }
      case 'automation:wake':
        if (message.accountId !== undefined && !accountId) fail('INVALID_MESSAGE');
        await runAutomation(true); break;
      case 'queue:start': await startQueue(); break;
      case 'queue:stop': await stopQueue(); break;
      default: fail('INVALID_MESSAGE');
    }
    return { ok: true, state: snapshot() };
  }

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === 'state:changed') return false;
    if (message?.type === 'register:progress') {
      void ready.then(async () => {
        await expirePending();
        if (!initializationFailed && pending?.mode === 'register' && connectionSender(sender) && message.nonce === pending.nonce
          && ['filled', 'submitted', 'success', 'no-session', 'captcha-timeout', 'no-submit', 'error'].includes(message.code)) {
          registerProgress = { code: message.code, at: Date.now(), hasSession: message.hasSession === true };
          await publish();
        }
      }).catch(() => {});
      return false;
    }
    if (message?.type === 'site:capture-check') {
      void ready.then(async () => {
        if (initializationFailed) return sendResponse(null);
        await expirePending();
        sendResponse(connectionSender(sender) && !pending.accountId && !captureBusy && !confirmationBusy
          ? { nonce: pending.nonce } : null);
      }).catch(() => sendResponse(null));
      return true;
    }
    if (message?.type === 'site:token-detected' && typeof message.token === 'string') {
      void ready.then(() => { if (!initializationFailed) return autoDetectToken(message, sender); }).catch(() => {});
      return false;
    }
    if (message?.type === 'login:autosubmit-check') {
      Promise.resolve().then(() => sendResponse({ extensionLogin: extensionLoginTabs.has(sender.tab?.id) }));
      return true;
    }
    handle(message, sender).then(sendResponse, (error) => {
      sendResponse({ ok: false, error: publicError(error), ...(trustedUI(sender) ? { state: snapshot() } : {}) });
    });
    return true;
  });
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name === CAPTURE_ALARM_NAME) {
      void ready.then(async () => { if (await expirePending()) await publish(); }).catch(() => {});
    }
    if (alarm.name === ALARM_NAME || alarm.name === TICKET_ALARM_NAME) void ready.then(() => {
      if (!initializationFailed) return alarm.name === TICKET_ALARM_NAME
        ? runAutomation(true, 'source', true) : runAutomation(true, 'reset');
    }).catch(() => {});
  });
  chrome.runtime.onInstalled.addListener(() => {
    void ready.then(() => {
      if (!initializationFailed) return runAutomation(true, 'startup');
    }).catch(() => {});
  });
  chrome.runtime.onStartup.addListener(() => {
    // Tab IDs can be reassigned in a new browser session, including duplicated tabs.
    browserStarting = true;
    sourceStartup = ready.then(async () => {
      await forgetSourceTab(sourceTabId);
      await clearPending();
    }).catch(() => { initializationFailed = true; });
    void sourceStartup.then(() => {
      if (!initializationFailed) return runAutomation(true, 'startup');
    }).catch(() => {});
  });
  chrome.webRequest.onCompleted.addListener((details) => {
    try {
      const url = new URL(details.url);
      if (details.initiator !== SITE_ORIGIN || !Number.isInteger(details.tabId) || details.tabId < 0
        || !Number.isInteger(details.statusCode) || details.statusCode < 200 || details.statusCode >= 300
        || url.origin !== SITE_ORIGIN) return;
      if (BALANCE_EVENTS.has(`${details.method} ${url.pathname}`)) {
        void ready.then(() => { if (!initializationFailed) return refreshBalances(); }).catch(() => {});
      }
      if (['/api/v1/lottery', '/api/v1/user/checkin'].includes(url.pathname) && (!details.method || details.method === 'GET')) {
        void ready.then(() => { if (!initializationFailed) return runAutomation(false, 'source', true); }).catch(() => {});
      }
    } catch { /* Ignore malformed or non-source request metadata. */ }
  }, { urls: [SITE_ORIGIN + '/api/v1/*'] });
  chrome.storage.onChanged.addListener((changes, areaName) => {
    const change = changes?.[METADATA_KEY];
    if (areaName !== 'local' || !change) return;
    const config = (value) => Array.isArray(value) ? value.map((item) => [
      item?.accountId, item?.enabled === true, item?.spinEnabled === true, item?.resetTimezone,
    ]) : [];
    if (JSON.stringify(config(change.oldValue)) === JSON.stringify(config(change.newValue))) return;
    void ready.then(() => { if (!initializationFailed) return runAutomation(false, 'source'); }).catch(() => {});
  });
  chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const onSource = loginTab(tab) && (!tab.pendingUrl || loginTab({ url: tab.pendingUrl }));
    if (extensionLoginTabs.has(tabId) && (!onSource || !/^\/login(\/|$)/.test(new URL(tab.url).pathname))) extensionLoginTabs.delete(tabId);
    if (sourceTabId === tabId && !onSource && !(sourceTabClaimId === tabId && initialSourceLoad(tab))) {
      void forgetSourceTab(tabId).catch(() => {});
      if (pending?.tabId === tabId) void clearPending(pending).then(publish).catch(() => {});
    }
    if (tabId < 0 || changeInfo.status !== 'complete' || !onSource || tabId === sourceTabId && (captureBusy || confirmationBusy)) return;
    void ready.then(() => { if (!initializationFailed) return runAutomation(false, 'source', true); }).catch(() => {});
  });
  chrome.tabs.onRemoved.addListener((tabId) => {
    extensionLoginTabs.delete(tabId);
    if (sourceTabId === tabId) void forgetSourceTab(tabId).catch(() => {});
    if (pending?.tabId === tabId) void clearPending(pending).then(publish).catch(() => {});
  });
})();
