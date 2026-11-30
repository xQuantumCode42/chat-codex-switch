import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
import { makeHandoff } from '../src/handoff.mjs';

test('card button sends conversation summary to Codex and handles refused links without reporting success', async () => {
  const elements = new Map();
  const node = id => {
    if (!elements.has(id)) elements.set(id, { value: '', textContent: '', disabled: true, addEventListener(event, handler) { this[event] = handler; } });
    return elements.get(id);
  };
  const opened = [];
  let refuse = false;
  let rejectPath = false;
  const app = {
    async connect() {},
    getHostCapabilities() { return { openLinks: {} }; },
    async openLink({ url }) { opened.push(url); return { isError: refuse }; },
    async callServerTool({ arguments: input }) {
      if (rejectPath) return { isError: true, content: [{ type: 'text', text: '目標專案不存在' }] };
      return { structuredContent: makeHandoff(input.handoff, input.projectPath) };
    },
  };
  const previousDocument = globalThis.document;
  globalThis.document = { querySelector: node };
  globalThis.__handoffTestApp = app;
  try {
    const compiled = await build({
      entryPoints: [fileURLToPath(new URL('../src/widget.mjs', import.meta.url))],
      bundle: true, write: false, format: 'esm', platform: 'browser',
      plugins: [{ name: 'mock-host', setup(b) {
        b.onResolve({ filter: /^@modelcontextprotocol\/ext-apps$/ }, () => ({ path: 'mock', namespace: 'mock' }));
        b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export class App { constructor() { return globalThis.__handoffTestApp; } }', loader: 'js' }));
      } }],
    });
    await import(`data:text/javascript;base64,${Buffer.from(compiled.outputFiles[0].text).toString('base64')}`);
    const data = makeHandoff({ title: '實際討論', goal: '接手目前工作', decisions: ['保留原本資料'], constraints: [], openQuestions: [], nextSteps: ['檢查專案'] }, process.cwd());
    app.ontoolresult({ structuredContent: data });
    assert.equal(node('#continue').disabled, false);
    assert.ok(node('#prompt').textContent.includes('保留原本資料'));
    await node('#continue').click();
    assert.equal(opened[0], data.url);
    assert.equal(new URL(opened[0]).searchParams.get('mode'), 'codex');
    node('#project').value = '';
    await node('#continue').click();
    assert.equal(new URL(opened[1]).searchParams.has('path'), false);
    assert.equal(node('#continue').disabled, false);
    refuse = true;
    await node('#continue').click();
    assert.ok(node('#status').textContent.startsWith('無法開啟 Codex'));
    assert.equal(node('#continue').disabled, false);
    rejectPath = true;
    node('#project').value = 'missing-project';
    await node('#continue').click();
    assert.ok(node('#status').textContent.includes('目標專案不存在'));
    assert.equal(node('#continue').disabled, false);
    assert.equal(opened.length, 3);
    app.ontoolresult({ structuredContent: makeHandoff({ ...data.handoff, title: '另一個對話', goal: '另一份摘要' }) });
    assert.equal(node('#project').value, '');
    assert.ok(node('#prompt').textContent.includes('另一份摘要'));
    assert.ok(!node('#prompt').textContent.includes('接手目前工作'));
    const badUrl = new URL(data.url);
    badUrl.searchParams.delete('mode');
    app.ontoolresult({ structuredContent: { ...data, url: badUrl.href } });
    assert.equal(node('#continue').disabled, true);
  } finally {
    globalThis.document = previousDocument;
    delete globalThis.__handoffTestApp;
  }
});
