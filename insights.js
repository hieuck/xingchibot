/* Pure, allowlisted projections for the durable activity journal and alerts. */
(() => {
  'use strict';
  const HISTORY_LIMIT = 1000;
  const HISTORY_AGE = 30 * 86400000;
  const ACTIONS = new Set(['connection', 'refresh', 'checkin', 'spin', 'automation', 'queue']);
  const OUTCOMES = new Set(['connected', 'refreshed', 'partial', 'claimed', 'already-claimed', 'disabled',
    'submitted-unverified', 'spun', 'no-tickets', 'daily-limit', 'uncertain', 'error', 'cancelled', 'needs-login', 'completed']);
  const SOURCES = new Set(['manual', 'automation', 'startup', 'reset', 'source']);
  const CODES = new Set(['NEEDS_LOGIN', 'LOGIN_EXPIRED', 'IDENTITY_MISMATCH', 'SPIN_UNCERTAIN', 'CHECKIN_UNCERTAIN',
    'LOW_BALANCE', 'STORAGE_UNAVAILABLE', 'REQUEST_FAILED', 'TIMEOUT', 'RATE_LIMITED', 'API_ERROR', 'BAD_RESPONSE',
    'CANCELLED', 'CHECKIN_UNKNOWN', 'SPIN_UNKNOWN', 'DISABLED', 'CHECKIN_ALREADY_CLAIMED']);

  function cleanHistory(value, accountIds, now = Date.now()) {
    const seen = new Set();
    return (Array.isArray(value) ? value : []).filter((entry) => {
      if (!entry || typeof entry.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(entry.id)
        || seen.has(entry.id) || !ACTIONS.has(entry.action) || !OUTCOMES.has(entry.outcome) || !SOURCES.has(entry.source)
        || !(entry.accountId === null && entry.action === 'queue' || accountIds.has(entry.accountId))) return false;
      const at = typeof entry.at === 'string' ? Date.parse(entry.at) : NaN;
      if (!Number.isFinite(at) || at > now || at <= now - HISTORY_AGE) return false;
      seen.add(entry.id);
      return true;
    }).map((entry) => ({
      id: entry.id, at: new Date(entry.at).toISOString(), accountId: entry.accountId, action: entry.action,
      outcome: entry.outcome, source: entry.source,
      count: Number.isSafeInteger(entry.count) && entry.count >= 0 && entry.count <= 1000000000 ? entry.count : null,
      errorCode: CODES.has(entry.errorCode) ? entry.errorCode : null,
    })).sort((left, right) => Date.parse(right.at) - Date.parse(left.at)).slice(0, HISTORY_LIMIT);
  }

  const DEFAULT_SETTINGS = Object.freeze({ desktop: false, lowBalance: null, quietStart: 22, quietEnd: 7 });
  const validSettings = (value) => Boolean(value && typeof value === 'object' && typeof value.desktop === 'boolean'
    && (value.lowBalance === null || typeof value.lowBalance === 'number' && Number.isFinite(value.lowBalance) && value.lowBalance >= 0)
    && Number.isInteger(value.quietStart) && value.quietStart >= 0 && value.quietStart <= 23
    && Number.isInteger(value.quietEnd) && value.quietEnd >= 0 && value.quietEnd <= 23);
  const settingsOf = (value) => {
    const settings = validSettings(value) ? value : DEFAULT_SETTINGS;
    return { desktop: settings.desktop, lowBalance: settings.lowBalance, quietStart: settings.quietStart, quietEnd: settings.quietEnd };
  };

  function alertsFor(accounts, settings, now = Date.now()) {
    const alerts = [];
    for (const account of accounts) {
      let code = null;
      if (account.status === 'identity-mismatch') code = 'IDENTITY_MISMATCH';
      else if (account.status === 'expired') code = 'LOGIN_EXPIRED';
      else if (account.status === 'needs-login') code = 'NEEDS_LOGIN';
      else if (!account.busy) {
        if (account.spinPending) code = 'SPIN_UNCERTAIN';
        else if (account.checkinPendingUntil > now) code = 'CHECKIN_UNCERTAIN';
        else if (CODES.has(account.error?.code) && !['CANCELLED', 'DISABLED', 'CHECKIN_ALREADY_CLAIMED'].includes(account.error.code)) code = account.error.code;
        else {
          const balance = account.dashboard?.profile?.balance;
          if (typeof settings.lowBalance === 'number' && Number.isFinite(settings.lowBalance)
            && typeof balance === 'number' && Number.isFinite(balance) && balance < settings.lowBalance) code = 'LOW_BALANCE';
        }
      }
      if (code) alerts.push({ accountId: account.accountId, code });
    }
    return alerts;
  }

  function isQuietTime(settings, date = new Date()) {
    const { quietStart: start, quietEnd: end } = settings;
    if (start === end) return false;
    const hour = date.getHours();
    return start < end ? hour >= start && hour < end : hour >= start || hour < end;
  }

  function cleanNotified(value, accountIds, now = Date.now()) {
    const result = {};
    if (!value || typeof value !== 'object' || Array.isArray(value)) return result;
    for (const [accountId, entry] of Object.entries(value)) {
      if (accountIds.has(accountId) && CODES.has(entry?.code) && Number.isFinite(entry.at) && entry.at >= 0 && entry.at <= now) {
        result[accountId] = { code: entry.code, at: entry.at };
      }
    }
    return result;
  }

  globalThis.XingchiInsights = { cleanHistory, HISTORY_LIMIT, HISTORY_AGE, DEFAULT_SETTINGS, validSettings, settingsOf,
    alertsFor, isQuietTime, cleanNotified };
})();
