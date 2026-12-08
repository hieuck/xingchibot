import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { RUNTIME_FILES } from './runtime-files.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
assert.equal(manifest.manifest_version, 3, 'Manifest must be MV3');
assert.match(manifest.version, /^\d+\.\d+\.\d+$/, 'Manifest version must use semantic versioning');
assert.equal(manifest.version, packageJson.version, 'Package and extension versions must match');
assert.deepEqual(manifest.permissions, ['storage', 'alarms', 'webRequest', 'scripting'], 'Keep requested permissions minimal');
assert.deepEqual(manifest.host_permissions, ['https://xingchiapi.com/*'], 'Only the site API is needed');
assert.equal(manifest.background.service_worker, 'service-worker.js');
assert.deepEqual(manifest.content_scripts, [
  { matches: ['https://xingchiapi.com/*'], js: ['site-bridge.js'], run_at: 'document_idle' },
  { matches: ['https://xingchiapi.com/register*'], js: ['register-helper.js'], run_at: 'document_idle' },
    { matches: ['https://xingchiapi.com/login*'], js: ['login-helper.js'], run_at: 'document_idle' },
  ]);
assert.equal(manifest.action.default_popup, 'popup.html');
assert.deepEqual(manifest.optional_permissions, ['notifications']);
assert.equal(manifest.icons['128'], 'icon-128.png');
for (const file of RUNTIME_FILES) {
  assert.ok((await readFile(new URL(`../${file}`, import.meta.url))).length > 0, `${file} must exist and not be empty`);
}

for (const file of RUNTIME_FILES.filter((file) => /\.js$/.test(file))) {
  const result = spawnSync(process.execPath, ['--check', file], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `${file} syntax check failed\n${result.stderr || result.stdout}`);
}

console.log('Manifest and JavaScript syntax checks passed.');
