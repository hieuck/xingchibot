import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../register-helper.js', import.meta.url), 'utf8');
const PASSWORD = 'synthetic-register-password-123';
const START = { type: 'register:start', nonce: 'synthetic-intent-a', email: 'synthetic-a@example.invalid', password: PASSWORD, invite: 'SYNTHETIC-INVITE' };
const flush = async () => { for (let index = 0; index < 16; index++) await Promise.resolve(); };

function helper({ form = true, captcha = '', disabled = false, session = '', button = true, onInput, failFill = false } = {}) {
  let now = 1000; let timerId = 0; const timers = new Map(); const listeners = []; const events = new Map();
  const reports = []; const fills = []; const reads = []; const acknowledgements = [];
  const state = { form, captcha, session, button }; let app;
  class Input {
    constructor(id) { this.id = id; this.storedValue = ''; }
    get value() { return this.storedValue; }
    set value(value) { if (failFill) throw new Error(PASSWORD); this.storedValue = String(value); fills.push({ id: this.id, value: String(value) }); }
    dispatchEvent(event) { if (event.type === 'input') onInput?.(this.id, app); }
  }
  class Textarea extends Input {}
  const fields = Object.fromEntries(['email', 'password', 'confirmPassword', 'affiliate_code'].map(id => [id, new Input(id)]));
  const submit = { textContent: 'Đăng ký', disabled, offsetParent: {}, clicks: 0, click() { this.clicks++; } };
  class Clock extends Date { static now() { return now; } }
  const chrome = { runtime: { id: 'synthetic-register-extension', getURL: path => `chrome-extension://synthetic-register-extension/${path}`,
    onMessage: { addListener(listener) { listeners.push(listener); } },
    sendMessage(message) { reports.push(structuredClone(message)); return Promise.resolve(); },
  }, storage: new Proxy({}, { get() { throw new Error('Register helper must not access extension storage'); } }) };
  const context = vm.createContext({ chrome, Date: Clock,
    location: { origin: 'https://xingchiapi.com', pathname: '/register' },
    document: {
      getElementById(id) { return state.form ? fields[id] || null : null; },
      querySelector() { return { value: state.captcha }; },
      querySelectorAll() { return state.button ? [submit] : []; },
    },
    HTMLInputElement: Input, HTMLTextAreaElement: Textarea, Event: class { constructor(type) { this.type = type; } },
    localStorage: { getItem(key) { reads.push(key); return state.session; }, setItem() { assert.fail('Register helper must not write storage'); } },
    window: { addEventListener(type, listener) { events.set(type, [...events.get(type) || [], listener]); } },
    console: new Proxy({}, { get() { return () => assert.fail('Register helper must not log credentials'); } }),
    setTimeout(fn, milliseconds) { const id = ++timerId; timers.set(id, { at: now + milliseconds, fn }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });
  vm.runInContext(source, context, { filename: 'register-helper.js' });
  const sender = { id: chrome.runtime.id, url: chrome.runtime.getURL('service-worker.js') };
  app = {
    fields, submit, reports, fills, reads, acknowledgements, state, sender,
    send(message = START, from = sender) { return listeners[0](message, from, result => acknowledgements.push(structuredClone(result))); },
    pagehide() { for (const listener of events.get('pagehide') || []) listener(); },
    async advance(milliseconds) {
      const end = now + milliseconds;
      for (let count = 0; count < 5000; count++) {
        const next = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        now = next[1].at; timers.delete(next[0]); next[1].fn(); await flush();
      }
      now = end; await flush();
    },
  };
  return app;
}
const second = { ...START, nonce: 'synthetic-intent-b', email: 'synthetic-b@example.invalid', password: 'synthetic-password-b-123' };
const codes = app => app.reports.map(({ nonce, code }) => [nonce, code]);

test('register helper acknowledges a valid start synchronously before the form is ready', async () => {
  const app = helper({ form: false });
  assert.equal(app.send(), false, 'The synchronous reply closes the message channel');
  assert.deepEqual(app.acknowledgements, [{ ok: true }]);
  assert.equal(app.fills.length, 0); await flush(); assert.equal(app.reports.length, 0);
});

test('register helper binds progress to its nonce and waits for CAPTCHA and enabled submit', async () => {
  const app = helper({ disabled: true }); app.send(); await flush();
  assert.deepEqual(codes(app), [['synthetic-intent-a', 'filled']]); assert.equal(app.submit.clicks, 0);
  assert.equal(app.fields.email.value, START.email); assert.equal(app.fields.password.value, PASSWORD); assert.equal(app.fields.confirmPassword.value, PASSWORD); assert.equal(app.fields.affiliate_code.value, START.invite);
  app.state.captcha = 'synthetic-captcha'; await app.advance(400); assert.equal(app.submit.clicks, 0);
  app.submit.disabled = false; await app.advance(200); assert.equal(app.submit.clicks, 1);
  app.state.session = 'synthetic-new-session'; await app.advance(500);
  assert.deepEqual(codes(app), [['synthetic-intent-a', 'filled'], ['synthetic-intent-a', 'submitted'], ['synthetic-intent-a', 'success']]);
  assert.equal(app.reports.at(-1).hasSession, true);
  const publicData = JSON.stringify([app.reports, app.acknowledgements]);
  for (const secret of [PASSWORD, START.email, START.invite, 'synthetic-new-session', 'synthetic-captcha']) assert.equal(publicData.includes(secret), false);
});

for (const from of [
  { id: 'different-extension' },
  { id: 'synthetic-register-extension', tab: { id: 3 }, url: 'chrome-extension://synthetic-register-extension/service-worker.js' },
  { id: 'synthetic-register-extension', url: 'chrome-extension://synthetic-register-extension/popup.html' },
  { id: 'synthetic-register-extension', url: 'https://xingchiapi.com/register' },
]) {
  test(`register helper rejects an untrusted start sender ${JSON.stringify(from)}`, async () => {
    const app = helper({ captcha: 'synthetic-captcha', session: 'synthetic-new-session' }); app.send(START, from); await flush();
    assert.equal(app.fills.length, 0); assert.equal(app.submit.clicks, 0); assert.equal(app.reports.length, 0); assert.equal(app.acknowledgements.length, 0);
  });
}
for (const nonce of [undefined, null, 3, '', 'x'.repeat(161)]) {
  test(`register helper rejects an invalid start nonce ${String(nonce).slice(0, 20)}`, async () => {
    const app = helper({ captcha: 'synthetic-captcha', session: 'synthetic-new-session' }); app.send({ ...START, nonce }); await flush();
    assert.equal(app.fills.length, 0); assert.equal(app.submit.clicks, 0); assert.equal(app.reports.length, 0); assert.equal(app.acknowledgements.length, 0);
  });
}

test('register helper accepts a worker sender without a URL and a nonce at the length boundary', async () => {
  const app = helper({ captcha: 'synthetic-captcha', session: 'synthetic-new-session' }); app.send({ ...START, nonce: 'x'.repeat(160) }, { id: app.sender.id }); await flush();
  assert.equal(app.submit.clicks, 1); assert.equal(app.reports.at(-1).nonce, 'x'.repeat(160)); assert.deepEqual(app.acknowledgements, [{ ok: true }]);
});

test('register helper acknowledges retries without refilling or submitting the same nonce twice', async () => {
  const app = helper({ captcha: 'synthetic-captcha', session: 'synthetic-new-session' }); app.send(); app.send(); await flush(); app.send(); await flush();
  assert.equal(app.submit.clicks, 1); assert.equal(app.fills.filter(fill => fill.id === 'email').length, 1); assert.equal(app.reports.filter(report => report.code === 'submitted').length, 1);
  assert.deepEqual(app.acknowledgements, [{ ok: true }, { ok: true }, { ok: true }]);
});

for (const phase of ['form', 'captcha', 'submit', 'session']) {
  test(`register helper supersedes an older nonce while waiting for ${phase}`, async () => {
    const app = helper({ form: phase !== 'form', captcha: ['submit', 'session'].includes(phase) ? 'synthetic-captcha' : '', disabled: phase === 'submit' });
    app.send(); await flush(); const oldReportCount = app.reports.length; const oldClicks = app.submit.clicks;
    app.send(second); await flush(); app.state.form = true; app.state.captcha = 'synthetic-captcha'; app.submit.disabled = false; app.state.session = 'synthetic-new-session'; await app.advance(1000);
    assert.equal(app.fields.email.value, second.email); assert.equal(app.submit.clicks - oldClicks, 1, 'Only the replacement job may submit after it starts');
    assert.equal(app.reports.slice(oldReportCount).some(report => report.nonce === START.nonce), false, 'No progress from the superseded job may escape');
    assert.equal(app.reports.at(-1).nonce, second.nonce); assert.equal(app.reports.at(-1).code, 'success');
    const beforeRetry = app.fills.length; app.send(START); await flush(); assert.equal(app.fills.length, beforeRetry, 'A late duplicate of the old nonce must not displace the latest job');
  });
}

for (const phase of ['form', 'captcha', 'submit', 'session']) {
  test(`register helper pagehide cancels a job waiting for ${phase}`, async () => {
    const app = helper({ form: phase !== 'form', captcha: ['submit', 'session'].includes(phase) ? 'synthetic-captcha' : '', disabled: phase === 'submit' });
    app.send(); await flush(); const before = { fills: app.fills.length, clicks: app.submit.clicks, reports: app.reports.length, reads: app.reads.length };
    app.pagehide(); app.state.form = true; app.state.captcha = 'synthetic-captcha'; app.submit.disabled = false; app.state.session = 'synthetic-new-session'; await app.advance(400000);
    assert.equal(app.fills.length, before.fills); assert.equal(app.submit.clicks, before.clicks); assert.equal(app.reports.length, before.reports); assert.equal(app.reads.length, before.reads);
    app.send(second); await flush(); assert.equal(app.submit.clicks, before.clicks, 'The document remains canceled until a fresh navigation');
  });
}

test('register helper checks the active job between field input events', async () => {
  let replaced = false;
  const app = helper({ captcha: 'synthetic-captcha', session: 'synthetic-new-session', onInput(id, h) { if (id === 'email' && !replaced) { replaced = true; h.send(second); } } });
  app.send(); await flush();
  assert.equal(app.fills.some(fill => fill.value === PASSWORD), false, 'A synchronous replacement during email input must stop old password filling');
  assert.equal(app.fields.password.value, second.password); assert.equal(app.submit.clicks, 1); assert.deepEqual(codes(app), [['synthetic-intent-b', 'filled'], ['synthetic-intent-b', 'submitted'], ['synthetic-intent-b', 'success']]);
});

for (const scenario of [
  { name: 'captcha-timeout', options: {}, advance: 300000 },
  { name: 'no-submit', options: { captcha: 'synthetic-captcha', button: false }, advance: 10000 },
  { name: 'no-session', options: { captcha: 'synthetic-captcha' }, advance: 90000 },
  { name: 'error', options: { failFill: true }, advance: 0 },
]) {
  test(`register helper reports ${scenario.name} only with the active nonce`, async () => {
    const app = helper(scenario.options); app.send(); await flush(); await app.advance(scenario.advance);
    assert.equal(app.reports.at(-1).code, scenario.name); assert.ok(app.reports.every(report => report.nonce === START.nonce));
    assert.equal(JSON.stringify(app.reports).includes(PASSWORD), false);
  });
}
