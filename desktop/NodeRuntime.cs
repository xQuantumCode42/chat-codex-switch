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
        foreach (var target in new[] { EnvironmentVariableTarget.User, EnvironmentVariableTarget.Machine, EnvironmentVariableTarget.Process })
        {
            foreach (string directory in (Environment.GetEnvironmentVariable("PATH", target) ?? "").Split(Path.PathSeparator))
            {
                try { if (!String.IsNullOrWhiteSpace(directory)) candidates.Add(Path.Combine(Environment.ExpandEnvironmentVariables(directory.Trim().Trim('"')), "node.exe")); } catch (ArgumentException) { }
            }
        }
        var fnmRoots = new List<string>();
        foreach (var target in new[] { EnvironmentVariableTarget.Process, EnvironmentVariableTarget.User, EnvironmentVariableTarget.Machine })
        {
            string root = Environment.GetEnvironmentVariable("FNM_DIR", target);
            if (!String.IsNullOrWhiteSpace(root)) fnmRoots.Add(root);
        }
        fnmRoots.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "fnm"));
        fnmRoots.Add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "fnm"));
        // Stable fnm locations must precede a shell's temporary multishell link.
        return FindWithFnm(candidates, fnmRoots);
    }

    internal static string FindWithFnm(IEnumerable<string> candidates, IEnumerable<string> fnmRoots)
    {
        var combined = new List<string>();
        foreach (string root in fnmRoots)
        {
            if (String.IsNullOrWhiteSpace(root) || !Path.IsPathRooted(root)) continue;
            try
            {
                combined.Add(Path.Combine(root, "aliases", "default", "node.exe"));
                string versionsRoot = Path.Combine(root, "node-versions");
                if (!Directory.Exists(versionsRoot)) continue;
                var versions = new List<KeyValuePair<Version, string>>();
                foreach (string directory in Directory.GetDirectories(versionsRoot))
                {
                    Version version;
                    if (Version.TryParse(Path.GetFileName(directory).TrimStart('v'), out version) && version.Major >= 26)
                        versions.Add(new KeyValuePair<Version, string>(version, directory));
                }
                versions.Sort((left, right) => right.Key.CompareTo(left.Key));
                foreach (var version in versions) combined.Add(Path.Combine(version.Value, "installation", "node.exe"));
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (ArgumentException) { }
        }
        combined.AddRange(candidates);
        return Find(combined);
    }

    internal static string Find(IEnumerable<string> candidates)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string candidate in candidates)
        {
            if (!seen.Add(candidate) || !Path.IsPathRooted(candidate) || !File.Exists(candidate)) continue;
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
