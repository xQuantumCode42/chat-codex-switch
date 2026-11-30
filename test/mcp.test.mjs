import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { get } from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createHttpApp, RESOURCE_URI } from '../src/server.mjs';
import { makeHandoff } from '../src/handoff.mjs';

test('MCP HTTP client prepares discussion handoff, validates input and returns updated card', async () => {
  const widgetHtml = await readFile(new URL('../dist/widget.html', import.meta.url), 'utf8');
  const input = { title: '接續目前討論', goal: '在本機專案實作已定案功能', decisions: ['保留既有資料'], constraints: ['使用 Windows App'], openQuestions: [], nextSteps: ['先檢查目前專案'] };
  const handoff = makeHandoff(input);
  const app = createHttpApp({ widgetHtml });
  const listener = app.listen(0, '127.0.0.1');
  await new Promise(resolve => listener.once('listening', resolve));
  const endpoint = `http://127.0.0.1:${listener.address().port}`;
  const client = new Client({ name: 'handoff-smoke-test', version: '0.0.0' });
  try {
    await client.connect(new StreamableHTTPClientTransport(new URL(`${endpoint}/mcp`)));
    const { tools } = await client.listTools();
    assert.equal(tools.length, 1);
    assert.equal(tools[0].name, 'prepare_codex_handoff');
    assert.ok(tools[0].inputSchema.required.includes('handoff'));
    assert.equal(tools[0]._meta.ui.resourceUri, RESOURCE_URI);
    const missingContent = await client.callTool({ name: tools[0].name, arguments: {} });
    assert.equal(missingContent.isError, true);
    const result = await client.callTool({ name: tools[0].name, arguments: { handoff: input } });
    assert.ok(!result.isError);
    const url = new URL(result.structuredContent.url);
    assert.equal(url.protocol, 'codex:');
    assert.equal(url.hostname, 'new');
    assert.equal(url.searchParams.get('mode'), 'codex');
    assert.equal(url.searchParams.get('path'), handoff.projectPath);
    assert.equal(url.searchParams.get('prompt'), handoff.prompt);
    assert.deepEqual(result.structuredContent.handoff, input);
    assert.equal(handoff.projectPath, null);
    assert.equal(url.searchParams.has('path'), false);
    const badPath = await client.callTool({ name: tools[0].name, arguments: { handoff: input, projectPath: 'relative/path' } });
    assert.equal(badPath.isError, true);
    const override = await client.callTool({ name: tools[0].name, arguments: { handoff: input, projectPath: process.cwd() } });
    assert.equal(override.structuredContent.projectPath, process.cwd());
    const cleared = await client.callTool({ name: tools[0].name, arguments: { handoff: input, projectPath: '' } });
    assert.equal(cleared.structuredContent.projectPath, null);
    assert.equal(new URL(cleared.structuredContent.url).searchParams.has('path'), false);
    const otherClient = new Client({ name: 'another-conversation', version: '0.1.0' });
    try {
      await otherClient.connect(new StreamableHTTPClientTransport(new URL(`${endpoint}/mcp`)));
      const otherInput = { ...input, title: '另一個對話', goal: '處理另一個不同任務', decisions: [] };
      const next = await otherClient.callTool({ name: tools[0].name, arguments: { handoff: otherInput } });
      assert.equal(next.structuredContent.projectPath, null);
      assert.ok(next.structuredContent.prompt.includes(otherInput.goal));
      assert.ok(!next.structuredContent.prompt.includes(input.goal));
      assert.equal(new URL(next.structuredContent.url).searchParams.has('path'), false);
    } finally { await otherClient.close(); }
    const resource = await client.readResource({ uri: RESOURCE_URI });
    assert.equal(resource.contents[0].mimeType, 'text/html;profile=mcp-app');
    assert.ok(resource.contents[0].text.includes('在 Codex 繼續'));
    assert.ok(resource.contents[0].text.includes('查看完整交接內容'));
    assert.ok(!resource.contents[0].text.includes('固定文字交接測試'));
    assert.ok(!resource.contents[0].text.includes('/* WIDGET_BUNDLE */'));
    const originResponse = await fetch(`${endpoint}/health`, { headers: { Origin: 'https://untrusted.example' } });
    assert.equal(originResponse.status, 403);
    // Node fetch replaces Host; use node:http to send the actual test header.
    const hostStatus = host => new Promise((resolve, reject) => {
      get(`${endpoint}/health`, { headers: { Host: host } }, response => {
        response.resume();
        response.on('end', () => resolve(response.statusCode));
      }).on('error', reject);
    });
    assert.equal(await hostStatus('untrusted.example'), 421);
    app.locals.setPublicOrigin('https://first.trycloudflare.com');
    assert.equal(await hostStatus('first.trycloudflare.com'), 200);
    app.locals.setPublicOrigin('https://second.trycloudflare.com');
    assert.equal(await hostStatus('first.trycloudflare.com'), 421);
    assert.equal(await hostStatus('second.trycloudflare.com'), 200);
    assert.throws(() => app.locals.setPublicOrigin('http://untrusted.example'));
  } finally {
    await client.close();
    listener.closeAllConnections();
    await new Promise(resolve => listener.close(resolve));
  }
});
