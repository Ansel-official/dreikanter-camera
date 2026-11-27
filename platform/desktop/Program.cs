using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DreikanterCamera
{
    internal static class Program
    {
        [DllImport("user32.dll")]
        private static extern bool SetProcessDPIAware();

        internal static string ResolveDataDir()
        {
            string local = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "Dreikanter Camera", "webview2");
            string temp = Path.Combine(Path.GetTempPath(), "Dreikanter Camera", "webview2");
            string portable = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "data", "webview2");
            foreach (string candidate in new[] { portable, local, temp })
            {
                try
                {
                    Directory.CreateDirectory(candidate);
                    string probe = Path.Combine(candidate, ".write-test");
                    File.WriteAllText(probe, "ok");
                    File.Delete(probe);
                    return candidate;
                }
                catch { }
            }
            return portable;
        }

        internal static void LogError(Exception ex)
        {
            if (ex == null) return;
            string[] candidates = {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "Dreikanter Camera", "crash.log"),
                Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "crash.log"),
                Path.Combine(Path.GetTempPath(), "dreikanter-camera-crash.log")
            };
            foreach (string file in candidates)
            {
                try
                {
                    Directory.CreateDirectory(Path.GetDirectoryName(file));
                    File.AppendAllText(file, DateTime.Now.ToString("s") + "\r\n" + ex + "\r\n\r\n");
                    return;
                }
                catch { }
            }
        }

        [STAThread]
        private static void Main(string[] args)
        {
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
            Application.ThreadException += (s, e) => LogError(e.Exception);
            AppDomain.CurrentDomain.UnhandledException += (s, e) => LogError(e.ExceptionObject as Exception);
            try
            {
                try { SetProcessDPIAware(); } catch { }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainForm(args));
            }
            catch (Exception ex)
            {
                LogError(ex);
                MessageBox.Show(
                    "Dreikanter Camera 无法启动。\n\n" + ex.Message,
                    "Dreikanter Camera", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }
    }

    internal sealed class MainForm : Form
    {
        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        private readonly WebView2 _web;
        private readonly string _webRoot;
        private readonly string _dataDir;

        public MainForm(string[] args)
        {
            Text = "Dreikanter Camera";
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(1440, 900);
            MinimumSize = new Size(920, 620);
            BackColor = Color.FromArgb(12, 13, 12);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            _webRoot = ResolveWebRoot(args);
            _dataDir = Program.ResolveDataDir();

            _web = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(12, 13, 12)
            };
            Controls.Add(_web);
            Load += OnLoaded;
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int dark = 1;
                DwmSetWindowAttribute(Handle, 20, ref dark, sizeof(int)); // Windows 10 2004+
                DwmSetWindowAttribute(Handle, 19, ref dark, sizeof(int)); // older Windows 10
            }
            catch { }
        }

        private static string ResolveWebRoot(string[] args)
        {
            if (args != null && args.Length > 0 && Directory.Exists(args[0]) &&
                File.Exists(Path.Combine(args[0], "index.html")))
                return Path.GetFullPath(args[0]);

            string baseDir = AppDomain.CurrentDomain.BaseDirectory;
            string appDir = Path.Combine(baseDir, "app");
            if (File.Exists(Path.Combine(appDir, "index.html"))) return appDir;
            return baseDir;
        }

        private async void OnLoaded(object sender, EventArgs e)
        {
            try
            {
                Directory.CreateDirectory(_dataDir);
                var env = await CoreWebView2Environment.CreateAsync(null, _dataDir);
                await _web.EnsureCoreWebView2Async(env);
                var core = _web.CoreWebView2;

                // Local files behave like a normal secure web origin, which keeps
                // IndexedDB, camera permissions and service workers predictable.
                core.SetVirtualHostNameToFolderMapping(
                    "app.local", _webRoot, CoreWebView2HostResourceAccessKind.Allow);

                core.Settings.AreDefaultContextMenusEnabled = false;
                core.Settings.IsStatusBarEnabled = false;
                core.Settings.AreBrowserAcceleratorKeysEnabled = true;
                core.Settings.IsZoomControlEnabled = true;
                core.Settings.AreDevToolsEnabled = false;

                core.NewWindowRequested += (s2, ev) =>
                {
                    ev.Handled = true;
                    OpenExternal(ev.Uri);
                };
                core.NavigationStarting += (s2, ev) =>
                {
                    if (ev.Uri.StartsWith("https://app.local", StringComparison.OrdinalIgnoreCase))
                        return;
                    if (ev.Uri.StartsWith("http://", StringComparison.OrdinalIgnoreCase) ||
                        ev.Uri.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ||
                        ev.Uri.StartsWith("mailto:", StringComparison.OrdinalIgnoreCase))
                    {
                        ev.Cancel = true;
                        OpenExternal(ev.Uri);
                    }
                };
                core.DownloadStarting += OnDownloadStarting;

                core.Navigate("https://app.local/index.html");
            }
            catch (Exception ex)
            {
                Program.LogError(ex);
                MessageBox.Show(
                    "无法启动 WebView2 运行时。\n\n" +
                    "Windows 10/11 通常自带 WebView2。若缺失，请安装 Microsoft Edge WebView2 Runtime：\n" +
                    "https://go.microsoft.com/fwlink/p/?LinkId=2124703\n\n" +
                    "错误日志：%LOCALAPPDATA%\\Dreikanter Camera\\crash.log\n\n" +
                    ex.Message,
                    "Dreikanter Camera", MessageBoxButtons.OK, MessageBoxIcon.Error);
                Close();
            }
        }

        private void OnDownloadStarting(object sender, CoreWebView2DownloadStartingEventArgs e)
        {
            try
            {
                string suggested = Path.GetFileName(e.ResultFilePath);
                if (string.IsNullOrWhiteSpace(suggested)) suggested = "Dreikanter-export.jpg";

                using (var dialog = new SaveFileDialog())
                {
                    dialog.Title = "保存 Dreikanter 导出";
                    dialog.FileName = suggested;
                    dialog.Filter = "图片和查找表|*.jpg;*.jpeg;*.png;*.webp;*.cube;*.json|所有文件|*.*";
                    dialog.RestoreDirectory = true;
                    if (dialog.ShowDialog(this) == DialogResult.OK)
                    {
                        e.ResultFilePath = dialog.FileName;
                        e.Handled = true;
                    }
                    else
                    {
                        e.Cancel = true;
                        e.Handled = true;
                    }
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("无法选择保存位置：" + ex.Message, "Dreikanter Camera",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
                e.Cancel = true;
                e.Handled = true;
            }
        }

        private static void OpenExternal(string uri)
        {
            try
            {
                Process.Start(new ProcessStartInfo(uri) { UseShellExecute = true });
            }
            catch { }
        }
    }
}
