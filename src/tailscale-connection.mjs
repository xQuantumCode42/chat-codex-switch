import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { access, mkdir, readFile, rename, writeFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

const runFile = promisify(execFile);
export const LOCAL_PORT = 3210;
export const LOCAL_ORIGIN = 'http://127.0.0.1:3210';
export const SETUP_COMMAND = 'tailscale funnel --bg --https=443 http://127.0.0.1:3210';

export class TailscaleConnectionError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const fail = (code, message) => { throw new TailscaleConnectionError(code, message); };

function identity(status) {
  if (status?.BackendState === 'NeedsLogin') fail('not_logged_in', '請先登入 Tailscale，再啟動服務。');
  if (status?.BackendState !== 'Running') fail('not_running', 'Tailscale 尚未連線，請開啟 Tailscale 並確認已連線。');
  const dnsName = typeof status.Self?.DNSName === 'string' ? status.Self.DNSName.trim().replace(/\.$/, '').toLowerCase() : '';
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.){2,}ts\.net$/.test(dnsName)) {
    fail('invalid_domain', '無法取得有效的 Tailscale 網址，請確認已啟用 MagicDNS 與 HTTPS。');
  }
  return dnsName;
}

export function inspectTailscale(status, serve, funnel) {
  const dnsName = identity(status);
  const key = `${dnsName}:443`;
  for (const config of [serve, funnel]) {
    const handlers = config?.Web?.[key]?.Handlers;
    const otherHost = Object.keys(config?.Web ?? {}).some(host => host.endsWith(':443') && host !== key);
    const used = config?.TCP?.['443'] !== undefined || Object.keys(config?.Web ?? {}).some(host => host.endsWith(':443'));
    if ((!handlers?.['/'] && used) || otherHost ||
        (config?.AllowFunnel?.[key] !== true && Object.keys(handlers ?? {}).some(path => path !== '/'))) {
      fail('route_conflict', 'Tailscale 的 443 埠已有其他服務；請先確認用途，避免將私人服務一起公開。程式不會覆蓋設定。');
    }
    if (!handlers?.['/']) fail('route_missing', '尚未設定固定連線，請先完成「設定連線」。');
    if (config.TCP?.['443']?.HTTPS !== true || handlers['/'].Proxy !== LOCAL_ORIGIN ||
        Object.keys(handlers).some(path => /^\/(mcp|health)(\/|$)/.test(path))) {
      fail('route_conflict', 'Tailscale 的此網址已指向其他服務；程式不會覆蓋，請先確認路由。');
    }
    if (config.AllowFunnel?.[key] !== true) fail('funnel_disabled', '此網址目前只供私人網路使用，請先完成 Funnel 公開連線設定。');
  }
  return { backendState: 'Running', dnsName, origin: `https://${dnsName}`, serverUrl: `https://${dnsName}/mcp`, routeMatches: true };
}

async function findExecutable() {
  for (const root of new Set([process.env.ProgramFiles, process.env.ProgramW6432, 'C:/Program Files'].filter(Boolean))) {
    const candidate = join(root, 'Tailscale', 'tailscale.exe');
    try { await access(candidate); return candidate; } catch { }
  }
  return 'tailscale.exe';
}

export async function probeTailscale(executablePath, { runFile: execute = runFile } = {}) {
  const executable = executablePath ?? await findExecutable();
  async function query(args) {
    let stdout;
    try {
      ({ stdout } = await execute(executable, args, { windowsHide: true, timeout: 8000, maxBuffer: 1024 * 1024, encoding: 'utf8' }));
    } catch (error) {
      const reason = `${error.stderr ?? ''} ${error.message ?? ''}`;
      if (error.code === 'ENOENT') fail('missing_cli', '找不到 Tailscale，請先安裝並登入 Tailscale。');
      if (error.code === 'EACCES' || /access is denied|permission denied|拒絕存取/i.test(reason)) fail('permission_denied', '無法讀取 Tailscale 狀態，請確認目前 Windows 帳號有使用權限。');
      fail('not_running', '無法連接 Tailscale，請確認 Tailscale 已啟動並登入。');
    }
    try {
      const data = JSON.parse(stdout);
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
      return data;
    } catch { fail('invalid_state', '無法讀取 Tailscale 狀態，請確認 Tailscale 版本並重試。'); }
  }
  const status = await query(['status', '--json']);
  identity(status);
  const serve = await query(['serve', 'status', '--json']);
  const funnel = await query(['funnel', 'status', '--json']);
  return inspectTailscale(status, serve, funnel);
}

export async function rememberOrigin(file, origin, { confirmChange = false } = {}) {
  let previousOrigin = null;
  try { const data = JSON.parse(await readFile(file, 'utf8')); previousOrigin = typeof data?.origin === 'string' ? data.origin : null; }
  catch (error) { if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error; }
  const changed = previousOrigin !== null && previousOrigin !== origin;
  if ((changed && !confirmChange) || previousOrigin === origin) return { changed, previousOrigin };
  await mkdir(dirname(file), { recursive: true });
  const temporary = `${file}.${randomUUID()}.pending`;
  try {
    await writeFile(temporary, JSON.stringify({ origin }) + '\n', { encoding: 'utf8', mode: 0o600 });
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }); }
  return { changed: false, previousOrigin };
}
