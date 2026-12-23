using System;
using System.Collections.Generic;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace Relacja
{
    static class Program
    {
        // RELACJA_DATA pozwala trzymać dane w innym katalogu (np. na pendrivie obok programu)
        public static readonly string Data = Environment.GetEnvironmentVariable("RELACJA_DATA") is string d && d != "" ? Path.GetFullPath(d) : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Relacja");
        public static int ShowMsg;
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int RegisterWindowMessage(string s);
        [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, int m, IntPtr w, IntPtr l);

        public static byte[] Res(string name)
        {
            using (var s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name))
            { if (s == null) return null; var m = new MemoryStream(); s.CopyTo(m); return m.ToArray(); }
        }

        [STAThread]
        static void Main(string[] args)
        {
            AppDomain.CurrentDomain.AssemblyResolve += (o, e) => { var b = Res(new AssemblyName(e.Name).Name + ".dll"); return b == null ? null : Assembly.Load(b); };
            Application.EnableVisualStyles(); Application.SetCompatibleTextRenderingDefault(false);
            string key; using (var sha = SHA256.Create()) key = "Relacja_" + BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(Data.ToLowerInvariant())), 0, 8).Replace("-", "");
            ShowMsg = RegisterWindowMessage(key);
            using (var mutex = new Mutex(true, key, out bool first))
            {
                if (!first) { PostMessage((IntPtr)0xffff, ShowMsg, IntPtr.Zero, IntPtr.Zero); return; }
                try { Directory.CreateDirectory(Data); Start(); }
                catch (Exception ex) { MessageBox.Show("Nie udało się uruchomić programu.\n\n" + ex.Message, "Relacja", MessageBoxButtons.OK, MessageBoxIcon.Error); }
                GC.KeepAlive(mutex);
            }
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        static void Start()
        {
            var arch = RuntimeInformation.ProcessArchitecture == Architecture.Arm64 ? "arm64" : IntPtr.Size == 8 ? "x64" : "x86";
            var dir = Path.Combine(Data, "bin", arch); Directory.CreateDirectory(dir); var dll = Path.Combine(dir, "WebView2Loader.dll"); var bytes = Res(arch + ".WebView2Loader.dll");
            if (!File.Exists(dll) || !File.ReadAllBytes(dll).SequenceEqual(bytes)) File.WriteAllBytes(dll, bytes);
            CoreWebView2Environment.SetLoaderDllFolderPath(dir);
            string v = null; try { v = CoreWebView2Environment.GetAvailableBrowserVersionString(); } catch (WebView2RuntimeNotFoundException) { }
            if (v == null) { MessageBox.Show("Brakuje składnika Microsoft Edge WebView2 Runtime.\n\nPobierz go z https://go.microsoft.com/fwlink/p/?LinkId=2124703, zainstaluj i uruchom program ponownie.", "Relacja", MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            Application.Run(new Main());
        }
    }

    class Main : Form
    {
        const string Url = "https://relacja.local/";
        readonly WebView2 web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.FromArgb(12, 26, 41) };
        readonly JavaScriptSerializer js = new JavaScriptSerializer { MaxJsonLength = int.MaxValue };
        readonly string state = Path.Combine(Program.Data, "state.json"), win = Path.Combine(Program.Data, "window.txt");
        bool ready, closing;
        [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int a, ref int v, int s);

        public Main()
        {
            Text = "Relacja"; BackColor = Color.FromArgb(12, 26, 41); Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location); AutoScaleMode = AutoScaleMode.Dpi; MinimumSize = new Size(720, 480);
            var wa = Screen.PrimaryScreen.WorkingArea; StartPosition = FormStartPosition.Manual; var size = new Size(Math.Min(wa.Width, Math.Max(1100, wa.Width * 85 / 100)), Math.Min(wa.Height, Math.Max(700, wa.Height * 88 / 100))); Bounds = new Rectangle(wa.X + (wa.Width - size.Width) / 2, wa.Y + (wa.Height - size.Height) / 2, size.Width, size.Height);
            try { var p = File.ReadAllText(win).Split(',').Select(int.Parse).ToArray(); var r = new Rectangle(p[0], p[1], p[2], p[3]); if (Screen.AllScreens.Any(s => { var i = Rectangle.Intersect(s.WorkingArea, r); return i.Width > 200 && i.Height > 100; })) Bounds = r; if (p[4] == 1) WindowState = FormWindowState.Maximized; } catch { }
            Controls.Add(web); Load += async (o, e) => { try { await Init(); } catch (Exception ex) { MessageBox.Show(this, "Nie udało się otworzyć okna programu.\n\n" + ex.Message, "Relacja", MessageBoxButtons.OK, MessageBoxIcon.Error); closing = true; Close(); } };
        }
        protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); int on = 1, col = 0x00291A0C, tx = 0x00F1E8DE; DwmSetWindowAttribute(Handle, 20, ref on, 4); DwmSetWindowAttribute(Handle, 35, ref col, 4); DwmSetWindowAttribute(Handle, 36, ref tx, 4); }
        protected override void WndProc(ref Message m) { if (m.Msg == Program.ShowMsg && Program.ShowMsg != 0) { if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); } base.WndProc(ref m); }

        async System.Threading.Tasks.Task Init()
        {
            var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Data, "WebView2")); await web.EnsureCoreWebView2Async(env); var c = web.CoreWebView2;
            var s = c.Settings; s.AreDevToolsEnabled = false; s.AreDefaultContextMenusEnabled = true; s.IsStatusBarEnabled = false; s.AreBrowserAcceleratorKeysEnabled = false; s.IsZoomControlEnabled = false; s.IsPasswordAutosaveEnabled = false; s.IsGeneralAutofillEnabled = false;
            byte[] html; using (var z = new GZipStream(new MemoryStream(Program.Res("index.html.gz")), CompressionMode.Decompress)) { var m = new MemoryStream(); z.CopyTo(m); html = m.ToArray(); }
            c.AddWebResourceRequestedFilter(Url + "*", CoreWebView2WebResourceContext.All);
            c.WebResourceRequested += (o, e) => { var ok = new Uri(e.Request.Uri).AbsolutePath == "/"; e.Response = env.CreateWebResourceResponse(new MemoryStream(ok ? html : new byte[0]), ok ? 200 : 404, ok ? "OK" : "Not Found", "Content-Type: text/html; charset=utf-8\r\nContent-Security-Policy: default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; font-src data:; img-src data: blob:"); };
            c.NavigationStarting += (o, e) => { if (!e.Uri.StartsWith(Url, StringComparison.OrdinalIgnoreCase)) e.Cancel = true; };
            c.NewWindowRequested += (o, e) => e.Handled = true;
            c.ProcessFailed += (o, e) => { if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) BeginInvoke((Action)(() => c.Reload())); };
            c.WebMessageReceived += (o, e) => { var t = e.WebMessageAsJson; BeginInvoke((Action)(() => Handle1(t))); };
            c.Navigate(Url); web.Focus();
        }

        void Reply(object o) { web.CoreWebView2.PostWebMessageAsJson(js.Serialize(o)); }
        static string Get(Dictionary<string, object> m, string k) { return m.TryGetValue(k, out var v) ? v as string : null; }
        static void WriteSafe(string path, byte[] b) { var t = path + ".tmp"; File.WriteAllBytes(t, b); if (File.Exists(path)) File.Replace(t, path, null); else File.Move(t, path); }

        void Handle1(string json)
        {
            var m = js.Deserialize<Dictionary<string, object>>(json); var id = Convert.ToInt32(m["id"]);
            switch (Get(m, "cmd"))
            {
                case "load":
                    string text = null; try { if (File.Exists(state)) text = File.ReadAllText(state, Encoding.UTF8); } catch { }
                    if (text != null) try { js.DeserializeObject(text); File.Copy(state, state + ".bak", true); } catch { text = null; try { File.Copy(state, state + ".uszkodzony", true); text = File.ReadAllText(state + ".bak", Encoding.UTF8); } catch { } }
                    ready = true; Reply(new { id, text }); break;
                case "store": try { WriteSafe(state, new UTF8Encoding(false).GetBytes(Get(m, "text"))); } catch (Exception ex) { Text = "Relacja (nie można zapisać danych: " + ex.Message + ")"; } break;
                case "flushed": closing = true; Close(); break;
                case "open":
                    using (var d = new OpenFileDialog { Filter = "Skrypty SQL|*.sql;*.ddl;*.txt|Wszystkie pliki|*.*", Multiselect = true, Title = "Otwórz skrypt SQL" })
                    {
                        if (d.ShowDialog(this) != DialogResult.OK) { Reply(new { id }); break; }
                        try { Reply(new { id, files = d.FileNames.Select(f => new { path = f, text = ReadText(f) }).ToArray() }); } catch (Exception ex) { Reply(new { id, error = ex.Message }); }
                    }
                    break;
                case "save":
                    var path = Get(m, "path"); var name = string.Concat((Get(m, "name") ?? "baza.sql").Select(ch => Path.GetInvalidFileNameChars().Contains(ch) ? '_' : ch)); var ext = Path.GetExtension(name).TrimStart('.');
                    if (string.IsNullOrEmpty(path) || !File.Exists(path))
                        using (var d = new SaveFileDialog { FileName = name, DefaultExt = ext, Filter = ext.ToUpperInvariant() + "|*." + ext + "|Wszystkie pliki|*.*", OverwritePrompt = true, Title = "Zapisz" }) { if (d.ShowDialog(this) != DialogResult.OK) { Reply(new { id }); break; } path = d.FileName; }
                    try { var data = Get(m, "data"); var b64 = m.TryGetValue("b64", out var b) && b is bool x && x; File.WriteAllBytes(path, b64 ? Convert.FromBase64String(data) : new UTF8Encoding(false).GetBytes(data)); Reply(new { id, path }); } catch (Exception ex) { Reply(new { id, error = ex.Message }); }
                    break;
            }
        }
        static string ReadText(string f)
        {
            if (new FileInfo(f).Length > 20_000_000) throw new IOException("plik ma ponad 20 MB"); var b = File.ReadAllBytes(f);
            if (b.Length > 1 && b[0] == 0xFF && b[1] == 0xFE) return Encoding.Unicode.GetString(b, 2, b.Length - 2); if (b.Length > 1 && b[0] == 0xFE && b[1] == 0xFF) return Encoding.BigEndianUnicode.GetString(b, 2, b.Length - 2);
            try { return new UTF8Encoding(false, true).GetString(b); } catch (DecoderFallbackException) { return Encoding.GetEncoding(1250).GetString(b); }
        }
        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            try { var r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; File.WriteAllText(win, $"{r.X},{r.Y},{r.Width},{r.Height},{(WindowState == FormWindowState.Maximized ? 1 : 0)}"); } catch { }
            if (!closing && ready && web.CoreWebView2 != null)
            { // dopisz ostatnie zmiany przed zamknięciem
                e.Cancel = true; Reply(new { cmd = "flush" }); var t = new System.Windows.Forms.Timer { Interval = 1500 }; t.Tick += (o, a) => { t.Stop(); closing = true; Close(); }; t.Start();
            }
            base.OnFormClosing(e);
        }
    }
}
