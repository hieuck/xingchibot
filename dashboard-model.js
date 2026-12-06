(function attachDashboardModel(root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.XingchiDashboardModel = api;
})(typeof globalThis === 'object' ? globalThis : this, function createDashboardModel() {
  'use strict';

  const finite = (value) => typeof value === 'number' && Number.isFinite(value);
  const accountName = (account) => {
    const label = typeof account?.label === 'string' ? account.label.trim() : '';
    const username = typeof account?.identity?.username === 'string' ? account.identity.username.trim() : '';
    return label || username || `Tài khoản ${account?.accountId ?? ''}`;
  };
  const validDate = (value) => {
    if (typeof value !== 'string' && typeof value !== 'number') return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date : null;
  };
  const localDay = (date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
  const currencyCode = (usage) => {
    const candidate = usage?.actual_cost_currency ?? usage?.currency ?? usage?.currency_code;
    if (typeof candidate !== 'string') return null;
    const code = candidate.trim().toUpperCase();
    return /^[A-Z]{3}$/.test(code) ? code : null;
  };
  const alertIds = (alerts) => new Set((Array.isArray(alerts) ? alerts : [])
    .filter((alert) => alert && typeof alert.accountId === 'string')
    .map((alert) => alert.accountId));
  const needsAttention = (account, ids) => ids.has(account?.accountId)
    || account?.status !== 'ready'
    || account?.spinPending === true
    || account?.lastResult?.kind === 'uncertain'
    || account?.lastResult?.kind === 'submitted-unverified';

  function filterAccounts(accounts, filters = {}, alerts = []) {
    const query = typeof filters.query === 'string' ? filters.query.trim().toLocaleLowerCase('vi') : '';
    const filter = filters.filter || 'all';
    const ids = alertIds(alerts);
    return (Array.isArray(accounts) ? accounts : []).filter((account) => {
      if (!account || typeof account.accountId !== 'string') return false;
      if (query) {
        const identity = account.identity || {};
        const haystack = [account.label, identity.username, identity.email, account.accountId]
          .filter((value) => typeof value === 'string')
          .join(' ')
          .toLocaleLowerCase('vi');
        if (!haystack.includes(query)) return false;
      }
      switch (filter) {
        case 'attention': return needsAttention(account, ids);
        case 'expired': return account.status === 'expired';
        case 'not-checked-in': return account.dashboard?.checkin?.claimed_today === false;
        case 'tickets': return finite(account.dashboard?.lottery?.available_tickets)
          && account.dashboard.lottery.available_tickets > 0;
        default: return true;
      }
    });
  }

  function sortAccounts(accounts, sort = 'name', now = new Date()) {
    const rows = Array.isArray(accounts) ? [...accounts] : [];
    const numericValue = (account) => {
      switch (sort) {
        case 'balance-asc':
        case 'balance-desc': return finite(account?.dashboard?.profile?.balance) ? account.dashboard.profile.balance : null;
        case 'cost-asc':
        case 'cost-desc': {
          const cost = actualCostToday(account, now);
          return finite(cost) ? cost : null;
        }
        case 'updated-asc':
        case 'updated-desc': {
          const date = validDate(account?.lastCheckedAt);
          return date ? date.getTime() : null;
        }
        default: return null;
      }
    };
    const descending = sort.endsWith('-desc');
    return rows.sort((left, right) => {
      if (sort === 'name') return accountName(left).localeCompare(accountName(right), 'vi', { sensitivity: 'base' });
      const a = numericValue(left);
      const b = numericValue(right);
      if (a === null && b === null) return accountName(left).localeCompare(accountName(right), 'vi', { sensitivity: 'base' });
      if (a === null) return 1;
      if (b === null) return -1;
      if (a === b) return accountName(left).localeCompare(accountName(right), 'vi', { sensitivity: 'base' });
      return descending ? b - a : a - b;
    });
  }

  function summarize(accounts, alerts = [], now = new Date()) {
    const rows = Array.isArray(accounts) ? accounts.filter((account) => account && typeof account.accountId === 'string') : [];
    const ids = alertIds(alerts);
    const attentionCount = new Set(rows.filter((account) => needsAttention(account, ids)).map((account) => account.accountId)).size;
    let balanceTotal = 0;
    let balanceCount = 0;
    const costs = new Map();
    for (const account of rows) {
      const balance = account.dashboard?.profile?.balance;
      if (finite(balance)) {
        balanceTotal += balance;
        balanceCount += 1;
      }
      const usage = account.dashboard?.usage;
      const cost = usage?.actual_cost;
      const fetched = validDate(account.usageCheckedAt);
      if (!finite(cost) || !fetched || localDay(fetched) !== localDay(now)) continue;
      const currency = currencyCode(usage);
      const key = currency || 'source';
      const group = costs.get(key) || { kind: currency ? 'currency' : 'source', currency, total: 0, count: 0 };
      group.total += cost;
      group.count += 1;
      costs.set(key, group);
    }
    const groups = [...costs.values()].sort((left, right) => (left.currency || 'source').localeCompare(right.currency || 'source'));
    const todayCostCount = groups.reduce((total, group) => total + group.count, 0);
    return {
      accountCount: rows.length,
      attentionCount,
      balance: { total: balanceCount ? balanceTotal : null, count: balanceCount, missing: rows.length - balanceCount },
      todayActualCost: {
        total: groups.length === 1 ? groups[0].total : null,
        count: todayCostCount,
        missing: rows.length - todayCostCount,
        groups,
      },
    };
  }

  function isQuietTime(settings, date = new Date()) {
    const start = settings?.quietStart;
    const end = settings?.quietEnd;
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start > 23 || end < 0 || end > 23 || start === end) return false;
    const hour = date.getHours();
    return start < end ? hour >= start && hour < end : hour >= start || hour < end;
  }

  function actualCostToday(account, now = new Date()) {
    const value = account?.dashboard?.usage?.actual_cost;
    const fetched = validDate(account?.usageCheckedAt);
    if (!finite(value) || !fetched || localDay(fetched) !== localDay(now)) return null;
    return value;
  }

  function filterHistory(history, accountId = 'all', outcome = 'all') {
    return (Array.isArray(history) ? [...history] : [])
      .filter((entry) => entry && (accountId === 'all' || (accountId === 'queue' ? entry.accountId == null : entry.accountId === accountId))
        && (outcome === 'all' || entry.outcome === outcome))
      .sort((left, right) => (validDate(right.at)?.getTime() || 0) - (validDate(left.at)?.getTime() || 0));
  }

  return { filterAccounts, sortAccounts, summarize, isQuietTime, actualCostToday, filterHistory };
});
