import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { RUNTIME_FILES } from './runtime-files.mjs';

if (process.platform !== 'win32') throw new Error('ZIP packaging currently uses Windows PowerShell.');

const root = fileURLToPath(new URL('../', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('../manifest.json', import.meta.url), 'utf8'));
const packageJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(manifest.version) || manifest.version !== packageJson.version) {
  throw new Error('Manifest and package versions must match semantic versioning.');
}
const files = RUNTIME_FILES;
const destination = `dist/XingchiBot-${manifest.version}.zip`;
await mkdir(new URL('../dist/', import.meta.url), { recursive: true });

const powershell = `
$ErrorActionPreference = 'Stop'
$files = @(${files.map((file) => `'${file}'`).join(',')})
foreach ($file in $files) { if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing package file: $file" } }
$archive = '${destination}'
Compress-Archive -Path $files -DestinationPath $archive -CompressionLevel Optimal -Force
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::OpenRead($archive)
try {
  $actual = @($zip.Entries | ForEach-Object { $_.FullName } | Sort-Object)
  $expected = @($files | Sort-Object)
  if (Compare-Object -ReferenceObject $expected -DifferenceObject $actual) { throw 'Archive contents did not match the runtime file allowlist.' }
  foreach ($file in $files) {
    $entry = $zip.GetEntry($file)
    $sourceBytes = [System.IO.File]::ReadAllBytes((Resolve-Path -LiteralPath $file).Path)
    $entryStream = $entry.Open()
    $memory = [System.IO.MemoryStream]::new()
    try {
      $entryStream.CopyTo($memory)
      $archiveBytes = $memory.ToArray()
      if ($sourceBytes.Length -ne $archiveBytes.Length) { throw "Archive length mismatch for $file" }
      for ($i = 0; $i -lt $sourceBytes.Length; $i++) {
        if ($sourceBytes[$i] -ne $archiveBytes[$i]) { throw "Archive content mismatch for $file at byte $i" }
      }
    } finally { $entryStream.Dispose(); $memory.Dispose() }
  }
} finally { $zip.Dispose() }
`;

execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', powershell], {
  cwd: root, stdio: 'inherit',
});

const archive = await readFile(new URL(`../${destination}`, import.meta.url));
console.log(`${destination} (${archive.length} bytes; sha256 ${createHash('sha256').update(archive).digest('hex')})`);
