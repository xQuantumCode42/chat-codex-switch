using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;

internal static class NodeRuntime
{
    internal static string FindInstalled()
    {
        var candidates = new List<string>();
        foreach (string root in new[] { Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86) })
            if (!String.IsNullOrEmpty(root)) candidates.Add(Path.Combine(root, "nodejs", "node.exe"));
        foreach (string directory in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(Path.PathSeparator))
        {
            try { if (!String.IsNullOrWhiteSpace(directory)) candidates.Add(Path.Combine(directory.Trim().Trim('"'), "node.exe")); } catch (ArgumentException) { }
        }
        return Find(candidates);
    }

    internal static string Find(IEnumerable<string> candidates)
    {
        foreach (string candidate in candidates)
        {
            if (!Path.IsPathRooted(candidate) || !File.Exists(candidate)) continue;
            try
            {
                var info = new ProcessStartInfo(candidate, "--version") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
                info.EnvironmentVariables.Remove("NODE_OPTIONS"); info.EnvironmentVariables.Remove("NODE_PATH");
                using (var process = Process.Start(info))
                {
                    if (!process.WaitForExit(5000)) { try { process.Kill(); } catch { } continue; }
                    Version version;
                    if (process.ExitCode == 0 && Version.TryParse(process.StandardOutput.ReadToEnd().Trim().TrimStart('v'), out version) && version.Major >= 26) return candidate;
                }
            }
            catch (System.ComponentModel.Win32Exception) { }
            catch (InvalidOperationException) { }
            catch (IOException) { }
        }
        throw new InvalidOperationException("需要 Node.js 26 或更新版本。請至 https://nodejs.org 下載 Windows 安裝程式，安裝時保留加入 PATH 選項。安裝完成後關閉並重新開啟 Chat Codex Switch，再按啟動。");
    }
}
