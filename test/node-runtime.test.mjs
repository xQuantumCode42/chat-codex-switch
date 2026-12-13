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
    const csc = join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    execFileSync(csc, ['/nologo', `/out:${unsupported}`, stub]);
    execFileSync(csc, ['/nologo', `/out:${executable}`, source, fileURLToPath(new URL('../desktop/NodeRuntime.cs', import.meta.url))]);
    assert.doesNotThrow(() => execFileSync(executable, [process.execPath, directory, unsupported], { timeout: 15000 }));
  } finally { await rm(directory, { recursive: true, force: true }); }
});
