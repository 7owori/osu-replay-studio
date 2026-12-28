using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace OsuReplayStudioUninstaller
{
    internal static class Program
    {
        [DllImport("shell32.dll")]
        private static extern void SHChangeNotify(uint wEventId, uint uFlags, IntPtr dwItem1, IntPtr dwItem2);

        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            bool silent = args != null && Array.Exists(args, a => string.Equals(a, "/S", StringComparison.OrdinalIgnoreCase));
            if (!silent)
            {
                var res = MessageBox.Show(
                    "Удалить osu! Studio и его ярлыки с этого компьютера?",
                    "Удаление osu! Studio",
                    MessageBoxButtons.YesNo,
                    MessageBoxIcon.Question
                );
                if (res != DialogResult.Yes) return;
            }

            try
            {
                foreach (var name in new[] { "OsuReplayStudio", "o!rdr Local Studio", "danser-cli" })
                {
                    foreach (var p in Process.GetProcessesByName(name))
                    {
                        try { p.CloseMainWindow(); if (!p.WaitForExit(1500)) p.Kill(); } catch { }
                    }
                }
                Thread.Sleep(350);

                // Remove shortcuts
                TryDelete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "osu! Studio.lnk"));
                TryDelete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "osu! Studio.lnk"));
                TryDelete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "o!rdr Local Studio.lnk"));
                TryDelete(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "o!rdr Local Studio.lnk"));

                // Remove registry registrations
                TryDeleteTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\OsuReplayStudio");
                TryDeleteTree(@"Software\Microsoft\Windows\CurrentVersion\App Paths\OsuReplayStudio.exe");

                SHChangeNotify(0x08000000, 0x0000, IntPtr.Zero, IntPtr.Zero);

                // Schedule cleanup of installation directory
                var dir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
                if (Directory.Exists(dir) && dir.IndexOf("OsuReplayStudio", StringComparison.OrdinalIgnoreCase) >= 0)
                {
                    var psi = new ProcessStartInfo("cmd.exe", "/c timeout /t 2 /nobreak >nul & rd /s /q \"" + dir + "\"")
                    {
                        WindowStyle = ProcessWindowStyle.Hidden,
                        CreateNoWindow = true,
                        UseShellExecute = false
                    };
                    Process.Start(psi);
                }

                if (!silent)
                {
                    MessageBox.Show(
                        "osu! Studio полностью удалён.",
                        "Удаление osu! Studio",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information
                    );
                }
            }
            catch (Exception ex)
            {
                if (!silent)
                    MessageBox.Show("Ошибка при удалении:\n" + ex.Message, "o!rdr Local Studio", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static void TryDelete(string path)
        {
            try { if (File.Exists(path)) File.Delete(path); } catch { }
        }

        private static void TryDeleteTree(string subkey)
        {
            try { Registry.CurrentUser.DeleteSubKeyTree(subkey, false); } catch { }
        }
    }
}
