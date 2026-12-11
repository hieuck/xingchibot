import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'));
const pkg = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
const files = await import('../tools/runtime-files.mjs').then((module) => module.RUNTIME_FILES).catch((error) => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  return [];
});

test('release includes every dashboard, worker dependency and notification icon', async () => {
  for (const file of ['manifest.json', 'popup.html', 'popup.css', 'popup.js', 'service-worker.js', 'site-bridge.js',
    'insights.js', 'dashboard.html', 'dashboard.css', 'dashboard.js', 'dashboard-model.js', 'icon-128.png', 'README.md',
    'login-helper.js', 'register-helper.js', 'api-keys.js']) {
    assert.ok(files.includes(file), `The release must ship ${file}`);
    assert.ok((await readFile(new URL(file, root))).length > 0);
  }
  assert.equal(new Set(files).size, files.length);
  assert.equal(files.some((path) => /tests|research|\.env|node_modules/.test(path)), false);
});

test('notification permission is optional and the release remains a restricted MV3 extension', () => {
  assert.equal(manifest.version, pkg.version);
  assert.deepEqual(manifest.optional_permissions, ['notifications']);
  assert.deepEqual(manifest.permissions, ['storage', 'alarms', 'webRequest', 'scripting']);
  assert.deepEqual(manifest.host_permissions, ['https://xingchiapi.com/*']);
  assert.equal(manifest.icons['128'], 'icon-128.png');
});

test('notification icon is a real 128px PNG and extension pages only reference packaged self assets', async () => {
  const icon = await readFile(new URL('icon-128.png', root)).catch((error) => {
    if (error.code !== 'ENOENT') throw error;
    return Buffer.alloc(0);
  });
  assert.equal(icon.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
  assert.equal(icon.readUInt32BE(16), 128);
  assert.equal(icon.readUInt32BE(20), 128);
  for (const page of ['popup.html', 'dashboard.html']) {
    const html = await readFile(new URL(page, root), 'utf8');
    assert.doesNotMatch(html, /<script\b[^>]*>\s*[^<\s]|\bon(?:click|load|error)=/i);
    for (const [, asset] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      assert.ok(files.includes(asset), `${page} references an unpackaged resource: ${asset}`);
    }
  }
});
