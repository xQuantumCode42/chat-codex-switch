import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, Server } from 'node:http';
import { readFile } from 'node:fs/promises';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import * as runtime from '../src/local-handoff.mjs';

const origin = 'https://desktop.example-tail.ts.net';
const widgetHtml = await readFile(new URL('../dist/widget.html', import.meta.url), 'utf8');

test('service restart preserves public URL and separates conversations without a project', async () => {
  let service = await runtime.startLocalHandoff({ widgetHtml, origin, port: 0 });
  const firstPort = new URL(service.localOrigin).port;
  const firstInstance = service.instanceId;
  try {
    const health = await (await fetch(`${service.localOrigin}/health`)).json();
    assert.equal(health.instanceId, firstInstance);
    for (const goal of ['第一個對話的需求', '另一個對話的需求']) {
      const client = new Client({ name: 'independent-chat', version: '0.1.0' });
      try {
        await client.connect(new StreamableHTTPClientTransport(new URL(`${service.localOrigin}/mcp`)));
        const result = await client.callTool({ name: 'prepare_codex_handoff', arguments: { handoff: {
          title: '接手', goal, decisions: [], constraints: [], openQuestions: [], nextSteps: ['確認需求'],
        } } });
        assert.equal(result.isError, undefined);
        assert.equal(result.structuredContent.projectPath, null);
        assert.equal(new URL(result.structuredContent.url).searchParams.has('path'), false);
        assert.ok(result.structuredContent.prompt.includes(goal));
        assert.ok(!result.structuredContent.prompt.includes(goal === '第一個對話的需求' ? '另一個對話的需求' : '第一個對話的需求'));
      } finally { await client.close(); }
    }
    assert.equal(service.serverUrl, 'https://desktop.example-tail.ts.net/mcp');
    await service.stop();
    await service.stop();
    service = await runtime.startLocalHandoff({ widgetHtml, origin, port: Number(firstPort) });
    assert.equal(service.serverUrl, 'https://desktop.example-tail.ts.net/mcp');
    assert.equal(new URL(service.localOrigin).port, firstPort);
    assert.notEqual(service.instanceId, firstInstance);
  } finally { await service.stop(); }
});

test('occupied port fails without taking over or stopping the unrelated service', async () => {
  const other = createServer((_req, res) => res.end('unrelated service')).listen(0, '127.0.0.1');
  await new Promise(resolve => other.once('listening', resolve));
  const port = other.address().port;
  try {
    await assert.rejects(runtime.startLocalHandoff({ widgetHtml, origin, port }), error => error.code === 'port_in_use');
    assert.equal(await (await fetch(`http://127.0.0.1:${port}`)).text(), 'unrelated service');
  } finally { other.closeAllConnections(); await new Promise(resolve => other.close(resolve)); }
});

test('invalid public origin fails before starting a usable service', async () => {
  await assert.rejects(runtime.startLocalHandoff({ widgetHtml, origin: 'http://evil.example', port: 0 }), /HTTPS origin/);
});

test('empty or missing origin fails before binding a port', async () => {
  const originalListen = Server.prototype.listen;
  const listeners = [];
  Server.prototype.listen = function (...args) { listeners.push(this); return originalListen.apply(this, args); };
  try {
    for (const bad of ['', undefined]) {
      await assert.rejects(runtime.startLocalHandoff({ widgetHtml, origin: bad, port: 0 }), error => error.code === 'invalid_origin');
    }
    assert.equal(listeners.length, 0);
  } finally {
    Server.prototype.listen = originalListen;
    for (const listener of listeners) {
      listener.closeAllConnections();
      await new Promise(resolve => listener.close(resolve));
    }
  }
});
