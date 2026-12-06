import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import test from 'node:test';

const source = await readFile(new URL('../insights.js', import.meta.url), 'utf8').catch((error) => {
  if (error.code !== 'ENOENT') throw error;
  return '';
});
const context = vm.createContext({});
vm.runInContext(source, context);
const api = context.XingchiInsights || {};
const plain = (value) => JSON.parse(JSON.stringify(value));
const now = Date.parse('2026-12-05T09:00:00Z');
const event = (index = 1, changes = {}) => ({
  id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
  at: new Date(now - index).toISOString(), accountId: '42', action: 'refresh', outcome: 'refreshed',
  source: 'manual', count: null, errorCode: null, ...changes,
});

test('journal restores only recent allowlisted events with owned account IDs and no secret fields', () => {
  assert.equal(typeof api.cleanHistory, 'function', 'The bounded journal must be implemented');
  const entries = [event(1, { token: 'synthetic-private-token', label: 'private label', raw: { password: 'hidden' } }),
    event(2, { accountId: '99' }), event(3, { outcome: 'synthetic-private-token' }),
    event(4, { at: new Date(now - 31 * 86400000).toISOString() }), event(5, { at: new Date(now + 1).toISOString() }),
    event(6, { errorCode: 'Authorization: synthetic-private-token' })];
  const restored = plain(api.cleanHistory(entries, new Set(['42']), now));
  assert.equal(restored.length, 2);
  assert.deepEqual(restored[0], event(1));
  assert.equal(restored[1].errorCode, null);
  assert.doesNotMatch(JSON.stringify(restored), /synthetic-private-token|private label|password|raw/);
});

test('journal bounds, deduplicates and sorts retained records after offline recovery', () => {
  const entries = Array.from({ length: 1200 }, (_, index) => event(index + 1)).reverse();
  entries.push(event(1));
  const restored = plain(api.cleanHistory(entries, new Set(['42']), now));
  assert.equal(restored.length, 1000);
  assert.equal(restored[0].id, event(1).id);
  assert.equal(restored.at(-1).id, event(1000).id);
  assert.deepEqual(plain(api.cleanHistory(restored, new Set(['42']), now + 31 * 86400000)), []);
});

test('alert settings are opt-in and strictly validated rather than coercing browser messages', () => {
  assert.equal(typeof api.validSettings, 'function');
  assert.deepEqual(plain(api.DEFAULT_SETTINGS), { desktop: false, lowBalance: null, quietStart: 22, quietEnd: 7 });
  assert.equal(api.validSettings({ desktop: true, lowBalance: 0, quietStart: 0, quietEnd: 0 }), true);
  for (const changes of [{ desktop: 'true' }, { lowBalance: -1 }, { lowBalance: '4' }, { lowBalance: Infinity }, { quietStart: 24 }, { quietEnd: 1.5 }]) {
    assert.equal(api.validSettings({ ...plain(api.DEFAULT_SETTINGS), ...changes }), false);
  }
});

test('attention selects one highest-priority issue per account without inventing missing balance', () => {
  assert.equal(typeof api.alertsFor, 'function');
  const rows = [
    { accountId: '1', status: 'expired', spinPending: true, dashboard: { profile: { balance: 0 } } },
    { accountId: '2', status: 'ready', spinPending: true, error: { code: 'TIMEOUT' } },
    { accountId: '3', status: 'ready', checkinPendingUntil: now + 1000, error: { code: 'CANCELLED' } },
    { accountId: '4', status: 'ready', dashboard: { profile: { balance: 2 } } },
    { accountId: '5', status: 'ready', dashboard: null },
    { accountId: '6', status: 'ready', error: { code: 'CANCELLED' } },
    { accountId: '7', status: 'ready', busy: true, checkinPendingUntil: now + 1000 },
  ];
  assert.deepEqual(plain(api.alertsFor(rows, { lowBalance: 5 }, now)), [
    { accountId: '1', code: 'LOGIN_EXPIRED' }, { accountId: '2', code: 'SPIN_UNCERTAIN' },
    { accountId: '3', code: 'CHECKIN_UNCERTAIN' }, { accountId: '4', code: 'LOW_BALANCE' },
  ]);
});

test('quiet hours handle overnight ranges, day ranges, disabled ranges and exact boundaries', () => {
  assert.equal(typeof api.isQuietTime, 'function');
  const at = (hour) => new Date(2026, 11, 5, hour, 0, 0);
  assert.equal(api.isQuietTime({ quietStart: 22, quietEnd: 7 }, at(22)), true);
  assert.equal(api.isQuietTime({ quietStart: 22, quietEnd: 7 }, at(6)), true);
  assert.equal(api.isQuietTime({ quietStart: 22, quietEnd: 7 }, at(7)), false);
  assert.equal(api.isQuietTime({ quietStart: 9, quietEnd: 17 }, at(10)), true);
  assert.equal(api.isQuietTime({ quietStart: 9, quietEnd: 17 }, at(17)), false);
  assert.equal(api.isQuietTime({ quietStart: 0, quietEnd: 0 }, at(0)), false);
});

test('restored notification marks exclude deleted accounts and arbitrary codes or fields', () => {
  assert.equal(typeof api.cleanNotified, 'function');
  const result = api.cleanNotified({
    '42': { code: 'LOW_BALANCE', at: now - 10, token: 'synthetic-private-token' },
    '43': { code: 'LOW_BALANCE', at: now }, '44': { code: 'synthetic-private-token', at: now },
  }, new Set(['42', '44']), now);
  assert.deepEqual(plain(result), { '42': { code: 'LOW_BALANCE', at: now - 10 } });
});
