using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly: AssemblyTitle("Chat Codex Switch")]
[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyFileVersion("0.1.0.0")]

internal static class Program
{
    internal const string Version = "0.1.0";
    internal static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    internal static string UserRoot;
    internal static string Assets;

    [STAThread]
    private static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        bool check = Array.IndexOf(args, "--self-test") >= 0 || Array.IndexOf(args, "--check-tunnel") >= 0;
        try
        {
            int dataIndex = Array.IndexOf(args, "--data-dir");
            UserRoot = dataIndex >= 0 ? Path.GetFullPath(args[dataIndex + 1]) : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "ChatCodexSwitch");
            Assets = Path.Combine(UserRoot, Version);
            if (check)
            {
                ExtractAssets();
                int projectIndex = Array.IndexOf(args, "--project");
                using (var job = new ChildJob())
                using (var worker = CreateWorker(projectIndex >= 0 ? args[projectIndex + 1] : null, Array.IndexOf(args, "--check-tunnel") >= 0 ? "--check-tunnel" : "--check-local"))
                {
                    var output = new StringBuilder();
                    worker.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e) { if (e.Data != null) lock (output) output.AppendLine(e.Data); };
                    worker.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) { if (e.Data != null) lock (output) output.AppendLine(e.Data); };
                    worker.Start();
                    job.Add(worker);
                    worker.BeginOutputReadLine(); worker.BeginErrorReadLine();
                    if (!worker.WaitForExit(110000)) throw new Exception("Self-test timed out.");
                    worker.WaitForExit();
                    File.WriteAllText(Path.Combine(UserRoot, "self-test.txt"), output.ToString(), new UTF8Encoding(false));
                    return worker.ExitCode == 0 && output.ToString().Contains("\"type\":\"checked\"") ? 0 : 1;
                }
            }
            bool created;
            using (var mutex = new Mutex(true, "Local\\ChatCodexSwitch-0.1.0", out created))
            {
                if (!created) { MessageBox.Show("Chat Codex Switch 已在執行中，請使用原本的視窗。", "Chat Codex Switch"); return 0; }
                ExtractAssets();
                Application.Run(new MainForm());
            }
            return 0;
        }
        catch (Exception error)
        {
            if (check) { Directory.CreateDirectory(UserRoot); File.WriteAllText(Path.Combine(UserRoot, "self-test-error.txt"), error.ToString()); }
            else MessageBox.Show("無法啟動：" + error.Message, "Chat Codex Switch", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    private static string Hash(Stream stream)
    {
        using (var sha = SHA256.Create()) return BitConverter.ToString(sha.ComputeHash(stream)).Replace("-", "").ToLowerInvariant();
    }

    private static void ExtractAssets()
    {
        Directory.CreateDirectory(Assets);
        var assembly = Assembly.GetExecutingAssembly();
        Dictionary<string, string> manifest;
        using (var reader = new StreamReader(assembly.GetManifestResourceStream("payload.manifest.json"))) manifest = Json.Deserialize<Dictionary<string, string>>(reader.ReadToEnd());
        foreach (var entry in manifest)
        {
            if (Path.GetFileName(entry.Key) != entry.Key) throw new Exception("Invalid embedded asset name.");
            string destination = Path.Combine(Assets, entry.Key);
            if (File.Exists(destination)) using (var file = File.OpenRead(destination)) { if (Hash(file) == entry.Value) continue; }
            string temporary = destination + ".pending";
            using (var source = assembly.GetManifestResourceStream("payload." + entry.Key))
            using (var target = File.Create(temporary)) source.CopyTo(target);
            using (var file = File.OpenRead(temporary)) if (Hash(file) != entry.Value) throw new Exception("Embedded asset verification failed.");
            if (File.Exists(destination)) File.Delete(destination);
            File.Move(temporary, destination);
        }
    }

    // Quote Windows command-line arguments without going through a shell.
    internal static string Quote(string value)
    {
        var result = new StringBuilder("\""); int slashes = 0;
        foreach (char c in value)
        {
            if (c == '\\') { slashes++; continue; }
            if (c == '"') { result.Append('\\', slashes * 2 + 1).Append(c); slashes = 0; continue; }
            result.Append('\\', slashes).Append(c); slashes = 0;
        }
        return result.Append('\\', slashes * 2).Append('"').ToString();
    }

    internal static Process CreateWorker(string project, string mode)
    {
        var info = new ProcessStartInfo(Path.Combine(Assets, "node.exe"));
        info.Arguments = Quote(Path.Combine(Assets, "worker.mjs")) + (String.IsNullOrWhiteSpace(project) ? "" : " --project " + Quote(project)) + " --parent " + Process.GetCurrentProcess().Id + " " + mode;
        info.WorkingDirectory = Assets;
        info.UseShellExecute = false; info.CreateNoWindow = true;
        info.RedirectStandardInput = true; info.RedirectStandardOutput = true; info.RedirectStandardError = true;
        info.StandardOutputEncoding = Encoding.UTF8; info.StandardErrorEncoding = Encoding.UTF8;
        // Do not inherit npm/Node injection flags or the developer's project settings.
        foreach (string key in new[] { "NODE_OPTIONS", "NODE_PATH", "PUBLIC_ORIGIN", "HANDOFF_PROJECT_PATH", "PORT" }) info.EnvironmentVariables.Remove(key);
        return new Process { StartInfo = info, EnableRaisingEvents = true };
    }
}

internal sealed class MainForm : Form
{
    private readonly TextBox url = new TextBox();
    private readonly Label status = new Label();
    private readonly Label hint = new Label();
    private readonly Button start = new Button();
    private readonly Button stop = new Button();
    private readonly Button copy = new Button();
    private Process worker;
    private ChildJob job;
    private bool closing;
    private bool failed;

    internal MainForm()
    {
        Text = "Chat Codex Switch " + Program.Version;
        ClientSize = new Size(660, 410); MinimumSize = new Size(620, 440);
        Font = new Font("Microsoft JhengHei UI", 10F);
        StartPosition = FormStartPosition.CenterScreen;
        BackColor = Color.FromArgb(248, 249, 251);
        var layout = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(24), ColumnCount = 2, RowCount = 8 };
        layout.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100)); layout.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 108));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 42));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 40));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 44));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 28));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 40));
        layout.RowStyles.Add(new RowStyle(SizeType.Absolute, 42));
        layout.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
        var title = new Label { Text = "將 ChatGPT 討論交給 Codex", Font = new Font(Font.FontFamily, 16F, FontStyle.Bold), AutoSize = true, Dock = DockStyle.Fill };
        layout.Controls.Add(title, 0, 0); layout.SetColumnSpan(title, 2);
        var usage = new Label { Text = "啟動一次，即可持續交接多個 ChatGPT 對話。\n不需先選專案；每次交接可選填，或到 Codex 再選擇。", Dock = DockStyle.Fill };
        layout.Controls.Add(usage, 0, 1); layout.SetColumnSpan(usage, 2); layout.SetRowSpan(usage, 2);
        var actions = new FlowLayoutPanel { Dock = DockStyle.Fill, Margin = new Padding(0) };
        start.Text = "啟動"; start.Size = new Size(104, 34); start.Click += StartWorker;
        stop.Text = "停止"; stop.Size = new Size(104, 34); stop.Enabled = false; stop.Click += delegate { StopWorker(); };
        actions.Controls.Add(start); actions.Controls.Add(stop); layout.Controls.Add(actions, 0, 3); layout.SetColumnSpan(actions, 2);
        var urlLabel = new Label { Text = "貼到 ChatGPT 插件的 Server URL", AutoSize = true };
        layout.Controls.Add(urlLabel, 0, 4); layout.SetColumnSpan(urlLabel, 2);
        url.ReadOnly = true; url.Dock = DockStyle.Fill; url.Margin = new Padding(0, 2, 8, 5);
        copy.Text = "複製網址"; copy.Dock = DockStyle.Fill; copy.Enabled = false; copy.Margin = new Padding(0, 0, 0, 5);
        copy.Click += delegate { try { Clipboard.SetText(url.Text); status.Text = "網址已複製。"; } catch { status.Text = "無法複製，請選取上方網址手動複製。"; } };
        layout.Controls.Add(url, 0, 5); layout.Controls.Add(copy, 1, 5);
        status.Text = "按啟動即可開始，不需要選擇專案。"; status.Dock = DockStyle.Fill; status.AutoEllipsis = true;
        layout.Controls.Add(status, 0, 6); layout.SetColumnSpan(status, 2);
        hint.Text = "第一次使用：複製網址，在 ChatGPT 新增個人插件。\n每次重新啟動，網址可能改變，請更新插件的 Server URL。\n使用期間請保留此視窗；關閉時會停止連線。";
        hint.Dock = DockStyle.Fill; hint.ForeColor = Color.DimGray;
        layout.Controls.Add(hint, 0, 7); layout.SetColumnSpan(hint, 2);
        Controls.Add(layout);
        FormClosing += delegate { closing = true; StopWorker(); };
    }

    private void StartWorker(object sender, EventArgs e)
    {
        failed = false; start.Enabled = false; copy.Enabled = false; url.Clear();
        status.Text = "正在啟動，首次連線可能需要一分鐘…";
        try
        {
            if (job != null) { job.Dispose(); job = null; }
            if (worker != null) { worker.Dispose(); worker = null; }
            job = new ChildJob(); worker = Program.CreateWorker(null, "");
            var current = worker;
            worker.OutputDataReceived += delegate(object s, DataReceivedEventArgs line) { if (line.Data != null) OnUi(delegate { if (worker == current) Receive(line.Data); }); };
            worker.ErrorDataReceived += delegate(object s, DataReceivedEventArgs line) { /* Errors are reported as structured status messages. */ };
            worker.Exited += delegate { OnUi(delegate { if (worker == current) { copy.Enabled = false; url.Clear(); stop.Enabled = false; start.Enabled = true; if (!failed) status.Text = "連線已停止，可重新啟動。"; } }); };
            worker.Start(); job.Add(worker); worker.BeginOutputReadLine(); worker.BeginErrorReadLine(); stop.Enabled = true;
        }
        catch (Exception error) { failed = true; StopWorker(); status.Text = "無法啟動：" + error.Message; }
    }

    private void Receive(string line)
    {
        try
        {
            var data = Program.Json.Deserialize<Dictionary<string, object>>(line);
            string type = Convert.ToString(data["type"]);
            if (type == "error") { failed = true; status.Text = Convert.ToString(data["message"]); hint.Text = status.Text + "\n請檢查網路後重新啟動。"; }
            else if (type == "ready") { url.Text = Convert.ToString(data["serverUrl"]); copy.Enabled = true; status.Text = "已連線，可回到 ChatGPT 使用插件。"; hint.Text = "將上方網址填入 ChatGPT 插件的 Server URL。\nConnection 選 Server URL，Authentication 選 No authentication。\n使用期間請保留此視窗，重新啟動後請確認插件網址。"; }
            else if (type != "stopped" && data.ContainsKey("message")) status.Text = Convert.ToString(data["message"]);
        }
        catch { failed = true; status.Text = "無法讀取連線狀態，請停止後重試。"; }
    }

    private void OnUi(Action action)
    {
        if (closing || IsDisposed || !IsHandleCreated) return;
        try { BeginInvoke(action); } catch (InvalidOperationException) { }
    }

    private void StopWorker()
    {
        try { if (worker != null && !worker.HasExited) { worker.StandardInput.WriteLine("stop"); worker.StandardInput.Flush(); worker.WaitForExit(3500); } } catch { }
        if (job != null) { job.Dispose(); job = null; }
        if (worker != null) { worker.Dispose(); worker = null; }
        url.Clear(); copy.Enabled = false; stop.Enabled = false; start.Enabled = true;
        if (!failed) status.Text = "已停止。";
    }
}

// Closing the app also cleans up its worker and tunnel, including after a crash.
internal sealed class ChildJob : IDisposable
{
    private IntPtr handle;
    [StructLayout(LayoutKind.Sequential)] private struct BasicLimits { public long ProcessTime, JobTime; public uint Flags; public UIntPtr MinWorkingSet, MaxWorkingSet; public uint ActiveProcesses; public UIntPtr Affinity; public uint Priority, Scheduling; }
    [StructLayout(LayoutKind.Sequential)] private struct IoCounters { public ulong ReadOperations, WriteOperations, OtherOperations, ReadBytes, WriteBytes, OtherBytes; }
    [StructLayout(LayoutKind.Sequential)] private struct Limits { public BasicLimits Basic; public IoCounters Io; public UIntPtr ProcessMemory, JobMemory, PeakProcessMemory, PeakJobMemory; }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)] private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetInformationJobObject(IntPtr job, int kind, IntPtr info, uint size);
    [DllImport("kernel32.dll", SetLastError = true)] private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
    internal ChildJob()
    {
        handle = CreateJobObject(IntPtr.Zero, null);
        var limits = new Limits(); limits.Basic.Flags = 0x2000;
        int size = Marshal.SizeOf(limits); IntPtr memory = Marshal.AllocHGlobal(size);
        try { Marshal.StructureToPtr(limits, memory, false); if (handle == IntPtr.Zero || !SetInformationJobObject(handle, 9, memory, (uint)size)) throw new Exception("無法建立背景程序管理。"); }
        finally { Marshal.FreeHGlobal(memory); }
    }
    internal void Add(Process process) { if (!AssignProcessToJobObject(handle, process.Handle)) { try { process.Kill(); } catch { } throw new Exception("無法管理背景連線程序。"); } }
    public void Dispose() { if (handle != IntPtr.Zero) { CloseHandle(handle); handle = IntPtr.Zero; } }
}
