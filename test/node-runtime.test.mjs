import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

test('Windows launcher locates an installed Node and explains missing or unsupported runtimes', { skip: process.platform !== 'win32' }, async () => {
  const directory = await mkdtemp(join(tmpdir(), 'ccs-node-runtime-'));
  try {
    const source = join(directory, 'Check.cs');
    const executable = join(directory, 'Check.exe');
    await writeFile(source, `using System; using System.IO;
class Check {
  static int Main(string[] args) {
    if (NodeRuntime.Find(new[] { Path.Combine(args[1], "absent.exe"), args[0] }) != args[0]) throw new Exception("Node fallback failed");
    // Desktop launches have no fnm shell PATH. Discover the persistent install,
    // even when the default alias is absent, outdated, or a shell link expired.
    string fnm = Path.Combine(args[1], "fnm");
    string installation = Path.Combine(fnm, "node-versions", "v26.0.0", "installation");
    Directory.CreateDirectory(installation);
    string stableNode = Path.Combine(installation, "node.exe");
    File.Copy(args[3], stableNode);
    string alias = Path.Combine(fnm, "aliases", "default");
    Directory.CreateDirectory(alias);
    File.Copy(args[2], Path.Combine(alias, "node.exe"));
    if (NodeRuntime.FindWithFnm(new[] { args[2], Path.Combine(args[1], "expired-shell", "node.exe") }, new[] { fnm }) != stableNode) throw new Exception("Persistent fnm discovery failed");
    File.Delete(Path.Combine(alias, "node.exe"));
    if (NodeRuntime.FindWithFnm(new[] { args[2] }, new[] { fnm }) != stableNode) throw new Exception("fnm without default alias failed");
    File.Copy(args[3], Path.Combine(alias, "node.exe"));
    if (NodeRuntime.FindWithFnm(new string[0], new[] { fnm }) != Path.Combine(alias, "node.exe")) throw new Exception("fnm default alias ignored");
    foreach (var candidates in new[] { new string[0], new[] { args[2] } }) {
      try { NodeRuntime.Find(candidates); throw new Exception("Missing runtime accepted"); }
      catch (InvalidOperationException error) { if (!error.Message.Contains("Node.js 26") || !error.Message.Contains("https://nodejs.org")) throw; }
    }
    return 0;
  }
}`);
    const unsupported = join(directory, 'old node.exe');
    const stub = join(directory, 'Old.cs');
    await writeFile(stub, 'using System; class Old { static void Main() { Console.WriteLine("v24.0.0"); } }');
    const supported = join(directory, 'current node.exe');
    const supportedSource = join(directory, 'Current.cs');
    await writeFile(supportedSource, 'using System; class Current { static void Main() { Console.WriteLine("v26.0.0"); } }');
    const csc = join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    execFileSync(csc, ['/nologo', `/out:${unsupported}`, stub]);
    execFileSync(csc, ['/nologo', `/out:${supported}`, supportedSource]);
    execFileSync(csc, ['/nologo', `/out:${executable}`, source, fileURLToPath(new URL('../desktop/NodeRuntime.cs', import.meta.url))]);
    assert.doesNotThrow(() => execFileSync(executable, [process.execPath, directory, unsupported, supported], { timeout: 15000 }));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
