import { App } from '@modelcontextprotocol/ext-apps';
import { validateHandoff } from './handoff-link.mjs';
import { VERSION } from './version.mjs';

const app = new App({ name: 'Chat Codex Switch', version: VERSION });
const button = document.querySelector('#continue');
const status = document.querySelector('#status');
let handoff;
let connected = false;

function render(result) {
  try {
    if (result.isError) throw new Error(result.content?.find(item => item.type === 'text')?.text ?? '無法準備交接。');
    const data = validateHandoff(result.structuredContent);
    handoff = data;
    document.querySelector('#project').value = data.projectPath ?? '';
    document.querySelector('#title').textContent = data.handoff.title;
    document.querySelector('#goal').textContent = data.handoff.goal;
    document.querySelector('#prompt').textContent = data.prompt;
    button.disabled = !connected;
    status.textContent = connected ? '交接內容已準備好。未指定專案時，可在 Codex 選擇。' : '正在連接 ChatGPT…';
    return true;
  } catch (error) {
    handoff = undefined;
    button.disabled = true;
    status.textContent = error.message;
    return false;
  }
}
app.ontoolresult = render;

button.addEventListener('click', async () => {
  if (!handoff || !connected) return;
  button.disabled = true;
  status.textContent = '正在請求開啟 Codex…';
  try {
    const target = document.querySelector('#project').value.trim();
    if (target !== (handoff.projectPath ?? '')) {
      const result = await app.callServerTool({ name: 'prepare_codex_handoff', arguments: { handoff: handoff.handoff, projectPath: target } });
      if (result.isError) throw new Error(result.content?.find(item => item.type === 'text')?.text ?? '請確認目標專案路徑');
      if (!render(result)) return;
      button.disabled = true;
    }
    const result = await app.openLink({ url: handoff.url });
    if (result?.isError) throw new Error('宿主拒絕開啟連結。');
    status.textContent = '已請求在 Codex 模式開啟交接；請確認專案與摘要，再按送出。';
  } catch (error) {
    status.textContent = `無法開啟 Codex：${error.message}。`;
  } finally {
    button.disabled = !connected || !handoff;
  }
});

try {
  await app.connect();
  if (!app.getHostCapabilities()?.openLinks) {
    status.textContent = '目前的 ChatGPT 介面未提供開啟連結能力。';
  } else {
    connected = true;
    button.disabled = !handoff;
    status.textContent = handoff ? '交接內容已準備好。未指定專案時，可在 Codex 選擇。' : '正在等待目前對話的交接摘要…';
  }
} catch {
  status.textContent = '無法連接 ChatGPT 內嵌介面；請從已安裝的插件叫用這張卡片。';
}
