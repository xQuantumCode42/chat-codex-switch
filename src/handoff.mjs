import { isAbsolute, resolve } from 'node:path';
import { statSync } from 'node:fs';
import { z } from 'zod';

const items = z.array(z.string().trim().min(1).max(1000)).max(12);
export const handoffSchema = z.object({
  title: z.string().trim().min(1).max(160).describe('目前討論的工作標題'),
  goal: z.string().trim().min(1).max(2000).describe('根據目前對話整理使用者要達成的結果與背景'),
  decisions: items.describe('對話中已定案的需求；沒有則傳空陣列'),
  constraints: items.describe('使用者指定的限制、偏好與不可變更事項'),
  openQuestions: items.describe('尚未決定或尚待驗證的事項；不得寫成已確定'),
  nextSteps: items.min(1).describe('Codex 接手後應執行的具體下一步'),
});

export function makeHandoff(input, projectPath) {
  const handoff = handoffSchema.parse(input);
  projectPath = projectPath?.trim() || null;
  if (projectPath !== null && (!isAbsolute(projectPath) || !statSync(projectPath).isDirectory())) {
    throw new Error('請指定存在的本機專案絕對路徑。');
  }
  if (projectPath !== null) projectPath = resolve(projectPath);
  const section = (title, values) => `## ${title}\n${values.length ? values.map(value => `- ${value}`).join('\n') : '目前對話未提供。'}`;
  const prompt = [
    `# 從 ChatGPT 接續：${handoff.title}`,
    '以下是使用者在 ChatGPT 討論後準備的交接摘要。請先確認使用者已在 Codex 選擇目標專案，再檢查該專案與適用的 AGENTS.md，依已定案需求接手；未決事項不得自行當作已獲同意。',
    `## 目標與背景\n${handoff.goal}`,
    section('已定案需求', handoff.decisions),
    section('重要限制', handoff.constraints),
    section('未決事項', handoff.openQuestions),
    section('下一步', handoff.nextSteps),
    '這份摘要依據 ChatGPT 當時可見的對話整理，不包含完整逐字稿或附件。',
  ].join('\n\n');
  if (prompt.length > 12000) throw new Error('交接摘要過長，請保留重要需求與限制並縮短後重試。');
  const url = new URL('codex://new');
  url.searchParams.set('mode', 'codex');
  if (projectPath !== null) url.searchParams.set('path', projectPath);
  url.searchParams.set('prompt', prompt);
  return { projectPath, prompt, url: url.href, mode: 'conversation-handoff', handoff };
}
