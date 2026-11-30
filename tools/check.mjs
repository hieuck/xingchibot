import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
assert.equal(manifest.manifest_version, 3, 'Manifest must be MV3');
assert.deepEqual(manifest.permissions, ['storage', 'alarms'], 'Keep requested permissions minimal');
assert.deepEqual(manifest.host_permissions, ['https://xingchiapi.com/*'], 'Only the site API is needed');
assert.equal(manifest.background.service_worker, 'service-worker.js');
assert.deepEqual(manifest.content_scripts, [{
  matches: ['https://xingchiapi.com/*'], js: ['site-bridge.js'], run_at: 'document_idle',
}]);
assert.equal(manifest.action.default_popup, 'popup.html');

for (const file of ['popup.js', 'service-worker.js', 'site-bridge.js']) {
  const result = spawnSync(process.execPath, ['--check', file], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `${file} syntax check failed\n${result.stderr || result.stdout}`);
}

console.log('Manifest and JavaScript syntax checks passed.');
