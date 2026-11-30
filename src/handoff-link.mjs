export function validateHandoff(data) {
  const url = new URL(data?.url);
  if (data.mode !== 'conversation-handoff' || url.protocol !== 'codex:' || url.hostname !== 'new' ||
      url.searchParams.get('mode') !== 'codex' ||
      (data.projectPath !== null && (typeof data.projectPath !== 'string' || !data.projectPath)) ||
      typeof data.prompt !== 'string' || !data.prompt ||
      url.searchParams.get('path') !== data.projectPath || url.searchParams.get('prompt') !== data.prompt ||
      typeof data.handoff?.title !== 'string') {
    throw new Error('交接內容不完整，請重新準備目前對話的摘要。');
  }
  return data;
}
