import { readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { probeTailscale, rememberOrigin, SETUP_COMMAND } from './tailscale-connection.mjs';
import { startLocalHandoff } from './local-handoff.mjs';
import { VERSION } from './version.mjs';

const args = process.argv.slice(2);
const value = flag => args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined;
const assetDir = dirname(resolve(process.argv[1]));
const projectPath = value('--project');
const checkLocal = args.includes('--check-local');
const checkTunnel = args.includes('--check-tunnel');
let service;
let parentTimer;
let stopping = false;
const emit = (type, extra = {}) => console.log(JSON.stringify({ type, version: VERSION, ...extra }));

async function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  clearInterval(parentTimer);
  if (service) await service.stop();
  emit('stopped');
  process.exit(code);
}

async function checkMcp(url) {
  const client = new Client({ name: 'desktop-self-check', version: VERSION });
  try {
    // A self-check restarts the same port immediately; do not reuse a socket
    // retained by Node's global fetch pool from the previous server instance.
    await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers: { Connection: 'close' } } }), { timeout: 15000 });
    const { tools } = await client.listTools();
    if (tools.length !== 1 || tools[0].name !== 'prepare_codex_handoff') throw new Error('交接工具未正確載入');
    const resources = await client.listResources();
    await client.readResource({ uri: resources.resources[0].uri });
    for (let index = 1; index <= 2; index++) {
      const goal = `確認第 ${index} 個對話的獨立交接內容`;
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

// This device may resolve MagicDNS directly; this is not an external ingress test.
async function verifyFixedUrl() {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await fetch(new URL('/health', service.serverUrl), { signal: AbortSignal.timeout(5000) });
      if (response.ok && (await response.json()).instanceId === service.instanceId) return;
    } catch { }
    if (stopping) return;
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000));
  }
  throw new Error('本機服務已啟動，但固定網址尚未連通，請確認 Tailscale Funnel 狀態與網路後重試。');
}

try {
  emit('starting', { message: '正在確認 Tailscale 固定連線…' });
  const connection = checkLocal ? { origin: 'https://self-check.example.ts.net' } : await probeTailscale(value('--tailscale'));
  if (args.includes('--inspect')) {
    emit('configured', { serverUrl: connection.serverUrl, origin: connection.origin });
    process.exit(0);
  }
  if (projectPath && !statSync(projectPath).isDirectory()) throw new Error('所指定的專案資料夾不存在。');
  const widgetHtml = await readFile(join(assetDir, 'widget.html'), 'utf8');
  const options = { widgetHtml, origin: connection.origin, projectPath: projectPath ? resolve(projectPath) : undefined, ...(checkLocal ? { port: 0 } : {}) };
  service = await startLocalHandoff(options);
  const parentPid = args.includes('--parent') ? Number(value('--parent')) : null;
  if (parentPid) parentTimer = setInterval(() => { try { process.kill(parentPid, 0); } catch { void stop(); } }, 2000);
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
  const input = createInterface({ input: process.stdin });
  let saved = { changed: false, previousOrigin: null };
  const settingsFile = !checkLocal && !checkTunnel ? value('--settings') : undefined;
  input.on('line', line => {
    if (line.trim() === 'stop') void stop();
    if (line.trim() === 'confirm-origin' && saved.changed && settingsFile) {
      void rememberOrigin(settingsFile, connection.origin, { confirmChange: true }).then(result => {
        saved = result;
        emit('origin_confirmed', { message: '已確認插件使用目前固定網址。' });
      }).catch(() => emit('warning', { message: '無法儲存確認，請稍後再按「已更新插件」。' }));
    }
  });
  input.on('close', () => { if (!checkLocal && !checkTunnel) void stop(); });
  if (!checkLocal) await verifyFixedUrl();
  if (stopping) process.exit(0);
  if (settingsFile) saved = await rememberOrigin(settingsFile, connection.origin);
  emit('ready', {
    serverUrl: service.serverUrl, origin: connection.origin, originChanged: saved.changed,
    message: saved.changed ? '固定網址已變更，請更新插件設定。' : '固定網址已就緒，可回到 ChatGPT 使用插件。',
  });
  if (checkLocal || checkTunnel) {
    emit('checking', { phase: 'initial-mcp' });
    await checkMcp(checkLocal ? `${service.localOrigin}/mcp` : service.serverUrl);
    const port = Number(new URL(service.localOrigin).port);
    const firstUrl = service.serverUrl;
    await service.stop();
    service = await startLocalHandoff({ ...options, port });
    emit('checking', { phase: 'restarted-mcp' });
    if (service.serverUrl !== firstUrl) throw new Error('重啟後固定網址不一致');
    if (!checkLocal) await verifyFixedUrl();
    await checkMcp(checkLocal ? `${service.localOrigin}/mcp` : service.serverUrl);
    emit('checked', { message: '此裝置的交接與服務重啟驗證通過；ChatGPT 外部連線需另行確認。', nodeVersion: process.version, provider: 'tailscale', restarted: true, verifiedFrom: 'local-device', externalChatGPTVerified: false });
    await stop();
  }
} catch (error) {
  if (checkLocal || checkTunnel) console.error(error.stack, error.cause?.message ?? '');
  emit('error', { code: error.code ?? 'startup_failed', message: error.message, setupCommand: SETUP_COMMAND });
  await stop(1);
}
