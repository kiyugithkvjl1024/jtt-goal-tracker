// 記録用ラッパー（test-design.md 2.3.0、agent-tests/README.md §3.5）。外部には何も送らない。
// ビルド：Add-Type -Path agent-tests\tools\CopilotRecorder.cs -OutputAssembly agent-tests\tools\bin\copilot-recorder.exe -OutputType ConsoleApplication
// 新ツールの config の copilot.command にこの exe の絶対パスを書く（shell:false で直接起動できるように exe にしている）。
// 記録先と返す文：環境変数 GT_RECORDER_DIR の下の settings.json と log\<連番>\。
// settings.json：{ "delaySec": 0, "rules": [ { "label": "daily", "contains": "…", "file": "…", "delaySec": 30, "exitCode": 0, "stderr": "…" } ], "default": "…" }
//   label・stderr は任意。stderr を書くと、返す文の前に標準エラーへその文を書く（TC-AGT-24。Codex 指摘 M-13）。
// 未検証：README §3.7 の自己確認で確かめる。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;

public static class CopilotRecorder
{
    static string Json(string s)
    {
        if (s == null) return "null";
        var sb = new StringBuilder("\"");
        foreach (var c in s)
        {
            if (c == '"') sb.Append("\\\"");
            else if (c == '\\') sb.Append("\\\\");
            else if (c == '\n') sb.Append("\\n");
            else if (c == '\r') sb.Append("\\r");
            else if (c == '\t') sb.Append("\\t");
            else if (c < 0x20) sb.Append("\\u" + ((int)c).ToString("x4"));
            else sb.Append(c);
        }
        return sb.Append('"').ToString();
    }

    // settings.json の簡易な読み取り（このラッパーが書く形だけを読む）
    static string Str(string obj, string key)
    {
        var m = Regex.Match(obj, "\"" + key + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
        return m.Success ? Regex.Unescape(m.Groups[1].Value) : null;
    }
    static int? Num(string obj, string key)
    {
        var m = Regex.Match(obj, "\"" + key + "\"\\s*:\\s*(-?\\d+)");
        return m.Success ? (int?)int.Parse(m.Groups[1].Value) : null;
    }

    static int ParentPid()
    {
        try
        {
            var q = string.Format("(Get-CimInstance Win32_Process -Filter \"ProcessId={0}\").ParentProcessId", Process.GetCurrentProcess().Id);
            var psi = new ProcessStartInfo("powershell.exe", "-NoProfile -Command " + q) { RedirectStandardOutput = true, UseShellExecute = false, CreateNoWindow = true };
            using (var p = Process.Start(psi)) { var o = p.StandardOutput.ReadToEnd().Trim(); p.WaitForExit(); return int.Parse(o); }
        }
        catch { return -1; }
    }

    public static int Main(string[] args)
    {
        var root = Environment.GetEnvironmentVariable("GT_RECORDER_DIR");
        if (string.IsNullOrEmpty(root)) { Console.Error.WriteLine("GT_RECORDER_DIR is not set"); return 2; }
        var logRoot = Path.Combine(root, "log");
        Directory.CreateDirectory(logRoot);
        int n = 1;
        while (Directory.Exists(Path.Combine(logRoot, n.ToString()))) n++;
        var dir = Path.Combine(logRoot, n.ToString());
        Directory.CreateDirectory(dir);

        var cwd = Directory.GetCurrentDirectory();
        int pi = Array.IndexOf(args, "-p");
        var prompt = pi >= 0 && pi + 1 < args.Length ? args[pi + 1] : "";

        // 記録：引数・cwd・作業フォルダのファイル・プロンプト・PID
        File.WriteAllText(Path.Combine(dir, "args.json"), "[" + string.Join(",", args.Select(Json)) + "]", new UTF8Encoding(false));
        File.WriteAllText(Path.Combine(dir, "prompt.txt"), prompt, new UTF8Encoding(false));
        var files = new List<string>();
        foreach (var f in Directory.GetFiles(cwd, "*", SearchOption.AllDirectories).OrderBy(x => x, StringComparer.Ordinal))
        {
            string hash;
            using (var sha = SHA256.Create()) using (var s = File.OpenRead(f)) hash = BitConverter.ToString(sha.ComputeHash(s)).Replace("-", "").ToLowerInvariant();
            files.Add("{\"name\":" + Json(f.Substring(cwd.Length).TrimStart('\\', '/')) + ",\"bytes\":" + new FileInfo(f).Length + ",\"sha256\":" + Json(hash) + "}");
        }
        var info = "{\"startedAt\":" + Json(DateTime.Now.ToString("o")) + ",\"cwd\":" + Json(cwd) + ",\"pid\":" + Process.GetCurrentProcess().Id + ",\"parentPid\":" + ParentPid() + ",\"files\":[" + string.Join(",", files) + "]}";
        File.WriteAllText(Path.Combine(dir, "info.json"), info, new UTF8Encoding(false));

        // 返す文と待ち時間
        var settingsPath = Path.Combine(root, "settings.json");
        var settings = File.Exists(settingsPath) ? File.ReadAllText(settingsPath, Encoding.UTF8) : "{}";
        int delay = Num(settings, "delaySec") ?? 0;
        int exitCode = 0;
        string responseFile = Str(settings, "default");
        string stderrText = null; // 規則の "stderr"：標準エラーに書く文（TC-AGT-24 の識別文字列。M-13）
        string label = null;      // 規則の "label"：用途の名前（証拠の整理用）
        foreach (Match rule in Regex.Matches(settings, "\\{[^{}]*\"contains\"[^{}]*\\}"))
        {
            var contains = Str(rule.Value, "contains");
            if (contains != null && prompt.Contains(contains))
            {
                responseFile = Str(rule.Value, "file") ?? responseFile;
                delay = Num(rule.Value, "delaySec") ?? delay;
                exitCode = Num(rule.Value, "exitCode") ?? 0;
                stderrText = Str(rule.Value, "stderr");
                label = Str(rule.Value, "label");
                break;
            }
        }
        File.WriteAllText(Path.Combine(dir, "response.json"), "{\"label\":" + Json(label) + ",\"file\":" + Json(responseFile) + ",\"delaySec\":" + delay + ",\"exitCode\":" + exitCode + ",\"stderr\":" + (stderrText != null ? "true" : "false") + "}", new UTF8Encoding(false));
        if (stderrText != null) { Console.Error.Write(stderrText); Console.Error.Flush(); }
        if (delay > 0) Thread.Sleep(delay * 1000);
        if (responseFile != null)
        {
            var path = Path.IsPathRooted(responseFile) ? responseFile : Path.Combine(root, responseFile);
            var bytes = File.ReadAllBytes(path);
            using (var o = Console.OpenStandardOutput()) o.Write(bytes, 0, bytes.Length);
        }
        File.WriteAllText(Path.Combine(dir, "finishedAt.txt"), DateTime.Now.ToString("o"), new UTF8Encoding(false));
        return exitCode;
    }
}
