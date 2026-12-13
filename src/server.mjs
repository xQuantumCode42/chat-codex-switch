import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { makeHandoff, handoffSchema } from './handoff.mjs';
import { VERSION } from './version.mjs';

export const RESOURCE_URI = 'ui://chat-codex-switch/handoff-optional-project.html';

export function createMcpServer({ widgetHtml, projectPath }) {
  const server = new McpServer({ name: 'chat-codex-switch', version: VERSION }, {
    instructions: '使用者透過 @Chat Codex Switch 要求轉移、交接或繼續開發時，先根據目前可見對話整理目標、已定案需求、限制、未決事項與下一步，再呼叫 prepare_codex_handoff。不要要求使用者複製貼上已在對話中提供的背景。不要回傳固定測試文字；不要宣稱取得完整逐字稿或附件。projectPath 是選填，僅在使用者為這次交接指定本機絕對路徑時提供；未知時省略，不推測之前對話的目錄，也不要求先選專案。未指定時讓使用者在 Codex 選擇。工具只準備這次交接，服務可持續處理多個對話，點按卡片才開啟 Codex。',
  });
  server.registerResource('handoff-card', RESOURCE_URI, {
    mimeType: 'text/html;profile=mcp-app',
  }, async () => ({ contents: [{
    uri: RESOURCE_URI, mimeType: 'text/html;profile=mcp-app', text: widgetHtml,
    _meta: {
      ui: { prefersBorder: true, csp: { connectDomains: [], resourceDomains: [] } },
      'openai/ui': { availableDisplayModes: ['inline'] },
      'openai/widgetDescription': '目前對話的交接摘要與目標專案，確認後點選「在 Codex 繼續」。',
    },
  }] }));
  server.registerTool('prepare_codex_handoff', {
    title: '準備將目前對話交給 Codex',
    description: 'Use this when the user mentions Chat Codex Switch to continue or transfer the current discussion to Codex. 先根據當前可見對話填入 handoff，保留使用者已定案需求、限制、未決事項與下一步，不要用測試文字或要求使用者重貼背景。專案是選填：只有使用者為這次交接指定本機路徑時才提供 projectPath，否則省略，讓使用者在 Codex 選擇，不阻擋交接。回傳可確認摘要的內嵌卡片，點按後才開啟 Codex；不需為新對話重新啟動服務。',
    inputSchema: { handoff: handoffSchema, projectPath: z.string().trim().optional().describe('選填：這次交接的本機絕對專案路徑；未知時省略，傳空字串可清除已填專案') },
    outputSchema: { projectPath: z.string().nullable(), prompt: z.string(), url: z.string(), mode: z.literal('conversation-handoff'), handoff: handoffSchema },
    annotations: { readOnlyHint: true, destructiveHint: false, openWorldHint: false, idempotentHint: true },
    _meta: { ui: { resourceUri: RESOURCE_URI }, 'openai/outputTemplate': RESOURCE_URI },
  }, async (input) => {
    try {
      return {
        structuredContent: makeHandoff(input.handoff, input.projectPath ?? projectPath),
        content: [{ type: 'text', text: '已準備目前討論的交接摘要。請確認卡片中的目標專案與內容，再點選「在 Codex 繼續」。尚未執行開發工作。' }],
      };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: `無法準備交接：${error.message}` }] };
    }
  });
  return server;
}

export function createHttpApp(options, { publicOrigin } = {}) {
  const app = express();
  const allowedHosts = new Set(['localhost', '127.0.0.1']);
  app.locals.setPublicOrigin = (value) => {
    const origin = new URL(value);
    if (origin.protocol !== 'https:' || origin.origin !== value) throw new Error('PUBLIC_ORIGIN 必須是 HTTPS origin（不含路徑或結尾斜線）。');
    allowedHosts.clear();
    allowedHosts.add('localhost');
    allowedHosts.add('127.0.0.1');
    allowedHosts.add(origin.hostname);
  };
  if (publicOrigin) app.locals.setPublicOrigin(publicOrigin);
  app.use((req, res, next) => {
    if (!allowedHosts.has(req.hostname)) return res.status(421).end();
    // ChatGPT's server-to-server MCP requests do not need browser CORS.
    if (req.headers.origin) return res.status(403).end();
    next();
  });
  app.use(express.json({ limit: '128kb' }));
  app.get('/health', (_req, res) => res.set('Cache-Control', 'no-store').json({ status: 'ok', version: VERSION, mode: 'conversation-handoff', ...(options.instanceId ? { instanceId: options.instanceId } : {}) }));
  app.post('/mcp', async (req, res) => {
    const server = createMcpServer(options);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { void transport.close(); void server.close(); });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (error) {
      console.error('MCP request failed:', error.message);
      if (!res.headersSent) res.status(500).json({ error: 'MCP request failed' });
    }
  });
  app.all('/mcp', (_req, res) => res.status(405).set('Allow', 'POST').end());
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runServer();
}

async function runServer() {
  const widgetHtml = await readFile(new URL('../dist/widget.html', import.meta.url), 'utf8');
  const port = Number(process.env.PORT ?? 3210);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT 必須介於 1–65535。');
  const app = createHttpApp({ widgetHtml, projectPath: process.env.HANDOFF_PROJECT_PATH }, { publicOrigin: process.env.PUBLIC_ORIGIN });
  const listener = app.listen(port, '127.0.0.1', () => console.log(`Chat Codex Switch: http://127.0.0.1:${port}/mcp`));
  listener.on('error', (error) => { console.error(error.message); process.exitCode = 1; });
}
