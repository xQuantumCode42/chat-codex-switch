import { build } from 'esbuild';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, readFile, writeFile, copyFile, access, rename, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VERSION } from '../src/version.mjs';

if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('此封裝腳本需在 Windows x64 執行。');
const root = fileURLToPath(new URL('../', import.meta.url));
const payload = join(root, 'dist', 'desktop');
const release = join(root, 'release', VERSION);
await mkdir(payload, { recursive: true });
await mkdir(release, { recursive: true });
await import('./build.mjs');
const result = await build({
  absWorkingDir: root, entryPoints: ['src/desktop-worker.mjs'], outfile: join(payload, 'worker.mjs'),
  bundle: true, platform: 'node', format: 'esm', target: 'node26', metafile: true,
  define: { 'import.meta.url': '"file:///chat-codex-switch/bundle.mjs"' },
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(process.argv[1]);' },
  legalComments: 'inline', sourcemap: false,
});
await copyFile(join(root, 'dist', 'widget.html'), join(payload, 'widget.html'));
const nodeVersion = process.versions.node;
if (Number(nodeVersion.split('.')[0]) < 26) throw new Error('封裝需要 Node.js 26 或更新版本。');

const notices = [`Chat Codex Switch ${VERSION}`, 'Node.js and Tailscale are installed separately and are not bundled.', ''];
const packages = new Map();
for (const source of Object.keys(result.metafile.inputs)) {
  if (!source.includes('node_modules')) continue;
  let dir = dirname(resolve(root, source));
  while (dir.startsWith(join(root, 'node_modules'))) {
    try {
      const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
      if (pkg.name && pkg.version) { packages.set(dir, pkg); break; }
    } catch { }
    dir = dirname(dir);
  }
}
for (const [dir, pkg] of packages) {
  let license;
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'COPYING']) {
    try { license = await readFile(join(dir, name), 'utf8'); break; } catch { }
  }
  if (!license) throw new Error(`缺少套件 license: ${pkg.name}`);
  notices.push(`===== ${pkg.name} ${pkg.version} =====\n${license}`);
}
await writeFile(join(payload, 'THIRD_PARTY_NOTICES.txt'), notices.join('\n\n'));
const files = ['worker.mjs', 'widget.html', 'THIRD_PARTY_NOTICES.txt'];
const manifest = {};
for (const name of files) manifest[name] = createHash('sha256').update(await readFile(join(payload, name))).digest('hex');
await writeFile(join(payload, 'manifest.json'), JSON.stringify(manifest, null, 2));
const csc = join(process.env.WINDIR ?? 'C:/Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
await access(csc);
const output = join(release, 'Chat Codex Switch.exe');
const launcherSource = await readFile(join(root, 'desktop', 'Launcher.cs'), 'utf8');
if (!launcherSource.includes(`const string Version = "${VERSION}"`) || !launcherSource.includes(`AssemblyFileVersion("${VERSION}.0")`)) throw new Error('啟動程式的版本與套件版本不一致。');
const resources = [...files, 'manifest.json'].map(name => `/resource:${join(payload, name)},payload.${name}`);
execFileSync(csc, ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', `/out:${output}`,
  '/reference:System.Windows.Forms.dll', '/reference:System.Drawing.dll', '/reference:System.Web.Extensions.dll',
  ...resources, join(root, 'desktop', 'Launcher.cs'), join(root, 'desktop', 'NodeRuntime.cs')], { cwd: root, windowsHide: true, stdio: 'inherit' });
await copyFile(join(root, 'README.md'), join(release, 'README.md'));
await copyFile(join(payload, 'THIRD_PARTY_NOTICES.txt'), join(release, 'THIRD_PARTY_NOTICES.txt'));
await copyFile(join(root, 'docs', `release-${VERSION}.md`), join(release, 'RELEASE_NOTES.md'));
const releaseFiles = [basename(output), 'README.md', 'RELEASE_NOTES.md', 'THIRD_PARTY_NOTICES.txt'];
const archiveName = `Chat-Codex-Switch-${VERSION}-windows-x64.zip`;
const temporaryArchive = join(payload, `${randomUUID()}.zip`);
try {
  execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    "$ErrorActionPreference = 'Stop'; Add-Type -AssemblyName System.IO.Compression; Add-Type -AssemblyName System.IO.Compression.FileSystem; $archiveFiles = ConvertFrom-Json $env:CCS_ARCHIVE_FILES; $stream = [IO.File]::Open($env:CCS_ARCHIVE_PATH, [IO.FileMode]::Create); try { $zip = [IO.Compression.ZipArchive]::new($stream, [IO.Compression.ZipArchiveMode]::Create); try { foreach ($file in $archiveFiles) { [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $file, [IO.Path]::GetFileName($file), [IO.Compression.CompressionLevel]::Optimal) | Out-Null } } finally { $zip.Dispose() } } finally { $stream.Dispose() }"], {
    cwd: root, windowsHide: true, stdio: 'inherit',
    env: { ...process.env, CCS_ARCHIVE_FILES: JSON.stringify(releaseFiles.map(name => join(release, name))), CCS_ARCHIVE_PATH: temporaryArchive },
  });
  if ((await stat(temporaryArchive)).size >= 25_000_000 || (await stat(output)).size >= 25_000_000) throw new Error('EXE 或壓縮檔超過 25 MB，請調整封裝後重試。');
  await rename(temporaryArchive, join(release, archiveName));
} finally { await rm(temporaryArchive, { force: true }); }
releaseFiles.push(archiveName);
const checksums = await Promise.all(releaseFiles.map(async name =>
  `${createHash('sha256').update(await readFile(join(release, name))).digest('hex')}  ${name}`));
await writeFile(join(release, 'SHA256SUMS.txt'), checksums.join('\n') + '\n');
console.log(`Packaged ${VERSION}: ${output}`);
