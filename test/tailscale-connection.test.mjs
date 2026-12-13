import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as connection from '../src/tailscale-connection.mjs';

const host = 'desktop.example-tail.ts.net';
const status = { BackendState: 'Running', Self: { DNSName: `${host}.` } };
function config(proxy = 'http://127.0.0.1:3210', enabled = true) {
  return { TCP: { '443': { HTTPS: true } }, Web: { [`${host}:443`]: { Handlers: { '/': { Proxy: proxy } } } }, AllowFunnel: { [`${host}:443`]: enabled } };
}

test('probe derives a stable HTTPS endpoint from the existing route using read-only commands', async () => {
  const calls = [];
  const probe = await connection.probeTailscale('tailscale.exe', { runFile: async (_file, args) => {
    calls.push(args);
    return { stdout: JSON.stringify(args[0] === 'status' ? status : config()) };
  } });
  assert.equal(probe.origin, 'https://desktop.example-tail.ts.net');
  assert.equal(probe.serverUrl, 'https://desktop.example-tail.ts.net/mcp');
  assert.equal(probe.routeMatches, true);
  assert.deepEqual(calls, [['status', '--json'], ['serve', 'status', '--json'], ['funnel', 'status', '--json']]);
});

test('probe rejects missing CLI, permissions and malformed JSON with usable errors', async () => {
  for (const [failure, expectedCode] of [
    [{ code: 'ENOENT' }, 'missing_cli'],
    [{ message: 'Access is denied.' }, 'permission_denied'],
    [{ message: 'failed to connect to local tailscaled' }, 'not_running'],
  ]) {
    await assert.rejects(connection.probeTailscale('missing.exe', { runFile: async () => { throw failure; } }), error => error.code === expectedCode);
  }
  await assert.rejects(connection.probeTailscale('tailscale.exe', { runFile: async () => ({ stdout: 'not JSON' }) }), error => error.code === 'invalid_state');
});

test('connection refuses login failures, unsafe names and missing or different Funnel routes', () => {
  assert.throws(() => connection.inspectTailscale({ BackendState: 'NeedsLogin' }, config(), config()), error => error.code === 'not_logged_in');
  for (const dns of ['', 'https://example.ts.net', 'desktop.evil.test', 'desktop.ts.net:443', 'desktop.ts.net/evil', 'desktop..ts.net', 'desktop.ts.net@evil.test']) {
    assert.throws(() => connection.inspectTailscale({ ...status, Self: { DNSName: dns } }, config(), config()), error => error.code === 'invalid_domain');
  }
  assert.throws(() => connection.inspectTailscale(status, {}, {}), error => error.code === 'route_missing');
  assert.throws(() => connection.inspectTailscale(status, config('http://127.0.0.1:9000'), config('http://127.0.0.1:9000')), error => error.code === 'route_conflict');
  assert.throws(() => connection.inspectTailscale(status, config(undefined, false), config(undefined, false)), error => error.code === 'funnel_disabled');
  const shadowed = config();
  shadowed.Web[`${host}:443`].Handlers['/mcp'] = { Proxy: 'http://127.0.0.1:9000' };
  assert.throws(() => connection.inspectTailscale(status, shadowed, shadowed), error => error.code === 'route_conflict');
});

test('remembered origin detects a renamed device without saving summaries or projects', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'ccs-origin-'));
  try {
    const file = join(dir, 'connection.json');
    assert.equal((await connection.rememberOrigin(file, 'https://desktop.example-tail.ts.net')).changed, false);
    assert.equal((await connection.rememberOrigin(file, 'https://desktop.example-tail.ts.net')).changed, false);
    const renamed = await connection.rememberOrigin(file, 'https://renamed.example-tail.ts.net');
    assert.equal(renamed.changed, true);
    assert.equal(renamed.previousOrigin, 'https://desktop.example-tail.ts.net');
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { origin: 'https://desktop.example-tail.ts.net' });
    assert.equal((await connection.rememberOrigin(file, 'https://renamed.example-tail.ts.net')).changed, true);
    const confirmed = await connection.rememberOrigin(file, 'https://renamed.example-tail.ts.net', { confirmChange: true });
    assert.equal(confirmed.changed, false);
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { origin: 'https://renamed.example-tail.ts.net' });
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('private subpath or TCP service on 443 is a conflict, not an invitation to enable Funnel', () => {
  for (const existing of [
    { TCP: { '443': { HTTPS: true } }, Web: { [`${host}:443`]: { Handlers: { '/private': { Proxy: 'http://127.0.0.1:9000' } } } } },
    { TCP: { '443': { TCPForward: '127.0.0.1:9000' } } },
    { TCP: { '443': { HTTPS: true } }, Web: { 'other.example.ts.net:443': { Handlers: { '/': { Proxy: 'http://127.0.0.1:9000' } } } } },
  ]) assert.throws(() => connection.inspectTailscale(status, existing, existing), error => error.code === 'route_conflict');
  const mixed = config(undefined, false);
  mixed.Web[`${host}:443`].Handlers['/private'] = { Proxy: 'http://127.0.0.1:9000' };
  assert.throws(() => connection.inspectTailscale(status, mixed, mixed), error => error.code === 'route_conflict');
});
