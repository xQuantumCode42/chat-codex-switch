import { randomUUID } from 'node:crypto';
import { createHttpApp } from './server.mjs';
import { LOCAL_PORT, TailscaleConnectionError } from './tailscale-connection.mjs';

export async function startLocalHandoff({ widgetHtml, origin, port = LOCAL_PORT, projectPath }) {
  let serverUrl;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== 'https:' || parsed.origin !== origin) throw new Error();
    serverUrl = new URL('/mcp', origin).href;
  } catch { throw new TailscaleConnectionError('invalid_origin', 'PUBLIC_ORIGIN 必須是 HTTPS origin（不含路徑或結尾斜線）。'); }
  const instanceId = randomUUID();
  const app = createHttpApp({ widgetHtml, projectPath, instanceId }, { publicOrigin: origin });
  let listener;
  await new Promise((resolve, reject) => {
    listener = app.listen(port, '127.0.0.1');
    listener.once('error', error => {
      if (error.code === 'EADDRINUSE') reject(new TailscaleConnectionError('port_in_use', `本機 ${port} 埠已被使用，請先停止舊版交接服務。程式不會停止其他程序。`));
      else reject(error);
    });
    listener.once('listening', resolve);
  });
  let stopping;
  return {
    instanceId,
    serverUrl,
    localOrigin: `http://127.0.0.1:${listener.address().port}`,
    stop() {
      if (!stopping) stopping = new Promise((resolve, reject) => {
        listener.close(error => error ? reject(error) : resolve());
        listener.closeAllConnections();
      });
      return stopping;
    },
  };
}
