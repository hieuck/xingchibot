import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'win32') throw new Error('ZIP packaging currently uses Windows PowerShell.');

const root = fileURLToPath(new URL('../', import.meta.url));
const files = ['manifest.json', 'popup.html', 'popup.css', 'popup.js', 'service-worker.js', 'site-bridge.js', 'README.md'];
const destination = 'dist/XingchiBot-0.1.0.zip';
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
  if (Compare-Object -ReferenceObject $expected -DifferenceObject $actual) { throw 'Archive contents did not match the six runtime files plus README.' }
} finally { $zip.Dispose() }
`;

execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', powershell], {
  cwd: root, stdio: 'inherit',
});

const archive = await readFile(new URL('../dist/XingchiBot-0.1.0.zip', import.meta.url));
console.log(`${destination} (${archive.length} bytes; sha256 ${createHash('sha256').update(archive).digest('hex')})`);
