// 桌面EXE启动入口：启动E盘内完整工作台，避免单独复制Electron主程序后丢失依赖。
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Text.RegularExpressions;
using System.Windows.Forms;
[assembly: AssemblyTitle("云映工作台")]
[assembly: AssemblyProduct("云映工作台")]
[assembly: AssemblyDescription("__APP_VERSION__ 桌面启动入口")]
[assembly: AssemblyVersion("__ASSEMBLY_VERSION__")]
[assembly: AssemblyFileVersion("__ASSEMBLY_VERSION__")]
internal static class ZhuomianQidong
{
    private const string Target = __TARGET_LITERAL__;
    private const string Version = "__APP_VERSION__";
    [STAThread]
    private static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--verify")
        {
            string manifest = Path.Combine(Path.GetDirectoryName(Target), "resources", "app", "package.json");
            return File.Exists(Target) && File.Exists(manifest) &&
                Regex.IsMatch(File.ReadAllText(manifest), "\"version\"\\s*:\\s*\"" + Regex.Escape(Version) + "\"") ? 0 : 2;
        }
        try
        {
            if (!File.Exists(Target)) throw new FileNotFoundException("未找到工作台，请保留E盘的完整项目目录。", Target);
            Process.Start(new ProcessStartInfo { FileName = Target, WorkingDirectory = Path.GetDirectoryName(Target), UseShellExecute = true });
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show(error.Message, "云映工作台启动失败", MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 1;
        }
    }
}
