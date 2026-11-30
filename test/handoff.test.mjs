import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeHandoff } from '../src/handoff.mjs';
import { validateHandoff } from '../src/handoff-link.mjs';
import { resolve } from 'node:path';

const example = {
  title: '修正對話交接',
  goal: '將目前 ChatGPT 討論交給 Codex，在本機專案接手。',
  decisions: ['使用 Windows App 內嵌卡片'],
  constraints: ['不要使用 code-mentor 作為測試目錄'],
  openQuestions: ['尚未確認附件能否移轉'],
  nextSteps: ['先檢查專案現況，再修正按鈕'],
};

test('handoff preserves current discussion and explicitly requests Codex mode without a project', () => {
  const result = makeHandoff(example);
  const url = new URL(result.url);
  assert.equal(url.searchParams.get('mode'), 'codex');
  assert.equal(url.searchParams.get('path'), result.projectPath);
  assert.equal(url.searchParams.get('prompt'), result.prompt);
  assert.equal(result.mode, 'conversation-handoff');
  for (const text of [example.goal, ...example.decisions, ...example.constraints, ...example.openQuestions, ...example.nextSteps]) {
    assert.ok(result.prompt.includes(text));
  }
  assert.ok(!result.prompt.includes('固定交接測試'));
  assert.equal(result.projectPath, null);
  assert.equal(url.searchParams.has('path'), false);
  assert.equal(validateHandoff(result), result);
});

test('project can be supplied for one handoff and cleared on the next', () => {
  const selected = makeHandoff(example, process.cwd());
  assert.equal(selected.projectPath, resolve(process.cwd()));
  assert.equal(new URL(selected.url).searchParams.get('path'), selected.projectPath);
  const cleared = makeHandoff(example, '');
  assert.equal(cleared.projectPath, null);
  assert.equal(new URL(cleared.url).searchParams.has('path'), false);
  assert.equal(makeHandoff(example).projectPath, null);
  assert.throws(() => makeHandoff(example, 'relative/path'));
});

test('missing conversation content is rejected instead of returning canned text', () => {
  assert.throws(() => makeHandoff());
  assert.throws(() => makeHandoff({ ...example, goal: '' }));
});

test('card refuses links that lose Codex mode or change the prepared prompt', () => {
  const data = makeHandoff(example);
  assert.equal(validateHandoff(data), data);
  const wrongMode = new URL(data.url);
  wrongMode.searchParams.delete('mode');
  assert.throws(() => validateHandoff({ ...data, url: wrongMode.href }));
  const wrongPrompt = new URL(data.url);
  wrongPrompt.searchParams.set('prompt', '其他內容');
  assert.throws(() => validateHandoff({ ...data, url: wrongPrompt.href }));
});
