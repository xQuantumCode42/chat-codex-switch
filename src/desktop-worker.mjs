import { spawn, execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpApp } from './server.mjs';
import { VERSION } from './version.mjs';

const args = process.argv.slice(2);
const value = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
const assetDir = dirname(resolve(process.argv[1]));
const projectPath = value('--project');
const checkLocal = args.includes('--check-local');
const checkTunnel = args.includes('--check-tunnel');
let tunnel;
let listener;
let stopping = false;
let startupTimer;
let parentTimer;
let lastTunnelError = '';
const emit = (type, extra = {}) => console.log(JSON.stringify({ type, version: VERSION, ...extra }));

async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  clearTimeout(startupTimer);
  clearInterval(parentTimer);
  if (tunnel && tunnel.exitCode === null) {
    tunnel.kill();
    await Promise.race([once(tunnel, 'exit').catch(() => {}), new Promise(resolve => setTimeout(resolve, 3000))]);
  }
  if (listener) {
    listener.closeAllConnections();
    await new Promise(resolve => listener.close(resolve));
  }
  emit('stopped');
  process.exit(code);
}

async function checkMcp(url) {
  const client = new Client({ name: 'desktop-self-check', version: VERSION });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(url)));
    const { tools } = await client.listTools();
    if (tools.length !== 1 || tools[0].name !== 'prepare_codex_handoff') throw new Error('交接工具未正確載入');
    for (let index = 1; index <= 2; index++) {
      const goal = `確認獨立執行檔持續準備第 ${index} 個對話的交接`;
      const result = await client.callTool({ name: tools[0].name, arguments: { handoff: {
        title: `封裝驗證 ${index}`, goal, decisions: [], constraints: [], openQuestions: [], nextSteps: ['在 Codex 確認目標專案'],
      } } });
      if (result.isError) throw new Error('交接連結驗證失敗');
      const link = new URL(result.structuredContent.url);
      if (link.searchParams.get('mode') !== 'codex' || !link.searchParams.get('prompt')?.includes(goal)) throw new Error('交接內容驗證失敗');
      if (projectPath ? link.searchParams.get('path') !== resolve(projectPath) : link.searchParams.has('path')) throw new Error('選填專案驗證失敗');
    }
  } finally { await client.close(); }
}

try {
  if (projectPath && !statSync(projectPath).isDirectory()) throw new Error('所指定的專案資料夾不存在。');
  const widgetHtml = await readFile(join(assetDir, 'widget.html'), 'utf8');
  const cloudflaredPath = join(assetDir, 'cloudflared.exe');
  const options = { widgetHtml, projectPath: projectPath ? resolve(projectPath) : undefined };
  const app = createHttpApp(options);
  listener = app.listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const localOrigin = `http://127.0.0.1:${listener.address().port}`;
  emit('starting', { message: '正在建立連線…' });
  const parentPid = args.includes('--parent') ? Number(value('--parent')) : null;
  if (parentPid) parentTimer = setInterval(() => { try { process.kill(parentPid, 0); } catch { void stop(); } }, 2000);
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
  const input = createInterface({ input: process.stdin });
  input.on('line', line => { if (line.trim() === 'stop') void stop(); });
  input.on('close', () => { if (!checkLocal && !checkTunnel) void stop(); });
  if (checkLocal) {
    const cloudflaredVersion = execFileSync(cloudflaredPath, ['--version'], { windowsHide: true, encoding: 'utf8', timeout: 10000 }).trim();
    await checkMcp(`${localOrigin}/mcp`);
    emit('checked', { message: '獨立執行檔驗證通過', cloudflaredVersion, nodeVersion: process.version });
    await stop();
  } else {
    // Isolate Quick Tunnel from any existing user Cloudflare configuration.
    const configFile = join(assetDir, 'quick-tunnel.yml');
    await writeFile(configFile, '{}\n');
    tunnel = spawn(cloudflaredPath, ['tunnel', '--config', configFile, '--no-autoupdate', '--metrics', '127.0.0.1:0', '--url', localOrigin], {
      windowsHide: true, cwd: assetDir, stdio: ['ignore', 'pipe', 'pipe'],
    });
    tunnel.on('error', error => { emit('error', { message: `無法建立連線：${error.message}` }); void stop(1); });
    tunnel.on('exit', code => {
      if (!stopping) { emit('error', { message: `連線已中斷，請重新啟動。${lastTunnelError ? ` ${lastTunnelError}` : ''}`, code }); void stop(1); }
    });
    startupTimer = setTimeout(() => { emit('error', { message: `連線逾時，請檢查網路後重試。${lastTunnelError ? ` ${lastTunnelError}` : ''}` }); void stop(1); }, 90000);
    let origin;
    async function acceptOrigin(url) {
      if (origin || stopping) return;
      origin = url;
      app.locals.setPublicOrigin(origin);
      emit('connecting', { message: '正在確認 ChatGPT 可連接的網址…' });
      while (!stopping) {
        try {
          const response = await fetch(`${origin}/health`, { signal: AbortSignal.timeout(5000) });
          if (response.ok && (await response.json()).version === VERSION) break;
        } catch { /* DNS and tunnel registration may take a few seconds. */ }
        await new Promise(resolve => setTimeout(resolve, 1500));
      }
      if (stopping) return;
      clearTimeout(startupTimer);
      const serverUrl = `${origin}/mcp`;
      emit('ready', { serverUrl, projectPath: options.projectPath, message: '已連線，可回到 ChatGPT 使用插件。' });
      if (checkTunnel) {
        await checkMcp(serverUrl);
        emit('checked', { message: '獨立執行檔與公開 MCP 連線驗證通過' });
        await stop();
      }
    }
    for (const stream of [tunnel.stdout, tunnel.stderr]) {
      const lines = createInterface({ input: stream });
      lines.on('line', line => {
        if (checkTunnel) process.stderr.write(`${line}\n`);
        if (/status 429|Too Many Requests/i.test(line)) lastTunnelError = 'Cloudflare 暫時限制建立連線的頻率，請稍後再試。';
        else if (/provisioning failed/i.test(line)) lastTunnelError = 'Cloudflare 目前無法建立連線，請稍後再試。';
        if (/\bERR\b/.test(line)) lastTunnelError = line.replace(/^.*?\bERR\b\s*/, '').slice(0, 350);
        const match = line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/);
        if (match) void acceptOrigin(match[0]).catch(error => { emit('error', { message: error.message }); void stop(1); });
      });
    }
  }
} catch (error) {
  emit('error', { message: error.message });
  await stop(1);
}
