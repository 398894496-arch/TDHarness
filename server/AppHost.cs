using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Security;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("TDHarness")]
[assembly: AssemblyDescription("TDHarness company desk")]
[assembly: AssemblyCompany("TDHarness")]
[assembly: AssemblyProduct("TDHarness")]
[assembly: AssemblyVersion("1.0.0.0")]
[assembly: AssemblyFileVersion("1.0.0.0")]

internal static class AppHost
{
    internal const int DeskPort = 17803;
    internal const string ShareDrive = "Z:";

    // 桌面只留一个 TDHarness 图标：用户自己的桌面上的 .lnk。旧安装器在每个桌面（含公用桌面、OneDrive 桌面）
    // 都写了 .lnk + .url，员工看到 4 个。公用桌面删不掉（没管理员权限）就算了，不影响启动。
    internal static void TidyExtraShortcuts()
    {
        try
        {
            var keep = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
            if (string.IsNullOrEmpty(keep)) return;
            var keepLnk = Path.Combine(keep, "TDHarness.lnk");
            if (!File.Exists(keepLnk)) return;
            var dirs = new System.Collections.Generic.List<string>();
            Action<string> add = delegate(string p)
            {
                if (string.IsNullOrEmpty(p)) return;
                try { p = Path.GetFullPath(p); } catch { return; }
                foreach (var x in dirs) if (string.Equals(x, p, StringComparison.OrdinalIgnoreCase)) return;
                dirs.Add(p);
            };
            add(Environment.GetFolderPath(Environment.SpecialFolder.Desktop));
            add(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Desktop"));
            try { add(Environment.GetFolderPath(Environment.SpecialFolder.CommonDesktopDirectory)); } catch { }
            try
            {
                foreach (var d in Directory.GetDirectories(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "OneDrive*"))
                    add(Path.Combine(d, "Desktop"));
            }
            catch { }
            var keepFull = Path.GetFullPath(keep);
            foreach (var dir in dirs)
            {
                if (string.Equals(dir, keepFull, StringComparison.OrdinalIgnoreCase)) continue;
                foreach (var name in new[] { "TDHarness.lnk", "TDHarness.url" })
                {
                    try { var f = Path.Combine(dir, name); if (File.Exists(f)) File.Delete(f); } catch { }
                }
            }
            try { var u = Path.Combine(keep, "TDHarness.url"); if (File.Exists(u)) File.Delete(u); } catch { }
            var menu = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.StartMenu), "Programs");
            if (File.Exists(Path.Combine(menu, "TDHarness.lnk")))
            {
                try { var u = Path.Combine(menu, "TDHarness.url"); if (File.Exists(u)) File.Delete(u); } catch { }
            }
        }
        catch { }
    }

    // company-one-window-v1 (2026-11-21, 小潘: his desktop showed 「重新连接中」 after TDH was opened again while it was
    // already open): a second start killed the first one's desk (StopDeskNode) and both fought over the seat. One TDH per
    // Windows user: a second start brings the open window to the front and quits; a relaunch (update) waits for the old.
    private static Mutex _one;

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [System.Runtime.InteropServices.DllImport("user32.dll")]
    private static extern bool SetForegroundWindow(IntPtr hWnd);

    private static bool OneWindow(string[] argv)
    {
        bool fresh;
        try { _one = new Mutex(true, "Local\\TDHarness-company-desk", out fresh); }
        catch { return true; }
        if (fresh) return true;
        if (Array.IndexOf(argv, "--relaunch") > 0)
        {
            try { if (_one.WaitOne(20000)) return true; }
            catch (AbandonedMutexException) { return true; }
        }
        var me = Process.GetCurrentProcess();
        foreach (var p in Process.GetProcessesByName(me.ProcessName))
        {
            try
            {
                if (p.Id == me.Id || p.MainWindowHandle == IntPtr.Zero) continue;
                ShowWindow(p.MainWindowHandle, 9);
                SetForegroundWindow(p.MainWindowHandle);
                Log("one-window front " + p.Id);
                return false;
            }
            catch { }
        }
        Log("one-window no-window");
        MessageBox.Show("TDH 已经打开了。看不到窗口的话，在任务栏里点 TDH；还是找不到，就重启电脑再打开。", "TDHarness");
        return false;
    }

    [STAThread]
    private static int Main()
    {
        var argv = Environment.GetCommandLineArgs();
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        if (!OneWindow(argv)) return 0;
        try
        {
            ServicePointManager.ServerCertificateValidationCallback = delegate { return true; };
            try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; }
            catch { }
            // company-compat-v1：连公司服务器一律直连，不走 Clash 一类代理的「系统代理」。
            DeskPrereq.DirectToSite();
            TidyExtraShortcuts();
            Application.Run(new ShellForm());
            return 0;
        }
        catch (Exception ex)
        {
            MessageBox.Show(ex.Message, "TDHarness");
            return 1;
        }
    }

    internal static string Root
    {
        get { return Path.GetDirectoryName(Application.ExecutablePath); }
    }

    // Setup 1.0.11 replaced node.exe with a wrapper that set NODE_OPTIONS
    // --require (quoted). That made `node desk-lease.js acquire` exit
    // non-zero and the login line only showed desk-lease-acquire.
    // Prefer the real binary if the wrap is still on disk.
    internal static string NodeBin()
    {
        var real = Path.Combine(Root, "node", "node-real.exe");
        if (File.Exists(real)) return real;
        return Path.Combine(Root, "node", "node.exe");
    }

    internal static void ClearChildNodeOptions(ProcessStartInfo psi)
    {
        try { psi.EnvironmentVariables.Remove("NODE_OPTIONS"); }
        catch
        {
            try { psi.EnvironmentVariables["NODE_OPTIONS"] = ""; }
            catch { }
        }
    }

    internal static string DeskHome
    {
        get
        {
            var overrideHome = Environment.GetEnvironmentVariable("DSH_DESK_HOME");
            if (!string.IsNullOrEmpty(overrideHome)) return overrideHome;
            return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), (".dsh-company-rc" + "8"), "desk-home");
        }
    }

    internal static string DeskNavigateUrl()
    {
        var bare = "http://127.0.0.1:" + DeskPort;
        var log = Path.Combine(DeskHome, "web-runtime.out");
        try
        {
            if (!File.Exists(log)) return bare;
            var lines = File.ReadAllLines(log);
            for (var i = lines.Length - 1; i >= 0; i--)
            {
                var s = lines[i];
                if (s == null || s.IndexOf("dsh web: http://127.0.0.1:") != 0) continue;
                var rest = s.Substring("dsh web: ".Length);
                var sp = rest.IndexOf(' ');
                var first = sp < 0 ? rest : rest.Substring(0, sp);
                if (first.IndexOf("http://127.0.0.1:") == 0) return first;
            }
        }
        catch { }
        return bare;
    }

    // 0.1.2 prints the token after listen. Kernel skip lets bare loopback in;
    // still wait so WebView2 can use the printed URL when it is already there.
    // The desk's own pages: this machine's loopback on the desk port.
    internal static bool IsDeskUrl(string uri)
    {
        if (string.IsNullOrEmpty(uri)) return false;
        if (uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return true;
        Uri u;
        if (!Uri.TryCreate(uri, UriKind.Absolute, out u)) return false;
        if (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps) return false;
        var host = u.Host.ToLowerInvariant();
        return (host == "127.0.0.1" || host == "localhost") && u.Port == DeskPort;
    }

    // company-chat-voice-v1: the chat page as this machine's relay serves it (chat-relay.js: 127.0.0.1, 17811-17814).
    internal static bool IsLocalChatUrl(string uri)
    {
        Uri u;
        if (string.IsNullOrEmpty(uri) || !Uri.TryCreate(uri, UriKind.Absolute, out u)) return false;
        if (u.Scheme != Uri.UriSchemeHttp) return false;
        var host = u.Host.ToLowerInvariant();
        return (host == "127.0.0.1" || host == "localhost") && u.Port >= 17811 && u.Port <= 17814;
    }

    // Web and mail links go to the system's default browser; anything else is
    // dropped (and logged) rather than handed to the shell.
    internal static void OpenOutside(string uri, string why)
    {
        Uri u;
        if (!Uri.TryCreate(uri ?? "", UriKind.Absolute, out u) ||
            (u.Scheme != Uri.UriSchemeHttp && u.Scheme != Uri.UriSchemeHttps && u.Scheme != Uri.UriSchemeMailto))
        {
            Log("open-outside-refused " + why + " " + (u != null ? u.Scheme : "bad-uri"));
            return;
        }
        try
        {
            var psi = new ProcessStartInfo(u.AbsoluteUri);
            psi.UseShellExecute = true;
            Process.Start(psi);
            Log("open-outside " + why + " " + u.Host);
        }
        catch (Exception ex) { Log("open-outside-failed " + ex.Message); }
    }

    internal static string WaitDeskNavigateUrl(int timeoutMs)
    {
        var deadline = Environment.TickCount + Math.Max(0, timeoutMs);
        var url = DeskNavigateUrl();
        // This host never writes web-runtime.out (StartDesk drains the kernel's
        // output only when it exits), so the tokened URL cannot appear. Waiting
        // for it held a blank window for the whole timeout on every open.
        if (!File.Exists(Path.Combine(DeskHome, "web-runtime.out")))
        {
            Log("desk-nav bare");
            return url;
        }
        while (url.IndexOf("?token=") < 0 && unchecked(deadline - Environment.TickCount) > 0)
        {
            Thread.Sleep(200);
            url = DeskNavigateUrl();
        }
        Log("desk-nav " + (url.IndexOf("?token=") >= 0 ? "token" : "bare"));
        return url;
    }

    internal static void CopyTree(string src, string dst)
    {
        Directory.CreateDirectory(dst);
        foreach (var dir in Directory.GetDirectories(src))
            CopyTree(dir, Path.Combine(dst, Path.GetFileName(dir)));
        foreach (var file in Directory.GetFiles(src))
        {
            var target = Path.Combine(dst, Path.GetFileName(file));
            Directory.CreateDirectory(Path.GetDirectoryName(target));
            File.Copy(file, target, true);
        }
    }

    internal static string SyncDeskHome()
    {
        var src = Path.Combine(Root, "home");
        var dest = DeskHome;
        Directory.CreateDirectory(Path.Combine(dest, "profiles", "web"));
        Directory.CreateDirectory(Path.Combine(dest, "work"));
        foreach (var name in new[] { "ext-bridge-token" })
        {
            var from = Path.Combine(src, name);
            var to = Path.Combine(dest, name);
            if (Directory.Exists(from) && !Directory.Exists(to) && !File.Exists(to))
            {
                CopyTree(from, to);
                Log("desk-home-migrate " + name);
            }
            else if (File.Exists(from) && !File.Exists(to))
            {
                File.Copy(from, to, false);
                Log("desk-home-migrate " + name);
            }
        }
        var settings = Path.Combine(src, "settings.yaml");
        if (File.Exists(settings)) File.Copy(settings, Path.Combine(dest, "settings.yaml"), true);
        var ov = Path.Combine(src, "profiles", "web", "overlay.yml");
        if (File.Exists(ov)) File.Copy(ov, Path.Combine(dest, "profiles", "web", "overlay.yml"), true);
        var pkg = Path.Combine(src, "profiles", "web", "package.json");
        if (File.Exists(pkg)) File.Copy(pkg, Path.Combine(dest, "profiles", "web", "package.json"), true);
        var nmSrc = Path.Combine(src, "profiles", "web", "node_modules");
        var nmDst = Path.Combine(dest, "profiles", "web", "node_modules");
        if (Directory.Exists(nmSrc))
        {
            if (PortUp() && Directory.Exists(nmDst))
            {
                Log("desk-home-nm-skip desk-up");
            }
            else
            {
                if (Directory.Exists(nmDst))
                {
                    try { Directory.Delete(nmDst, true); }
                    catch { }
                }
                CopyTree(nmSrc, nmDst);
            }
        }
        Log("desk-home-sync " + dest);
        return dest;
    }

    internal static void Log(string line)
    {
        try
        {
            var home = DeskHome;
            Directory.CreateDirectory(home);
            File.AppendAllText(Path.Combine(home, "app-start.log"), DateTime.Now.ToString("o") + " " + line + "\r\n");
        }
        catch
        {
            try
            {
                var home = Path.Combine(Root, "home");
                Directory.CreateDirectory(home);
                File.AppendAllText(Path.Combine(home, "app-start.log"), DateTime.Now.ToString("o") + " " + line + "\r\n");
            }
            catch { }
        }
    }

    internal static bool PortUp()
    {
        try
        {
            using (var c = new TcpClient())
            {
                var ar = c.BeginConnect("127.0.0.1", DeskPort, null, null);
                return ar.AsyncWaitHandle.WaitOne(400) && c.Connected;
            }
        }
        catch { return false; }
    }

    internal static string JsonField(string json, string key)
    {
        if (string.IsNullOrEmpty(json) || string.IsNullOrEmpty(key)) return "";
        var needle = "\"" + key + "\"";
        var i = json.IndexOf(needle);
        if (i < 0) return "";
        i = json.IndexOf(':', i + needle.Length);
        if (i < 0) return "";
        var p = i + 1;
        while (p < json.Length && char.IsWhiteSpace(json[p])) p++;
        if (p >= json.Length) return "";
        if (json[p] == '"')
        {
            p++;
            var sb = new StringBuilder();
            while (p < json.Length)
            {
                var ch = json[p++];
                if (ch == '\\' && p < json.Length)
                {
                    sb.Append(json[p++]);
                    continue;
                }
                if (ch == '"') break;
                sb.Append(ch);
            }
            return sb.ToString();
        }
        var q = p;
        while (q < json.Length && json[q] != ',' && json[q] != '}' && json[q] != ']') q++;
        return json.Substring(p, q - p).Trim();
    }

    internal static string JsonEscape(string s)
    {
        if (s == null) return "";
        return s.Replace("\\", "\\\\").Replace("\"", "\\\"");
    }

    internal static string ToSharePath(string companyPath)
    {
        if (string.IsNullOrEmpty(companyPath)) return "";
        var n = companyPath.Replace('\\', '/');
        if (n.StartsWith("Z:", StringComparison.OrdinalIgnoreCase))
        {
            var rest = n.Substring(2).TrimStart('/');
            if (rest.Length == 0) return Site.ShareUnc;
            return Site.ShareUnc + "\\" + rest.Replace('/', '\\');
        }
        var fwd = Site.ShareUncFwd;
        if (n.StartsWith(fwd, StringComparison.OrdinalIgnoreCase))
        {
            var rest = n.Substring(fwd.Length).TrimStart('/');
            if (rest.Length == 0) return Site.ShareUnc;
            return Site.ShareUnc + "\\" + rest.Replace('/', '\\');
        }
        var prefix = Site.CompanyPath;
        if (n.StartsWith(prefix, StringComparison.OrdinalIgnoreCase))
        {
            var rest = n.Substring(prefix.Length).TrimStart('/');
            if (rest.Length == 0) return Site.ShareUnc;
            return Site.ShareUnc + "\\" + rest.Replace('/', '\\');
        }
        return "";
    }

    // Same box as the share: use the local drive. Loopback UNC is the
    // path that made first-open wait on SMB and left the workspace picker empty.
    internal static string ChairPath(string companyPath)
    {
        if (string.IsNullOrEmpty(companyPath)) return "";
        var n = companyPath.Replace('/', Path.DirectorySeparatorChar);
        try
        {
            if (Directory.Exists(n)) return Path.GetFullPath(n);
        }
        catch { }
        var prefix = Site.CompanyPath;
        if (!string.IsNullOrEmpty(prefix))
        {
            var localPrefix = prefix.Replace('/', Path.DirectorySeparatorChar).TrimEnd(Path.DirectorySeparatorChar);
            if (n.StartsWith(localPrefix, StringComparison.OrdinalIgnoreCase))
            {
                try
                {
                    if (Directory.Exists(n)) return Path.GetFullPath(n);
                }
                catch { }
            }
        }
        return ToSharePath(companyPath);
    }

    internal static void EnsureShare(string smbUser, string smbPass)
    {
        for (var i = 0; i < 15; i++)
        {
            if (TcpUp(Site.Host, 445, 800)) break;
            Application.DoEvents();
            System.Threading.Thread.Sleep(1000);
        }
        var user = smbUser;
        if (!string.IsNullOrEmpty(user) && user.IndexOf('\\') < 0) user = Site.Host + "\\" + user;
        var pass = smbPass;
        if (string.IsNullOrEmpty(pass))
        {
            var passFile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".dsh-company", ".smb-dshshare");
            if (File.Exists(passFile))
            {
                pass = File.ReadAllText(passFile).Trim();
                var nl = pass.IndexOf('\n');
                if (nl >= 0) pass = pass.Substring(0, nl).Trim();
                if (string.IsNullOrEmpty(user)) user = Site.Host + "\\" + Site.SmbUserFallback;
            }
        }
        var r = ShareMount.Mount(Site.ShareUnc, user, pass, ShareDrive, Log);
        LastShareError = r.Rc == 0 ? 0 : (r.SysErr != 0 ? r.SysErr : -1);
        if (Directory.Exists(Site.ShareUnc))
        {
            // net use 没成功但根目录能开：还是别的账号的旧连接，个人目录要看那个账号有没有权限。
            Log(r.Rc == 0 ? "share-ok unc" : "share-ok old-connection err=" + LastShareError);
            return;
        }
        throw new Exception("company-disk-not-mounted" + (r.SysErr > 0 ? " net-" + r.SysErr : ""));
    }

    // 最近一次挂盘时 net use 的结果：0 成功，系统错误号，或 -1（失败但没报错号）。
    internal static int LastShareError;

    // 挂盘没用上自己的账号时，给「打不开个人目录 / 公司盘」补一句员工能照做的话。
    internal static string WithShareHint(string message)
    {
        if (string.IsNullOrEmpty(message)) return message;
        if (message.IndexOf("workspace-missing", StringComparison.Ordinal) < 0
            && message.IndexOf("disk-not-mounted", StringComparison.Ordinal) < 0)
            return message;
        if (LastShareError == ShareMount.ErrOtherCredentials)
            return message + "（这台电脑还用旧账号连着公司盘：关掉打开公司盘的窗口，注销 Windows 再登录）";
        if (LastShareError > 0)
            return message + "（挂公司盘失败 net-" + LastShareError + "）";
        return message;
    }

    private static bool TcpUp(string host, int port, int ms)
    {
        try
        {
            using (var c = new TcpClient())
            {
                var ar = c.BeginConnect(host, port, null, null);
                return ar.AsyncWaitHandle.WaitOne(ms) && c.Connected;
            }
        }
        catch { return false; }
    }

    internal static LoginHit CheckLogin(string user, string pass)
    {
        return CheckLogin(user, pass, false);
    }

    // company-login-remember-v1: remember asks the server for this computer's device token (30 days).
    internal static LoginHit CheckLogin(string user, string pass, bool remember)
    {
        var body = "{\"username\":\"" + JsonEscape(user) + "\",\"password\":\"" + JsonEscape(pass) + "\"" + RememberPart(remember) + "}";
        return PostSignIn(Site.LoginUrl, body, user);
    }

    // company-login-sms-v1: sign in with a text code.
    internal static LoginHit SmsLogin(string phone, string code, bool remember)
    {
        var body = "{\"phone\":\"" + JsonEscape(phone) + "\",\"code\":\"" + JsonEscape(code) + "\"" + RememberPart(remember) + "}";
        return PostSignIn(Site.LoginUrl + "/sms", body, "");
    }

    // company-login-remember-v1: this computer's remembered sign-in.
    internal static LoginHit Resume(string token)
    {
        var body = "{\"token\":\"" + JsonEscape(token) + "\",\"device_id\":\"" + JsonEscape(DeviceId()) + "\"}";
        return PostSignIn(Site.LoginUrl + "/resume", body, "");
    }

    private static string RememberPart(bool remember)
    {
        return ",\"device_id\":\"" + JsonEscape(DeviceId()) + "\"" + (remember ? ",\"remember\":true" : "");
    }

    // A POST under the login address that answers whatever it answers: (status, body); status 0 when nothing answered.
    internal static int PostLoginJson(string suffix, string body, out string text)
    {
        text = "";
        try
        {
            var req = SiteRequest(Site.LoginUrl + suffix);
            req.Method = "POST";
            req.ContentType = "application/json; charset=utf-8";
            req.Timeout = 15000;
            var raw = Encoding.UTF8.GetBytes(body);
            req.ContentLength = raw.Length;
            using (var s = req.GetRequestStream()) s.Write(raw, 0, raw.Length);
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
            {
                text = sr.ReadToEnd();
                return (int)resp.StatusCode;
            }
        }
        catch (WebException wex)
        {
            var answered = wex.Response as HttpWebResponse;
            if (answered == null) return 0;
            try
            {
                using (var sr = new StreamReader(answered.GetResponseStream(), Encoding.UTF8)) text = sr.ReadToEnd();
            }
            catch { }
            return (int)answered.StatusCode;
        }
        catch
        {
            return 0;
        }
    }

    // company-login-remember-v1: the same device id desk-lease.js keeps (.dsh-company-rc8\device.id).
    internal static string DeviceId()
    {
        var p = Path.Combine(Rc8Dir(), "device.id");
        try
        {
            var have = File.ReadAllText(p).Trim();
            if (Regex.IsMatch(have, @"^[A-Za-z0-9._-]{8,80}$")) return have;
        }
        catch { }
        var b = new byte[8];
        using (var rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
        var id = "dev-" + BitConverter.ToString(b).Replace("-", "").ToLowerInvariant();
        try
        {
            Directory.CreateDirectory(Rc8Dir());
            File.WriteAllText(p, id + "\n");
        }
        catch { }
        return id;
    }

    // The device token, encrypted for this Windows account (DPAPI): copied to another computer or account it reads as nothing.
    private static readonly byte[] RememberSalt = Encoding.UTF8.GetBytes("tdh-login-remember-v1");

    internal static string RememberFile()
    {
        return Path.Combine(Rc8Dir(), "remember.win");
    }

    internal static void SaveRemember(string token)
    {
        if (string.IsNullOrEmpty(token) || !Regex.IsMatch(token, @"^tdhr_[0-9a-f]{32}$")) return;
        try
        {
            Directory.CreateDirectory(Rc8Dir());
            var enc = ProtectedData.Protect(Encoding.UTF8.GetBytes(token), RememberSalt, DataProtectionScope.CurrentUser);
            File.WriteAllBytes(RememberFile(), enc);
            Log("remember-saved");
        }
        catch (Exception ex) { Log("remember-save " + ex.Message); }
    }

    internal static string LoadRemember()
    {
        try
        {
            if (!File.Exists(RememberFile())) return "";
            var raw = ProtectedData.Unprotect(File.ReadAllBytes(RememberFile()), RememberSalt, DataProtectionScope.CurrentUser);
            var tok = Encoding.UTF8.GetString(raw);
            return Regex.IsMatch(tok, @"^tdhr_[0-9a-f]{32}$") ? tok : "";
        }
        catch { return ""; }
    }

    // 退出登录, or a sign-in that did not ask to be remembered: the file goes; the server forgets it too (in the background).
    internal static void ForgetRemember(bool tellServer)
    {
        var tok = tellServer ? LoadRemember() : "";
        try { if (File.Exists(RememberFile())) File.Delete(RememberFile()); } catch { }
        if (tok.Length == 0) return;
        var t = new Thread(new ThreadStart(delegate
        {
            string ignored;
            PostLoginJson("/forget", "{\"token\":\"" + tok + "\"}", out ignored);
        }));
        t.IsBackground = true;
        t.Start();
        Log("remember-forgot");
    }

    private static LoginHit PostSignIn(string url, string body, string user)
    {
        var req = SiteRequest(url);
        req.Method = "POST";
        req.ContentType = "application/json; charset=utf-8";
        req.Timeout = 12000;
        var raw = Encoding.UTF8.GetBytes(body);
        req.ContentLength = raw.Length;
        using (var s = req.GetRequestStream()) s.Write(raw, 0, raw.Length);
        using (var resp = (HttpWebResponse)req.GetResponse())
        using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
        {
            var text = sr.ReadToEnd();
            var code = (int)resp.StatusCode;
            if (code < 200 || code >= 300 || text.IndexOf("\"ok\": true") < 0)
                return null;
            var hit = new LoginHit();
            hit.Login = JsonField(text, "login");
            if (hit.Login.Length == 0) hit.Login = user;
            hit.Role = JsonField(text, "role");
            hit.Dept = JsonField(text, "dept");
            hit.Personal = ChairPath(JsonField(text, "personal"));
            hit.Org = ChairPath(JsonField(text, "org"));
            hit.TsAuth = JsonField(text, "ts_auth");
            hit.GwToken = JsonField(text, "gw_token");
            hit.SmbUser = JsonField(text, "smb_user");
            hit.SmbPass = JsonField(text, "smb_pass");
            hit.RememberToken = JsonField(text, "remember_token");
            hit.ServerDesk = JsonField(text, "server_desk") == "true";
            return hit;
        }
    }

    // The sandbox mode is a function of where the workspace lives, not a constant.
    //
    // workspace-write confines the shell with a WRITE_RESTRICTED token. That token
    // cannot reach a network path AT ALL -- stat, list, read and write all return
    // EPERM. Measured on this product, with controls, across raw UNC, a mapped
    // letter, loopback and a genuinely remote share, and with extra SIDs
    // (Authenticated Users, the user's own account) added to the restricting list.
    // Nothing changed the outcome; the primitive and the SMB redirector are
    // incompatible. So on a share-hosted workspace, workspace-write does not mean
    // "confined", it means the employee has no shell at all -- that is the bug
    // where PowerShell would not start.
    //
    // danger-full-access returns before confine() is ever called
    // (dsh-pwsh-sandbox/lib/index.js:154,187), so the shell is an ordinary process
    // and the share is writable. What still bounds it is not the sandbox: SMB and
    // NTFS ACLs bound the share per person and per department, and the product
    // tree stays read-only by roster authority plus integrity check.
    //
    // Company Full Access: write the client PC and the person's chair.
    // Shared trees are read-only (NTFS + permission-rules). Employees must
    // not rewrite the sandbox. workspace-write cannot reach SMB at all.
    //
    // Two knobs have to agree, and setting only one is why this looked fixed when
    // it was not. Measured in the composed tree (dsh --dump-config):
    //   sandbox-policy.mode = !!js process.env.DSH_PERMISSION_MODE  -- deployment default
    //   permission.defaultPreset                                    -- per-session override
    // permission-presets applies its default preset on session/created as a
    // sandbox/mode event, and a session override outranks the deployment default.
    // So DSH_PERMISSION_MODE alone gets overwritten back to the preset on every new
    // session. The env var still matters: the same expression also decides the
    // approval policy. Hence both, from one value. See RewriteDefaultPreset.
    internal static string SandboxModeFor(string work)
    {
        // work is kept so launchers and prove scripts still pass the path.
        if (work == null) return "danger-full-access";
        return "danger-full-access";
    }

    // company-login-screen-update-v1
    // Already-installed: popup on the login form, BEFORE CheckLogin.
    // Do not hash the 30k-file tree here: that ran on the UI thread and
    // froze first-open for minutes. Dirty-tree is log-only anyway.
    // Newer pack on 8443 still one-click updates via version.json.
    internal static void GateProductTree()
    {
        Log("tree-check skip-on-login");
        GateServedUpdate();
    }

    internal static void RelaunchSelf()
    {
        try { Process.Start(Application.ExecutablePath, "--relaunch"); }
        catch (Exception ex) { Log("relaunch " + ex.Message); }
        Environment.Exit(0);
    }

    internal static bool BootLacksWinJunction()
    {
        var a = Path.Combine(Root, "prefix", "node_modules", "@deepseek-ai", "dsh", "node_modules", "@deepseek-ai", "dsh-app-boot", "lib", "index.js");
        var b = Path.Combine(Root, "prefix", "lib", "node_modules", "@deepseek-ai", "dsh", "node_modules", "@deepseek-ai", "dsh-app-boot", "lib", "index.js");
        var p = File.Exists(a) ? a : b;
        if (!File.Exists(p)) return false;
        try
        {
            var t = File.ReadAllText(p);
            // 0.1.7 dropped ensureSymlink. Missing "win-junction-failed"
            // is not a reason to RestoreProduct the whole zip.
            if (t.IndexOf("function ensureSymlink") < 0)
            {
                Log("junction-skip-no-ensuresymlink");
                return false;
            }
            return t.IndexOf("win-junction-failed") < 0;
        }
        catch { return false; }
    }

    internal static void GateServedUpdate()
    {
        if (BootLacksWinJunction())
        {
            Log("update-force-junction");
            try
            {
                RestoreProduct();
                RelaunchSelf();
                return;
            }
            catch (Exception ex)
            {
                Log("update-force-junction-fail " + ex.Message);
                return;
            }
        }
        var so = CheckServedUpdate();
        if (so.IndexOf("UPDATE_AVAILABLE=1") < 0) return;
        var served = "";
        var m = Regex.Match(so, @"SERVED_MARK=([0-9a-f]{32})");
        if (m.Success) served = m.Groups[1].Value;
        var dr = MessageBox.Show(
            "公司已发新版。\n\n点「是」一键更新，不用打开下载页。\n\n是 = 现在更新\n否 = 稍后再说\n取消 = 退出",
            "TDHarness",
            MessageBoxButtons.YesNoCancel,
            MessageBoxIcon.Information,
            MessageBoxDefaultButton.Button1);
        if (dr == DialogResult.Cancel) throw new Exception("update-abort");
        if (dr == DialogResult.No)
        {
            if (served.Length == 32) DeferServedUpdate(served);
            Log("update-later");
            return;
        }
        MessageBox.Show("正在下载并安装新版。", "TDHarness",
            MessageBoxButtons.OK, MessageBoxIcon.Information);
        try
        {
            if (!RestoreProductSettled(null, null))
            {
                MessageBox.Show("服务器正在发布新版本，这次先用现在这版登录，下次打开再更新。", "TDHarness",
                    MessageBoxButtons.OK, MessageBoxIcon.Information);
                return;
            }
        }
        catch (Exception ex)
        {
            Log("update-restore-fail " + ex.Message);
            MessageBox.Show("更新没完成，先用现在这版登录。", "TDHarness",
                MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return;
        }
        MessageBox.Show("更新完成。请重新登录。", "TDHarness",
            MessageBoxButtons.OK, MessageBoxIcon.Information);
        RelaunchSelf();
    }

    internal static string CheckServedUpdate()
    {
        var root = Root;
        var checker = Path.Combine(root, "pack-update-check.js");
        var node = NodeBin();
        var man = Path.Combine(root, "BUILD.json");
        if (!File.Exists(checker) || !File.Exists(node) || !File.Exists(man))
        {
            Log("update-skip no-checker");
            return "UPDATE_SKIP=1";
        }
        var url = Site.ZipUrl;
        var slash = url.LastIndexOf('/');
        if (slash < 0)
        {
            Log("update-skip bad-zipurl");
            return "UPDATE_SKIP=1";
        }
        url = url.Substring(0, slash + 1) + "version.json";
        var psi = new ProcessStartInfo();
        psi.FileName = node;
        psi.Arguments = "\"" + checker + "\" --root \"" + root + "\" --url \"" + url + "\"";
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        ClearChildNodeOptions(psi);
        // Read asynchronously: ReadToEnd() would wait for the child to exit and
        // the timeout below would never fire.
        var buf = new StringBuilder();
        var p = new Process();
        p.StartInfo = psi;
        p.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
        {
            if (e.Data != null) lock (buf) { buf.AppendLine(e.Data); }
        };
        p.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e) { };
        if (!p.Start()) return "UPDATE_SKIP=1";
        p.BeginOutputReadLine();
        p.BeginErrorReadLine();
        if (!p.WaitForExit(20000))
        {
            try { p.Kill(); } catch { }
            Log("update-timeout");
            return "UPDATE_SKIP=1";
        }
        p.WaitForExit();
        string so;
        lock (buf) { so = buf.ToString(); }
        Log("pack-update " + so.Replace("\r", " ").Replace("\n", " | "));
        return so;
    }

    // "incomplete:windows-mcp,skills" when this install lacks parts its own
    // BUILD.json lists (an older updater did not copy them); "" otherwise.
    internal static string UpdateReason(string so)
    {
        var m = Regex.Match(so ?? "", @"UPDATE_REASON=(incomplete:[A-Za-z0-9_,-]+)");
        return m.Success ? m.Groups[1].Value : "";
    }

    // TREE_PROGRESS=<phase> <done> <total> from tree-restore.ps1, as a line
    // for the login window.
    internal static string ProgressText(string line)
    {
        var m = Regex.Match(line ?? "", @"^TREE_PROGRESS=(\w+) (\d+) (-?\d+)");
        if (!m.Success) return "";
        var phase = m.Groups[1].Value;
        var done = long.Parse(m.Groups[2].Value);
        var total = long.Parse(m.Groups[3].Value);
        if (phase == "download")
        {
            var mb = (done / 1048576).ToString();
            if (total <= 0) return "正在下载新版 " + mb + " MB…";
            return "正在下载新版 " + mb + " / " + (total / 1048576) + " MB（" + (done * 100 / total) + "%）";
        }
        if (phase == "install")
        {
            if (total <= 0) return "正在安装新版…";
            return "正在安装新版 " + done + " / " + total + " 个文件（" + (done * 100 / total) + "%）";
        }
        return "";
    }

    internal static void DeferServedUpdate(string mark)
    {
        var node = NodeBin();
        var checker = Path.Combine(Root, "pack-update-check.js");
        if (!File.Exists(node) || !File.Exists(checker)) return;
        try
        {
            var psi = new ProcessStartInfo();
            psi.FileName = node;
            psi.Arguments = "\"" + checker + "\" --defer \"" + mark + "\"";
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            ClearChildNodeOptions(psi);
            var p = Process.Start(psi);
            if (p != null) p.WaitForExit(5000);
        }
        catch { }
    }

    internal static string CheckProductTree()
    {
        var root = Root;
        var checker = Path.Combine(root, "tree-check.js");
        var node = NodeBin();
        var man = Path.Combine(root, "BUILD.json");
        if (!File.Exists(checker) || !File.Exists(node))
        {
            Log("tree-skip no-checker");
            return "skip";
        }
        if (!File.Exists(man))
        {
            Log("tree-fail manifest-missing");
            return "fail";
        }
        var psi = new ProcessStartInfo();
        psi.FileName = node;
        psi.Arguments = "\"" + checker + "\" --root \"" + root + "\"";
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        ClearChildNodeOptions(psi);
        var p = Process.Start(psi);
        if (p == null) return "fail";
        var so = p.StandardOutput.ReadToEnd();
        p.StandardError.ReadToEnd();
        if (!p.WaitForExit(180000))
        {
            try { p.Kill(); } catch { }
            Log("tree-timeout");
            return "fail";
        }
        Log("tree-check " + so.Replace("\r", " ").Replace("\n", " | "));
        if (p.ExitCode == 0 && so.IndexOf("TREE_OK=1") >= 0) return "ok";
        if (so.IndexOf("TREE_SKIP=1") >= 0) return "skip";
        return "fail";
    }

    internal static void RestoreProduct()
    {
        RestoreProduct(null);
    }

    internal static void RestoreProduct(Action<string> onProgress)
    {
        // company-compat-v1：更新要下载 400 多 MB 再解开，空间不够就先说，不在半路失败。
        var free = DeskPrereq.FreeBytes(Root);
        if (free >= 0 && free < 1500L * 1024 * 1024)
            throw new Exception(Path.GetPathRoot(Path.GetFullPath(Root)) + " 只剩 " + DeskPrereq.GbText(free) + "，更新至少要 1.5 GB，请先清理磁盘");
        StopDeskNode();
        var restore = Path.Combine(Root, "tree-restore.ps1");
        if (!File.Exists(restore)) throw new Exception("tree-restore-missing");
        var psi = new ProcessStartInfo();
        psi.FileName = Path.Combine(Environment.GetEnvironmentVariable("SystemRoot") ?? @"C:\Windows", @"System32\WindowsPowerShell\v1.0\powershell.exe");
        psi.Arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + restore + "\" -Root \"" + Root + "\" -ZipUrl \"" + Site.ZipUrl + "\"";
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        var outBuf = new StringBuilder();
        var errBuf = new StringBuilder();
        var p = new Process();
        p.StartInfo = psi;
        p.OutputDataReceived += delegate(object sender, DataReceivedEventArgs e)
        {
            if (e.Data == null) return;
            if (e.Data.StartsWith("TREE_PROGRESS="))
            {
                if (onProgress != null)
                {
                    try { onProgress(e.Data); } catch { }
                }
                return;
            }
            lock (outBuf) { outBuf.AppendLine(e.Data); }
        };
        p.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs e)
        {
            if (e.Data != null) lock (errBuf) { errBuf.AppendLine(e.Data); }
        };
        if (!p.Start()) throw new Exception("tree-restore-start-failed");
        p.BeginOutputReadLine();
        p.BeginErrorReadLine();
        // A 400 MB package over a slow office link can take a while; the
        // window shows progress meanwhile, so give it room.
        if (!p.WaitForExit(1800000))
        {
            try { p.Kill(); } catch { }
            throw new Exception("tree-restore-timeout");
        }
        p.WaitForExit();
        string so, se;
        lock (outBuf) { so = outBuf.ToString(); }
        lock (errBuf) { se = errBuf.ToString(); }
        Log("tree-restore " + so.Replace("\r", " ").Replace("\n", " | ") + " " + se);
        if (p.ExitCode != 0 || so.IndexOf("TREE_RESTORE_OK=1") < 0)
        {
            if ((so + se).IndexOf("restore-verify-failed", StringComparison.Ordinal) >= 0)
                throw new Exception(VerifyMismatch);
            throw new Exception("tree-restore-failed");
        }
        SyncDeskHome();
    }

    // company-update-settle-v1：下载的包和服务器的 version.json 对不上（服务器正在发版，或者下载中途包换了），
    // 不算更新失败：等一分钟、从头重下一次；还对不上就这次先用现在这版，下次打开再更新。
    // 2026-11-19：一晚连发几次版，一台正在更新的电脑撞上了，弹了「更新没完成（tree-restore-failed）」。
    internal const string VerifyMismatch = "tree-restore-verify";

    // 返回 true = 装好了；false = 服务器在发版，这次没更新（不是错误）。其他失败照旧抛出。
    internal static bool RestoreProductSettled(Action<string> onProgress, Action onWait)
    {
        for (var round = 1; round <= 2; round++)
        {
            try
            {
                RestoreProduct(onProgress);
                return true;
            }
            catch (Exception ex)
            {
                if (ex.Message != VerifyMismatch) throw;
                Log("update-verify-mismatch round " + round);
            }
            if (round == 2) break;
            if (onWait != null)
            {
                try { onWait(); } catch { }
            }
            Thread.Sleep(60000);
        }
        Log("update-deferred server-publishing");
        return false;
    }

    internal static void StopDeskNode()
    {
        // The scan below reads each node process's module path, and that read
        // fails often enough that the old kernel survived a new login. A kernel
        // that survives keeps the plugin code and the identity it started with.
        // Kill the one this host started by the pid it wrote down.
        try
        {
            var pidFile = Path.Combine(Rc8Dir(), "desk.pid");
            if (File.Exists(pidFile))
            {
                int pid;
                if (int.TryParse(File.ReadAllText(pidFile).Trim(), out pid))
                {
                    var old = Process.GetProcessById(pid);
                    if (old.ProcessName.IndexOf("node", StringComparison.OrdinalIgnoreCase) == 0)
                    {
                        old.Kill();
                        old.WaitForExit(3000);
                        Log("pid-kill-node " + pid);
                    }
                }
            }
        }
        catch { }
        var root = Root;
        foreach (var name in new[] { "node", "node-real" })
        {
            foreach (var p in Process.GetProcessesByName(name))
            {
                try
                {
                    string fn = null;
                    try { fn = p.MainModule.FileName; } catch { continue; }
                    if (string.IsNullOrEmpty(fn)) continue;
                    if (fn.IndexOf(root, StringComparison.OrdinalIgnoreCase) < 0) continue;
                    p.Kill();
                    Log("tree-kill-node " + p.Id);
                }
                catch { }
            }
        }
        Thread.Sleep(500);
    }

    internal static string Rc8Dir()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), (".dsh-company-rc" + "8"));
    }

    internal static void PersistLogin(LoginHit hit)
    {
        var rc = Rc8Dir();
        Directory.CreateDirectory(rc);
        if (!string.IsNullOrEmpty(hit.GwToken))
            File.WriteAllText(Path.Combine(rc, "gw.token"), hit.GwToken.Trim() + "\n");
        if (!string.IsNullOrEmpty(hit.SmbUser))
            File.WriteAllText(Path.Combine(rc, "smb.user"), hit.SmbUser.Trim() + "\n");
        if (!string.IsNullOrEmpty(hit.SmbPass))
            File.WriteAllText(Path.Combine(rc, "smb.pass"), hit.SmbPass.Trim() + "\n");
        if (!string.IsNullOrEmpty(hit.Personal))
            File.WriteAllText(Path.Combine(rc, "work.personal"), hit.Personal + "\n");
        if (!string.IsNullOrEmpty(hit.Org))
            File.WriteAllText(Path.Combine(rc, "work.org"), hit.Org + "\n");
        if (!string.IsNullOrEmpty(hit.Role))
            File.WriteAllText(Path.Combine(rc, "login.role"), hit.Role.Trim() + "\n");
        if (!string.IsNullOrEmpty(hit.Login))
            File.WriteAllText(Path.Combine(rc, "login.name"), hit.Login.Trim() + "\n");
        // company-remember-login-v1：登录框下次默认填这台电脑上次登录成功的账号。只有账号名，不是密码；退出登录也留着。
        if (!string.IsNullOrEmpty(hit.Login))
        {
            try { File.WriteAllText(Path.Combine(rc, "last.login"), hit.Login.Trim() + "\n"); } catch { }
        }
        var site = LeaseSite();
        if (!string.IsNullOrEmpty(site))
            File.WriteAllText(Path.Combine(rc, "site.login"), site.Trim() + "\n");
    }

    // Close and logout both land here. Next launch must type the password
    // again. Do not keep gw.token as a skip-login file.
    internal static void ClearLogin()
    {
        var rc = Rc8Dir();
        foreach (var name in new[] { "gw.token", "smb.pass", "smb.user", "login.role", "login.name" })
        {
            try
            {
                var p = Path.Combine(rc, name);
                if (File.Exists(p)) File.Delete(p);
            }
            catch { }
        }
        Log("login-cleared");
    }

    internal static string LeaseSite()
    {
        var login = Site.LoginUrl ?? "";
        if (login.EndsWith("/company/login", StringComparison.OrdinalIgnoreCase))
            return login.Substring(0, login.Length - "/company/login".Length);
        return login;
    }

    internal static int RunLease(string verb, string personal, string org)
    {
        return RunLease(verb, personal, org, "");
    }

    internal static int RunLease(string verb, string personal, string org, string extra)
    {
        var node = NodeBin();
        var js = Path.Combine(Root, "desk-lease.js");
        if (!File.Exists(js) || !File.Exists(node))
        {
            Log("lease-skip missing");
            return 0;
        }
        var psi = new ProcessStartInfo();
        psi.FileName = node;
        psi.Arguments = "\"" + js + "\" " + verb
            + " --personal \"" + personal + "\""
            + " --org \"" + (org ?? "") + "\""
            + " --home \"" + DeskHome + "\""
            + " --site \"" + LeaseSite() + "\"" + (extra ?? "");
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        ClearChildNodeOptions(psi);
        var leaseCa = Path.Combine(Root, "company-ca.crt");
        if (File.Exists(leaseCa)) psi.EnvironmentVariables["NODE_EXTRA_CA_CERTS"] = leaseCa;
        var p = Process.Start(psi);
        if (p == null) throw new Exception("desk-lease-start-failed");
        var so = p.StandardOutput.ReadToEnd();
        var se = p.StandardError.ReadToEnd();
        if (!p.WaitForExit(verb == "quit" ? 150000 : 90000))
        {
            try { p.Kill(); } catch { }
            throw new Exception("desk-lease-timeout");
        }
        Log("lease-" + verb + " " + so.Replace("\r", " ").Replace("\n", " | ") + " " + se);
        if (p.ExitCode != 0 && verb == "acquire")
        {
            var hint = (se ?? "") + " " + (so ?? "");
            hint = hint.Replace("\r", " ").Replace("\n", " ").Trim();
            if (hint.Length > 200) hint = hint.Substring(0, 200);
            throw new Exception("desk-lease-acquire" + (hint.Length > 0 ? " " + hint : ""));
        }
        return p.ExitCode;
    }

    internal static void AcquireLease(string personal, string org)
    {
        var js = Path.Combine(Root, "desk-lease.js");
        if (!File.Exists(js)) return;
        var store = DeskStoreDir();
        RunLease("acquire", personal, org, store.Length > 0 ? " --store-dir \"" + store + "\"" : "");
    }

    internal static Process StartLeaseWatch(string personal, string org)
    {
        var node = NodeBin();
        var js = Path.Combine(Root, "desk-lease.js");
        if (!File.Exists(js) || !File.Exists(node)) return null;
        var psi = new ProcessStartInfo();
        psi.FileName = node;
        psi.Arguments = "\"" + js + "\" watch --personal \"" + personal + "\" --org \"" + (org ?? "") + "\" --home \"" + DeskHome + "\" --site \"" + LeaseSite() + "\"";
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        ClearChildNodeOptions(psi);
        var p = Process.Start(psi);
        if (p != null) Log("lease-watch " + p.Id);
        return p;
    }

    internal static void QuitLease(string personal, string org, Process watch)
    {
        try
        {
            if (watch != null && !watch.HasExited) watch.Kill();
        }
        catch { }
        try { RunLease("quit", personal ?? "", org ?? ""); }
        catch (Exception ex) { Log("lease-quit " + ex.Message); }
    }

    // company-desk-server-mode-v1: a person switched to the desk on the company server (the sign-in says server_desk,
    // from runtime/desk-hub-users.json) gets no kernel, no seat and no pinned workspaces on this computer. This
    // computer starts only desk-hub-relay.js on the desk port: the window loads http://127.0.0.1:17803/ as always, and
    // the relay passes it on to https://<site>/desk-hub/ with the sign-in token. TDH_SERVER_DESK=0 keeps the local desk
    // (a pack without the relay too); TDH_SERVER_DESK=1 asks for the server's desk whatever the sign-in said (a test
    // against a people service not updated yet: the hub still checks the person is switched).
    internal static bool ServerDeskFor(LoginHit hit)
    {
        var env = Environment.GetEnvironmentVariable("TDH_SERVER_DESK");
        // company-employee-entry-v1: through the company's cloud entry only the desk on the server works (the entry
        // passes sign-in, the desk hub, chat and the assistant; a local desk would ask it for more and be refused).
        if (hit == null || !(hit.ServerDesk || env == "1" || ViaEntry())) return false;
        if (env == "0") { Log("server-desk off env"); return false; }
        if (!File.Exists(Path.Combine(Root, "desk-hub-relay.js"))) { Log("server-desk off no-relay"); return false; }
        return true;
    }

    internal static string BareDeskUrl()
    {
        return "http://127.0.0.1:" + DeskPort + "/";
    }

    internal static Process StartDeskRelay()
    {
        var node = NodeBin();
        var js = Path.Combine(Root, "desk-hub-relay.js");
        var site = LeaseSite();
        if (!File.Exists(node)) throw new Exception("bundled-node-missing");
        if (!File.Exists(js)) throw new Exception("desk-hub-relay-missing");
        if (string.IsNullOrEmpty(site)) throw new Exception("desk-hub-site-missing");
        var psi = new ProcessStartInfo();
        psi.FileName = node;
        var args = "\"" + js + "\" --site \"" + site + "\" --port " + DeskPort
            + " --token-file \"" + Path.Combine(Rc8Dir(), "gw.token") + "\"";
        var ca = Path.Combine(Root, "company-ca.crt");
        if (File.Exists(ca)) args += " --ca \"" + ca + "\"";
        // company-employee-entry-v1: away from the office the relay dials the cloud entry (its CA, vendor\entry-ca.crt,
        // is trusted by the relay itself beside the company root).
        if (ViaEntry()) args += " --connect \"" + EntryAddr() + "\"";
        psi.Arguments = args;
        psi.WorkingDirectory = Root;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        ClearChildNodeOptions(psi);
        psi.EnvironmentVariables["NO_PROXY"] = Site.NoProxy;
        psi.EnvironmentVariables["NODE_USE_ENV_PROXY"] = "0";
        foreach (var key in new[] { "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy" })
        {
            try { psi.EnvironmentVariables.Remove(key); }
            catch { }
        }
        var relayLog = Path.Combine(DeskHome, "desk-hub-relay.log");
        try { Directory.CreateDirectory(DeskHome); } catch { }
        DataReceivedEventHandler sink = delegate(object sender, DataReceivedEventArgs e)
        {
            if (e.Data == null) return;
            try { File.AppendAllText(relayLog, DateTime.Now.ToString("o") + " " + e.Data + "\r\n"); } catch { }
        };
        var p = new Process();
        p.StartInfo = psi;
        p.OutputDataReceived += sink;
        p.ErrorDataReceived += sink;
        if (!p.Start()) throw new Exception("desk-hub-relay-start-failed");
        p.BeginOutputReadLine();
        p.BeginErrorReadLine();
        // StopDeskNode kills it by this pid (and by its place under Root) on sign-out, close, or the next sign-in.
        try { File.WriteAllText(Path.Combine(Rc8Dir(), "desk.pid"), p.Id.ToString()); } catch { }
        Log("build " + BuildStamp.Mark + " site=" + BuildStamp.Site + " keyed=" + BuildStamp.Keyed);
        Log("server-desk relay " + p.Id + " site=" + site);
        for (var i = 0; i < 100; i++)
        {
            Application.DoEvents();
            Thread.Sleep(150);
            if (PortUp()) return p;
            if (p.HasExited) throw new Exception("desk-hub-relay-exit " + p.ExitCode);
        }
        try { p.Kill(); } catch { }
        throw new Exception("desk-hub-relay-not-up");
    }

    // One request to this computer's relay: (status, body). Status 0 when nothing answered in time.
    internal static int RelayGet(string path, int timeoutMs, out string body)
    {
        body = "";
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(BareDeskUrl().TrimEnd('/') + path);
            req.Method = "GET";
            req.Proxy = null;
            req.Timeout = timeoutMs;
            req.ReadWriteTimeout = timeoutMs;
            req.AllowAutoRedirect = false;
            using (var resp = (HttpWebResponse)req.GetResponse())
            using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
            {
                body = sr.ReadToEnd();
                return (int)resp.StatusCode;
            }
        }
        catch (WebException wex)
        {
            var r = wex.Response as HttpWebResponse;
            if (r == null) return 0;
            try { using (var sr = new StreamReader(r.GetResponseStream(), Encoding.UTF8)) body = sr.ReadToEnd(); } catch { }
            return (int)r.StatusCode;
        }
        catch { return 0; }
    }

    // The hub's own answer, before the window shows anything: who it thinks this is (_hub/status: not switched,
    // signed out, the server not reached), then the first page, which starts the person's kernel on the server when
    // it is not running (up to 3 minutes there). The sign-in stays up meanwhile, saying what it waits for.
    internal static void WaitServerDesk(Action<string> say)
    {
        string body;
        var code = RelayGet("/_hub/status", 20000, out body);
        Log("server-desk status " + code + " " + (JsonField(body, "state") ?? ""));
        ThrowHubAnswer(code, body);
        if (JsonField(body, "state") != "up") say("正在打开服务器上的工作台（第一次要一两分钟）…");
        var done = false;
        var warmCode = 0;
        var warmBody = "";
        var t = new Thread(new ThreadStart(delegate
        {
            string b;
            warmCode = RelayGet("/", 240000, out b);
            warmBody = b;
            done = true;
        }));
        t.IsBackground = true;
        t.Start();
        while (!done)
        {
            Application.DoEvents();
            Thread.Sleep(150);
        }
        Log("server-desk warm " + warmCode);
        ThrowHubAnswer(warmCode, warmBody);
    }

    private static void ThrowHubAnswer(int code, string body)
    {
        if (code >= 200 && code < 400) return;
        var hint = JsonField(body, "hint");
        if (code == 0) throw new Exception("本机中转没有响应（desk-hub-relay），请重新打开 TDHarness");
        if (code == 502 && hint.Length == 0)
        {
            var text = (body ?? "").Trim();
            if (text.Length > 120) text = text.Substring(0, 120);
            throw new Exception(text.Length > 0 ? text : "连不上公司服务器");
        }
        throw new Exception((hint.Length > 0 ? hint : "服务器上的工作台没有正常回应") + "（" + code + "）");
    }

    internal static void StartDesk(string work, string gwToken)
    {
        var home = SyncDeskHome();
        try
        {
            var org = "";
            try { org = File.ReadAllText(Path.Combine(Rc8Dir(), "work.org")).Trim(); } catch { }
            RunLease("pin-overlay", work, org);
        }
        catch (Exception pinEx) { Log("pin-overlay " + pinEx.Message); }
        if (PortUp()) return;
        var root = Root;
        var node = NodeBin();
        var bin = Path.Combine(root, "prefix", "lib", "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
        if (!File.Exists(bin)) bin = Path.Combine(root, "prefix", "node_modules", "@deepseek-ai", "dsh", "lib", "bin.js");
        var overlay = Path.Combine(home, "profiles", "web", "overlay.yml");
        RewriteSkillDir(overlay);
        RewriteSearchDoor(overlay);
        RewriteBrowserBridge(overlay);
        if (string.IsNullOrEmpty(work) || !Directory.Exists(work))
            throw new Exception("company-workspace-missing");
        if (!File.Exists(node)) throw new Exception("bundled-node-missing");
        if (!File.Exists(bin)) throw new Exception("bundled-prefix-missing");
        if (!File.Exists(overlay)) throw new Exception("bundled-overlay-missing");
        HealProfileFallback(home);
        HealMissingProfileBundles(home, root);

        var psi = new ProcessStartInfo();
        psi.FileName = node;
        var shim = Path.Combine(root, "win-junction-shim.cjs");
        var args = "\"" + bin + "\" --profile web --patch \"" + overlay + "\" --host 127.0.0.1 --port " + DeskPort + " --no-open --trusted-host 127.0.0.1 --trusted-host localhost";
        if (File.Exists(shim)) args = "--require \"" + shim + "\" " + args;
        psi.Arguments = args;
        psi.WorkingDirectory = work;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        ClearChildNodeOptions(psi);
        psi.EnvironmentVariables["DSH_HOME"] = home;
        // The gateway is reached over this server's Caddy TLS (/gw). Node trusts the
        // site's own root, shipped in the signed pack, on top of the system ones.
        var companyCa = Path.Combine(root, "company-ca.crt");
        if (File.Exists(companyCa)) psi.EnvironmentVariables["NODE_EXTRA_CA_CERTS"] = companyCa;
        var extDir = Path.Combine(root, "browser-extension");
        if (Directory.Exists(extDir))
        {
            psi.EnvironmentVariables["COMPANY_BRIDGE_EXT"] = extDir;
            try
            {
                Directory.CreateDirectory(Rc8Dir());
                File.WriteAllText(Path.Combine(Rc8Dir(), "bridge-ext.path"), extDir + "\n");
            }
            catch { }
        }
        var sandboxMode = SandboxModeFor(work);
        // Deployment default plus the per-session preset that would otherwise
        // override it back. Both, or the shell is confined on a share anyway.
        psi.EnvironmentVariables["DSH_PERMISSION_MODE"] = sandboxMode;
        RewriteDefaultPreset(overlay, sandboxMode);
        // Do not export DEEPSEEK_BASE_URL. The overlay cannot name the official
        // host, and this env would send DeepSeek at the gateway instead.
        // The provider then uses its built-in endpoint and the key saved
        // on the Models page (DEEPSEEK_OFFICIAL_KEY).
        // Gateway token must not occupy DEEPSEEK_API_KEY. That name is the
        // Models page key, and an inherited env value is read-only, so the
        // key box never appears. Grok uses GROK_API_KEY instead.
        if (string.IsNullOrEmpty(gwToken) || gwToken == "company-gateway")
            throw new Exception("login-missing-gw-token");
        psi.EnvironmentVariables["GROK_API_KEY"] = gwToken;
        // Media tools every desk ships with (ffmpeg, ffprobe). Put them on PATH
        // for the kernel, so the agent's shell finds them by name and "this
        // machine has no ffmpeg" stops being an answer.
        var ffBin = Path.Combine(root, "ffmpeg", "bin");
        if (File.Exists(Path.Combine(ffBin, "ffmpeg.exe")))
        {
            var curPath = psi.EnvironmentVariables["PATH"];
            if (string.IsNullOrEmpty(curPath)) curPath = Environment.GetEnvironmentVariable("PATH") ?? "";
            psi.EnvironmentVariables["PATH"] = ffBin + ";" + curPath;
            Log("ffmpeg-on-path");
        }
        else Log("ffmpeg-missing " + ffBin);
        // company-shell-path-v1：Agent 的 shell 里直接有 node 和 opencli（bin\opencli.cmd 用自带的 Node 跑自带的 OpenCLI）。
        {
            var curPath = psi.EnvironmentVariables["PATH"];
            if (string.IsNullOrEmpty(curPath)) curPath = Environment.GetEnvironmentVariable("PATH") ?? "";
            var front = "";
            foreach (var d in new[] { Path.Combine(root, "bin"), Path.Combine(root, "node") })
                if (Directory.Exists(d)) front += d + ";";
            psi.EnvironmentVariables["PATH"] = front + curPath;
        }
        try { psi.EnvironmentVariables.Remove("DEEPSEEK_API_KEY"); } catch { }
        psi.EnvironmentVariables["NO_PROXY"] = Site.NoProxy;
        psi.EnvironmentVariables["NODE_USE_ENV_PROXY"] = "0";
        foreach (var key in new[] { "HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy" })
        {
            try { psi.EnvironmentVariables.Remove(key); }
            catch { }
        }
        // Also the reason the watermark constant is referenced rather than
        // sitting unused in metadata, and it puts the build id in the log of
        // any machine we are asked to diagnose.
        Log("build " + BuildStamp.Mark + " site=" + BuildStamp.Site + " keyed=" + BuildStamp.Keyed);
        Log("start work=" + work + " sandbox=" + sandboxMode);
        Log("open-fix-local-chair");
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        var bootLog = Path.Combine(home, "desk-boot.log");
        var p = Process.Start(psi);
        if (p == null) throw new Exception("desk-start-failed");
        try { File.WriteAllText(Path.Combine(Rc8Dir(), "desk.pid"), p.Id.ToString()); } catch { }
        var drain = new System.Threading.Thread(new System.Threading.ThreadStart(delegate
        {
            try
            {
                var so = p.StandardOutput.ReadToEnd();
                var se = p.StandardError.ReadToEnd();
                File.AppendAllText(bootLog, so + se);
            }
            catch { }
        }));
        drain.IsBackground = true;
        drain.Start();
        for (var i = 0; i < 450; i++)
        {
            Application.DoEvents();
            System.Threading.Thread.Sleep(200);
            if (PortUp()) return;
            if (p.HasExited)
                throw new Exception("desk-exit " + p.ExitCode + HeadError(bootLog));
        }
        throw new Exception("desk-not-up" + HeadError(bootLog));
    }

    private static void HealProfileFallback(string home)
    {
        var poisoned = Path.Combine(home, "profiles", "node_modules", "@deepseek-ai");
        if (!Directory.Exists(poisoned) && !File.Exists(poisoned)) return;
        try
        {
            if (Directory.Exists(poisoned))
            {
                var attrs = File.GetAttributes(poisoned);
                if ((attrs & FileAttributes.ReparsePoint) != 0) return;
                Directory.Delete(poisoned, true);
            }
            else File.Delete(poisoned);
            Log("heal-stripped-profile-dsh");
        }
        catch (Exception ex)
        {
            Log("heal-skip " + ex.Message);
        }
    }

    private static readonly string[] CompanyProfileBundles = new[]
    {
        "company-edit-pos",
        "company-edit-pos-ui"
    };

    private static void HealMissingProfileBundles(string home, string root)
    {
        try
        {
            var nm = Path.Combine(home, "profiles", "web", "node_modules");
            Directory.CreateDirectory(nm);
            foreach (var name in CompanyProfileBundles)
            {
                var destPkg = Path.Combine(nm, name, "package.json");
                if (File.Exists(destPkg)) continue;
                var src = Path.Combine(root, "plugins", name);
                if (!Directory.Exists(src) || !File.Exists(Path.Combine(src, "package.json"))) continue;
                CopyTree(src, Path.Combine(nm, name));
                Log("heal-copy-bundle " + name);
            }
            var pkg = Path.Combine(home, "profiles", "web", "package.json");
            if (!File.Exists(pkg)) return;
            var text = File.ReadAllText(pkg);
            var orig = text;
            foreach (var name in CompanyProfileBundles)
            {
                if (File.Exists(Path.Combine(nm, name, "package.json"))) continue;
                text = Regex.Replace(text, @"[ \t]*""" + Regex.Escape(name) + @"""\s*:\s*""[^""]+""\s*,?\s*\r?\n", "");
                text = Regex.Replace(text, @",[ \t]*\r?\n[ \t]*""" + Regex.Escape(name) + @"""", "");
                text = Regex.Replace(text, @"[ \t]*""" + Regex.Escape(name) + @"""\s*,\s*\r?\n", "");
                Log("heal-drop-bundle " + name);
            }
            if (text != orig)
            {
                text = Regex.Replace(text, @",(\s*[,}\]])", "$1");
                File.WriteAllText(pkg, text);
            }
        }
        catch (Exception ex)
        {
            Log("heal-bundle-skip " + ex.Message);
        }
    }

    private static string HeadError(string path)
    {
        try
        {
            if (!File.Exists(path)) return "";
            var text = File.ReadAllText(path);
            var m = System.Text.RegularExpressions.Regex.Match(text, @"(?m)^Error: .+$");
            var line = m.Success ? m.Value : text;
            line = line.Replace("\r", " ").Replace("\n", " ").Trim();
            if (line.Length > 240) line = line.Substring(0, 240);
            if (line.Length == 0) return "";
            return " " + line;
        }
        catch { return ""; }
    }

    internal static void PinWorkspaces(string personal, string org)
    {
        // Official DSH only commits UUID workspaces. Planted w-* rows
        // show in the picker but selecting them never sticks.
        try
        {
            // company-single-workspace-v1：只有一个工作区（本人目录），不再有「团队」。
            NameWorkspace(Rpc("workspace.create", "{\"path\":\"" + JsonEscape(personal) + "\"}"), "工作区");
        }
        catch (Exception ex) { Log("pin-create " + ex.Message); }
        try { RunLease("collapse-seats", personal, org); }
        catch (Exception ex) { Log("pin " + ex.Message); }
        Log("pin-uuid-seats");
    }

    private static void NameWorkspace(string raw, string title)
    {
        var id = JsonField(raw, "workspaceId");
        if (id.Length == 0) return;
        Rpc("workspace.rename", "{\"workspaceId\":\"" + JsonEscape(id) + "\",\"title\":\"" + JsonEscape(title) + "\"}");
    }

    // 站点文件在 vendor\：company-entry.txt、entry-ca.crt 等。
    internal static string VendorPath(string name)
    {
        return Path.Combine(Root, "vendor", name);
    }


    private static bool _tsTried;
    private static readonly object _tsLock = new object();

    // 启动线程和登录按钮都会调；后到的一方等前一方做完（登录不会在入网途中抢先去连服务器）。
    internal static void EnsureCompanyNet()
    {
        lock (_tsLock)
        {
            if (_tsTried) return;
            _tsTried = true;
            EnsureCompanyNetOnce();
        }
    }

    // company-no-tailnet-prompt-v1 (the user, 2026-11-25: 「我要求改好以后任何客户端都不要弹出这个窗口，默认连接新买的服务器」):
    // no Tailscale question and no dialog here any more. The company tunnel is put in place after sign-in
    // (EnsureTunnel), where the person's token can enroll this PC.
    private static void EnsureCompanyNetOnce()
    {
        Log("company-net " + (IsCompanyServer() ? "server" : (TunnelInstalledOk() ? "tunnel" : "no-tunnel")));
    }

    // company-wg-desk-win-v1: this PC's end of the company tunnel (win-tunnel-install.ps1, win-tunnel-task.ps1).
    // Off by default until tried on one office PC (2026-11-25: released before any real Windows desk ran it; the user
    // asked that the office simply works the next morning). Turned on per PC with the environment: TDH_TUNNEL=1 for the
    // tunnel, TDH_DESK_STORE=1 for the chats in local app data.
    internal static bool WinFeatureOn(string name)
    {
        return Environment.GetEnvironmentVariable(name) == "1";
    }

    internal static bool IsCompanyServer()
    {
        return File.Exists(@"D:\dsh\site.yml");
    }

    internal static string TunnelDir()
    {
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.CommonApplicationData), "TDHarness", "tunnel");
    }

    private static string Sha256Of(string path)
    {
        try
        {
            using (var sha = System.Security.Cryptography.SHA256.Create())
            using (var f = File.OpenRead(path))
                return BitConverter.ToString(sha.ComputeHash(f)).Replace("-", "");
        }
        catch { return ""; }
    }

    // Installed, and by this pack's keeper (a new pack with a new keeper asks once more).
    internal static bool TunnelInstalledOk()
    {
        var dir = TunnelDir();
        var mine = Path.Combine(Root, "win-tunnel-task.ps1");
        var there = Path.Combine(dir, "win-tunnel-task.ps1");
        if (!File.Exists(Path.Combine(dir, "hub.json")) || !File.Exists(Path.Combine(dir, "public.key"))) return false;
        var a = Sha256Of(mine);
        return a.Length > 0 && a == Sha256Of(there);
    }

    // node desk-store.js ARGS with the person's token, the company CA trusted (the tunnel's hub is taken only from a
    // server whose certificate checks out).
    internal static string RunDeskStore(string args, string gwToken, int waitMs, out int code)
    {
        code = -1;
        var node = NodeBin();
        var js = Path.Combine(Root, "desk-store.js");
        if (!File.Exists(node) || !File.Exists(js)) return "";
        var psi = new ProcessStartInfo();
        psi.FileName = node;
        psi.Arguments = "\"" + js + "\" " + args;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        ClearChildNodeOptions(psi);
        if (!string.IsNullOrEmpty(gwToken)) psi.EnvironmentVariables["DEEPSEEK_API_KEY"] = gwToken;
        var ca = Path.Combine(Root, "company-ca.crt");
        if (File.Exists(ca)) psi.EnvironmentVariables["NODE_EXTRA_CA_CERTS"] = ca;
        try
        {
            using (var p = Process.Start(psi))
            {
                if (p == null) return "";
                var errTask = p.StandardError.ReadToEndAsync();
                var so = p.StandardOutput.ReadToEnd();
                if (!p.WaitForExit(waitMs)) { try { p.Kill(); } catch { } return so; }
                code = p.ExitCode;
                var se = errTask.Result ?? "";
                if (code != 0 && se.Length > 0) Log("desk-store " + args.Split(' ')[0] + " " + (se.Length > 200 ? se.Substring(0, 200) : se).Replace("\r", " ").Replace("\n", " "));
                return so;
            }
        }
        catch (Exception ex) { Log("desk-store " + ex.Message); return ""; }
    }

    private static string Line(string text, string key)
    {
        var m = Regex.Match(text ?? "", "(?m)^" + Regex.Escape(key) + "=(.*?)\\r?$");
        return m.Success ? m.Groups[1].Value.Trim() : "";
    }

    // After sign-in (the token enrolls this PC). Not installed: the hub from the company server (TLS checked), then
    // win-tunnel-install.ps1 elevated, the one time Windows asks (no network adapter without it); declined: asked
    // again the next day. Then this PC's address. Never stops the desk from opening: the LAN and the cloud entry still work.
    internal static string EnsureTunnel(string gwToken)
    {
        if (IsCompanyServer() || !WinFeatureOn("TDH_TUNNEL")) return "off";
        var root = Root;
        var install = Path.Combine(root, "win-tunnel-install.ps1");
        var task = Path.Combine(root, "win-tunnel-task.ps1");
        var wg = Path.Combine(root, "vendor", "wireguard", "wireguard.exe");
        if (!File.Exists(install) || !File.Exists(task) || !File.Exists(wg)) return "off";
        var dir = TunnelDir();
        int code;
        if (!TunnelInstalledOk())
        {
            var declined = Path.Combine(Rc8Dir(), "tunnel.declined");
            try
            {
                if (File.Exists(declined) && (DateTime.UtcNow - File.GetLastWriteTimeUtc(declined)).TotalHours < 24) return "declined";
            }
            catch { }
            var hub = RunDeskStore("tunnel-hub --site \"" + LeaseSite() + "\"", gwToken, 30000, out code);
            var key = Line(hub, "TUNNEL_HUB_PUBKEY");
            var ep = Line(hub, "TUNNEL_HUB_ENDPOINT");
            var server = Line(hub, "TUNNEL_SERVER");
            var lan = Line(hub, "TUNNEL_LAN");
            var ip4 = @"^\d{1,3}(\.\d{1,3}){3}$";
            if (!Regex.IsMatch(key, "^[A-Za-z0-9+/]{43}=$") || !Regex.IsMatch(ep, @"^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$")) return "down hub-unknown";
            if (!Regex.IsMatch(server, ip4)) server = "10.66.0.2";
            var args = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + install + "\""
                + " -Wg \"" + wg + "\" -HubKey \"" + key + "\" -HubEndpoint \"" + ep + "\" -Server \"" + server + "\""
                + " -HostName \"" + Site.Host + "\" -Task \"" + task + "\" -Node \"" + NodeBin() + "\"";
            if (Regex.IsMatch(lan, ip4)) args += " -Lan \"" + lan + "\"";
            var ca = Path.Combine(root, "company-ca.crt");
            if (File.Exists(ca)) args += " -Ca \"" + ca + "\"";
            var ps = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
            var rc = TailnetJoin.RunElevated(ps, args, 180000, Log);
            Log("tunnel-install " + rc);
            if (rc != 0)
            {
                if (rc == -1223)
                {
                    try { Directory.CreateDirectory(Rc8Dir()); File.WriteAllText(declined, DateTime.UtcNow.ToString("o")); } catch { }
                    return "declined";
                }
                return "down install-" + rc;
            }
            try { if (File.Exists(declined)) File.Delete(declined); } catch { }
        }
        var en = RunDeskStore("tunnel-enroll --dir \"" + dir + "\" --site \"" + LeaseSite() + "\"", gwToken, 30000, out code);
        var addr = Line(en, "TUNNEL_ADDRESS");
        return code == 0 && addr.Length > 0 ? "up " + addr + " " + Line(en, "TUNNEL_ENROLL") : "down enroll";
    }

    // company-desk-store-win-v1: the chats in the person's local app data while the desk runs (taken whole from the
    // server at the seat, sent back as they change, removed once all of it is there: desk-lease.js / desk-store.js).
    // Not on the company server itself, whose share is its own disk.
    internal static string DeskStoreDir()
    {
        if (IsCompanyServer() || !WinFeatureOn("TDH_DESK_STORE")) return "";
        if (!File.Exists(Path.Combine(Root, "desk-store.js"))) return "";
        return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TDHarness", "desk-mem");
    }

    internal static bool OnOfficeLan()
    {
        return TcpUp(Site.Host, 8443, 1500) || TcpUp(Site.Host, 445, 800);
    }

    // 「连不上公司网」时说清原因。@@net-hint
    // 1) 公司地址被代理软件的 fake-ip 改写成 198.18.x（Clash TUN 常见）；2) 解析到了这台电脑自己（和服务器重名）。
    internal static string CompanyNetHint()
    {
        try
        {
            var host = Site.Host ?? "";
            System.Net.IPAddress lit;
            if (host.Length == 0 || System.Net.IPAddress.TryParse(host, out lit)) return "";
            var addrs = System.Net.Dns.GetHostAddresses(host);
            foreach (var a in addrs)
            {
                if (a.AddressFamily != System.Net.Sockets.AddressFamily.InterNetwork) continue;
                var b = a.GetAddressBytes();
                if (b[0] == 198 && (b[1] == 18 || b[1] == 19))
                    return "公司地址 " + host + " 被代理软件改写了（fake-ip）。请在 Clash 等代理里把 +.local 设为直连，或关掉 TUN 后再登录";
            }
            if (!File.Exists(@"D:\dsh\site.yml"))
            {
                var mine = new System.Collections.Generic.HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var a in System.Net.Dns.GetHostAddresses(System.Net.Dns.GetHostName())) mine.Add(a.ToString());
                foreach (var a in addrs)
                {
                    if (System.Net.IPAddress.IsLoopback(a) || mine.Contains(a.ToString()))
                        return "公司地址 " + host + " 解析到了这台电脑自己：这台电脑和公司服务器重名了，请改这台电脑的计算机名后重启";
                }
            }
        }
        catch { }
        return "";
    }

    // company-entry-only-v1 (the user, 2026-12-04: 「我租了云入口就是用来替换Tailscale的」「以后再也不要Tailscale了 也别提」):
    // the company network is the office LAN; away from it, the cloud entry (ViaEntry). No Tailscale.
    internal static bool OnCompanyNet()
    {
        return OnOfficeLan();
    }

    // company-employee-entry-v1 (the user, 2026-12-03: 「改，走云入口」): the company its cloud entry's address in the pack (vendor\company-entry.txt, ip=<IPv4>) with the entry's CA beside it
    // (vendor\entry-ca.crt). Away from the office — the server not reached on the LAN — the sign-in goes to the entry (the site's name in Host, its certificate checked against
    // the entry's CA or the company root and the site's name: the password crosses the internet there), the relay dials
    // it, and the desk is the one on the server. Asked again after a minute. At the office nothing changes; a company
    // without the file is as before.
    internal static string EntryAddr()
    {
        try
        {
            var p = VendorPath("company-entry.txt");
            if (!File.Exists(p)) return "";
            var m = Regex.Match(File.ReadAllText(p), @"(?m)^ip=(\d{1,3}(?:\.\d{1,3}){3})\s*$");
            return m.Success ? m.Groups[1].Value : "";
        }
        catch { return ""; }
    }

    private static int _viaEntry = -1;
    private static DateTime _viaEntryAt = DateTime.MinValue;

    internal static bool ViaEntry()
    {
        if (IsCompanyServer() || EntryAddr().Length == 0) return false;
        if (_viaEntry >= 0 && (DateTime.UtcNow - _viaEntryAt).TotalSeconds < 60) return _viaEntry == 1;
        var via = !OnCompanyNet();
        _viaEntry = via ? 1 : 0;
        _viaEntryAt = DateTime.UtcNow;
        Log("site-how " + (via ? "entry " + EntryAddr() : "company-net"));
        return via;
    }

    // A request to the company site: as it is at the office; through the cloud entry away from it (see ViaEntry).
    internal static HttpWebRequest SiteRequest(string url)
    {
        if (!ViaEntry()) return (HttpWebRequest)WebRequest.Create(url);
        var u = new Uri(url);
        var b = new UriBuilder(u);
        b.Host = EntryAddr();
        var req = (HttpWebRequest)WebRequest.Create(b.Uri);
        req.Host = u.IsDefaultPort ? u.Host : u.Host + ":" + u.Port;
        req.ServerCertificateValidationCallback = EntryCertOk;
        return req;
    }

    // The entry's certificate: a chain that ends at the entry's CA or the company root (both in the pack), for the site's
    // name. Anything else: no password is sent.
    private static bool EntryCertOk(object sender, X509Certificate cert, X509Chain chain, SslPolicyErrors errors)
    {
        try
        {
            if (cert == null) return false;
            var leaf = new X509Certificate2(cert);
            var roots = new System.Collections.Generic.List<X509Certificate2>();
            foreach (var f in new[] { VendorPath("entry-ca.crt"), Path.Combine(Root, "company-ca.crt") })
                if (File.Exists(f)) roots.Add(new X509Certificate2(f));
            if (roots.Count == 0) { Log("entry-cert no-ca"); return false; }
            var ch = new X509Chain();
            ch.ChainPolicy.RevocationMode = X509RevocationMode.NoCheck;
            ch.ChainPolicy.VerificationFlags = X509VerificationFlags.AllowUnknownCertificateAuthority;
            foreach (var r in roots) ch.ChainPolicy.ExtraStore.Add(r);
            if (!ch.Build(leaf)) { Log("entry-cert chain"); return false; }
            var top = ch.ChainElements[ch.ChainElements.Count - 1].Certificate;
            var ours = false;
            foreach (var r in roots) if (string.Equals(r.Thumbprint, top.Thumbprint, StringComparison.OrdinalIgnoreCase)) ours = true;
            var name = leaf.GetNameInfo(X509NameType.DnsName, false) ?? "";
            var ok = ours && string.Equals(name, Site.Host, StringComparison.OrdinalIgnoreCase);
            if (!ok) Log("entry-cert refused root=" + ours + " name=" + name);
            return ok;
        }
        catch (Exception ex) { Log("entry-cert " + ex.Message); return false; }
    }

    // The words when the server is not reached: a company with an entry has two ways in, and neither answered.
    internal static string NetDownText(string fallback)
    {
        return EntryAddr().Length > 0 ? "连不上公司服务器（本地网络和公司入口都没连上），请检查网络后再试；一直这样请找管理员" : fallback;
    }

    // Sessions live on the person's share ($personal/.dsh-desk). Do not POST
    // them to /company/sessions. Brain ingest reads the share on Win.

    private static void RunHidden(string file, string args, int waitMs)
    {
        var psi = new ProcessStartInfo();
        psi.FileName = file;
        psi.Arguments = args;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        try
        {
            using (var p = Process.Start(psi))
            {
                if (p == null) return;
                p.WaitForExit(waitMs);
            }
        }
        catch (Exception ex)
        {
            Log("run " + Path.GetFileName(file) + " " + ex.Message);
        }
    }

    // Point the overlay's permission preset at the mode this workspace can
    // actually run. The preset table names its entries after the modes, so the
    // value from SandboxModeFor is also the preset name.
    //
    // Unlike RewriteSkillDir this does not swallow failures: if the preset cannot
    // be set, a share-hosted desk would silently boot confined and the employee
    // would get no shell -- exactly the bug being fixed. Better to fail loudly at
    // launch than to ship a desk whose shell is dead.
    internal static string RewriteDefaultPreset(string overlay, string preset)
    {
        var text = File.ReadAllText(overlay);
        var next = Regex.Replace(
            text,
            @"(?m)^(\s*defaultPreset:\s*)\S+(\s*#\s*@@DESK_DEFAULT_PRESET\s*)$",
            "${1}" + preset + "${2}");
        if (next == text)
        {
            // Already correct is fine; a missing anchor is not.
            if (!Regex.IsMatch(text, @"(?m)^\s*defaultPreset:\s*" + Regex.Escape(preset) + @"\s*#\s*@@DESK_DEFAULT_PRESET\s*$"))
                throw new Exception("overlay-default-preset-anchor-missing");
        }
        else
        {
            File.WriteAllText(overlay, next);
        }
        if (!Regex.IsMatch(text, @"(?m)^\s*" + Regex.Escape(preset) + ":\\s*$"))
            throw new Exception("overlay-preset-row-missing-" + preset);
        return preset;
    }

    // Official DeepSeek search stays off. Employee web_search hits 8450/search.
    internal static void RewriteSearchDoor(string overlay)
    {
        if (!File.Exists(overlay)) throw new Exception("bundled-overlay-missing");
        var door = Site.GatewayBase ?? "";
        if (door.EndsWith("/v1", StringComparison.OrdinalIgnoreCase))
            door = door.Substring(0, door.Length - 3);
        door = door.TrimEnd('/');
        if (door.Length == 0) throw new Exception("search-door-missing");
        var text = File.ReadAllText(overlay);
        text = Regex.Replace(text, @"(?m)^- id: web-search-deepseek\r?\n(?:  .*\r?\n)*", "");
        text = Regex.Replace(text, @"(?m)^- id: web\r?\n(?:  .*\r?\n)*", "");
        // tool-web 以安装包模板为准，模板没有才补默认值。@@tool-web-template
        var hasToolWeb = Regex.IsMatch(text, @"(?m)^- id: tool-web\r?$");
        text = Regex.Replace(text, @"(?m)^- id: company-web-search\r?\n(?:  .*\r?\n)*", "");
        var block =
            "- id: web-search-deepseek\n  disabled: true\n" +
            "- id: web\n  config:\n    searchProvider: company\n    fetchProvider: company\n" +
            (hasToolWeb ? "" : "- id: tool-web\n  config:\n    fetch: true\n    searchTimeoutMs: 170000\n    fetchTimeoutMs: 90000\n    searchMaxQueries: 1\n") +
            "- id: company-web-search\n  config:\n    baseURL: " + door + "\n";
        var idx = text.IndexOf("- id: ");
        if (idx < 0) throw new Exception("overlay-no-rows");
        var next = text.Substring(0, idx) + block + text.Substring(idx);
        if (next.IndexOf("api.deepseek.com", StringComparison.OrdinalIgnoreCase) >= 0)
            throw new Exception("overlay-named-upstream");
        if (next.IndexOf("/anthropic", StringComparison.OrdinalIgnoreCase) >= 0)
            throw new Exception("overlay-still-official-search-door");
        File.WriteAllText(overlay, next);
        Log("search-door company");
    }

    // company-click-one-hand-v1 — keep ego/bridge/open-browser disabled.
    // Pin the Chromium extension to this desk's loopback port. Their default
    // probe list is 3080/3081/3090 — company desks listen on DeskPort.
    internal static void RewriteBrowserBridge(string overlay)
    {
        WriteDeskBridgeFile();
        if (!File.Exists(overlay)) throw new Exception("bundled-overlay-missing");
        var text = File.ReadAllText(overlay);
        text = Regex.Replace(text, @"(?m)^- id: bridge-browser\r?\n(?:  .*\r?\n)*", "");
        text = Regex.Replace(text, @"(?m)^- id: company-open-browser\r?\n(?:  .*\r?\n)*", "");
        text = Regex.Replace(text, @"(?m)^- id: ego-browser\r?\n(?:  .*\r?\n)*", "");
        var block = "- id: bridge-browser\n  disabled: true\n  config:\n    sessionWorkspacePath: \"\"\n    deferSessionCreate: true\n- id: ego-browser\n  name: ego-browser\n  disabled: true\n- id: company-open-browser\n  disabled: true\n";
        var idx = text.IndexOf("- id: ");
        if (idx < 0) throw new Exception("overlay-no-rows");
        File.WriteAllText(overlay, text.Substring(0, idx) + block + text.Substring(idx));
        Log("browser-bridge 127.0.0.1:" + DeskPort);
    }

    internal static void WriteDeskBridgeFile()
    {
        var dir = Path.Combine(Root, "browser-extension");
        if (!Directory.Exists(dir)) return;
        File.WriteAllText(Path.Combine(dir, "desk-bridge.json"),
            "{\"http\":\"http://127.0.0.1:" + DeskPort + "\"}\n");
    }

    private static void RewriteSkillDir(string overlay)
    {
        try
        {
            var cache = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), (".dsh-company-rc" + "8"), "skills").Replace('\\', '/');
            var seed = Path.Combine(Root, "skills");
            var share = (Site.ShareUncFwd + "/_skills").Replace('/', Path.DirectorySeparatorChar);
            // company-desk-skills-v1: the company's skills over HTTPS (one tar, only when they changed), not over the
            // share's SMB. Not fetched: the share as before.
            if (!IsCompanyServer() && File.Exists(Path.Combine(Root, "desk-store.js")))
            {
                var copy = Path.Combine(Rc8Dir(), "skills-share");
                int sc;
                var so = RunDeskStore("skills --out \"" + copy + "\" --site \"" + LeaseSite() + "\"", "", 60000, out sc);
                Log("skills-fetch " + sc + " " + Line(so, "SKILLS_FETCH") + " " + Line(so, "SKILLS_FETCH_MS") + "ms");
                if (sc == 0 && Directory.Exists(copy)) share = copy;
            }
            var js = Path.Combine(Root, "sync-skills.js");
            var node = NodeBin();
            if (File.Exists(js) && File.Exists(node))
            {
                var psi = new ProcessStartInfo();
                psi.FileName = node;
                ClearChildNodeOptions(psi);
                psi.Arguments = "\"" + js + "\" --cache \"" + cache + "\" --seed \"" + seed + "\" --overlay \"" + overlay + "\"";
                if (Directory.Exists(share)) psi.Arguments += " --share \"" + share + "\"";
                var presetJs = Path.Combine(Root, "prefix", "node_modules", "@deepseek-ai", "dsh", "config", "agent-presets", "standard", "agent.cordis.yml");
                if (!File.Exists(presetJs))
                    presetJs = Path.Combine(Root, "prefix", "lib", "node_modules", "@deepseek-ai", "dsh", "config", "agent-presets", "standard", "agent.cordis.yml");
                if (File.Exists(presetJs)) psi.Arguments += " --preset \"" + presetJs + "\"";
                psi.UseShellExecute = false;
                psi.CreateNoWindow = true;
                var p = Process.Start(psi);
                if (p != null) p.WaitForExit(20000);
            }
            RewriteSkillDirFile(overlay, cache);
            // Web disables the host skill-filesystem row. The employee catalog
            // is the standard preset row; the same token has to be rewritten
            // there or available_skills stays empty.
            var preset = Path.Combine(Root, "prefix", "node_modules", "@deepseek-ai", "dsh", "config", "agent-presets", "standard", "agent.cordis.yml");
            if (!File.Exists(preset))
                preset = Path.Combine(Root, "prefix", "lib", "node_modules", "@deepseek-ai", "dsh", "config", "agent-presets", "standard", "agent.cordis.yml");
            RewriteSkillDirFile(preset, cache);
        }
        catch { }
    }

    private static void RewriteSkillDirFile(string path, string deskSkills)
    {
        if (!File.Exists(path)) return;
        var text = File.ReadAllText(path);
        var next = text.Replace("__DESK_SKILLS__", deskSkills);
        next = Regex.Replace(next, @"(?m)^\s+- .*/_skills\s*$", "");
        next = Regex.Replace(next, @"(?m)^\s+- _skills\s*$", "");
        if (next != text) File.WriteAllText(path, next);
    }

    private static string Rpc(string method, string payloadJson)
    {
        var body = "{\"type\":\"client-request\",\"rpcId\":\"" + Guid.NewGuid().ToString() + "\",\"method\":\"" + method + "\",\"payload\":" + payloadJson + "}";
        var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + DeskPort + "/api/" + method);
        req.Method = "POST";
        req.ContentType = "application/json; charset=utf-8";
        req.Timeout = 15000;
        var raw = Encoding.UTF8.GetBytes(body);
        req.ContentLength = raw.Length;
        using (var s = req.GetRequestStream()) s.Write(raw, 0, raw.Length);
        using (var resp = (HttpWebResponse)req.GetResponse())
        using (var sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
        {
            return sr.ReadToEnd();
        }
    }

    internal static void WaitTask(Task t)
    {
        WaitTask(t, -1);
    }

    // false: still not done after ms (ms < 0: no limit).
    internal static bool WaitTask(Task t, int ms)
    {
        var end = DateTime.UtcNow.AddMilliseconds(ms < 0 ? int.MaxValue : ms);
        while (!t.IsCompleted)
        {
            if (ms >= 0 && DateTime.UtcNow > end) return false;
            Application.DoEvents();
            System.Threading.Thread.Sleep(40);
        }
        if (t.Exception != null)
            throw t.Exception.InnerException ?? (Exception)t.Exception;
        return true;
    }
}

internal sealed class LoginHit
{
    public string Login;
    public string Role;
    public string Dept;
    public string Personal;
    public string Org;
    public string TsAuth;
    public string SmbUser;
    public string SmbPass;
    // Per-person gateway token, issued at sign-in. Empty against a server
    // that has not been updated yet, in which case the legacy shared string
    // is used so an old server and a new client still talk.
    public string GwToken;
    // company-login-remember-v1: this computer's device token, when the sign-in asked to be remembered.
    public string RememberToken;
    // company-desk-server-mode-v1: the person's desk runs on the company server (server/desk_hub.js).
    public bool ServerDesk;
}

internal sealed class ShellForm : Form
{
    private readonly Panel _login = new Panel();
    private readonly TextBox _user = new TextBox();
    private readonly TextBox _pass = new TextBox();
    private readonly Button _go = new Button();
    private readonly Label _err = new Label();
    // company-login-sms-v1 / company-login-remember-v1: 账号密码 or 手机验证码, and 30 天内免登录.
    private readonly Label _uLab = new Label();
    private readonly Label _pLab = new Label();
    private readonly LinkLabel _tabPwd = new LinkLabel();
    private readonly LinkLabel _tabSms = new LinkLabel();
    private readonly Button _codeBtn = new Button();
    private readonly CheckBox _remember = new CheckBox();
    private readonly System.Windows.Forms.Timer _codeTimer = new System.Windows.Forms.Timer();
    private int _codeLeft;
    private string _mode = "password";
    private WebView2 _web;
    // company-login-page-v1: the sign-in as login.html (the Mac's page too) over the native one, when WebView2 is here.
    private WebView2 _loginWeb;
    private string _loginNote = "";
    private string _authUser = "";
    private string _authPass = "";
    private string _personal = "";
    private string _org = "";
    private Process _leaseWatch;
    // company-desk-server-mode-v1: this sign-in's desk is on the company server; _relay is this computer's relay to it.
    private bool _serverDesk;
    private Process _relay;
    private System.Windows.Forms.Timer _logoutWatch;

    public ShellForm()
    {
        Text = "TDHarness";
        Width = 1280;
        Height = 800;
        StartPosition = FormStartPosition.CenterScreen;
        Font = new Font("Microsoft YaHei", 10);
        MinimumSize = new Size(900, 600);
        _login.Dock = DockStyle.Fill;
        var box = new Panel();
        box.Width = 400;
        box.Height = 260;
        var title = new Label();
        title.Text = "登录本机 Agent";
        title.AutoSize = true;
        title.Font = new Font("Microsoft YaHei", 14, FontStyle.Bold);
        title.Location = new Point(24, 18);
        _tabPwd.Text = "账号密码登录";
        _tabPwd.AutoSize = true;
        _tabPwd.Location = new Point(24, 56);
        _tabPwd.LinkClicked += delegate { SetMode("password"); };
        _tabSms.Text = "手机验证码登录";
        _tabSms.AutoSize = true;
        _tabSms.Location = new Point(140, 56);
        _tabSms.LinkClicked += delegate { SetMode("sms"); };
        var uLab = _uLab;
        uLab.Text = "账号";
        uLab.AutoSize = true;
        uLab.Location = new Point(24, 84);
        _user.Width = 350;
        _user.Location = new Point(24, 108);
        try
        {
            var last = File.ReadAllText(Path.Combine(AppHost.Rc8Dir(), "last.login")).Trim();
            if (Regex.IsMatch(last, @"^[A-Za-z0-9._@-]{1,64}$")) _user.Text = last;
        }
        catch { }
        var pLab = _pLab;
        pLab.Text = "密码";
        pLab.AutoSize = true;
        pLab.Location = new Point(24, 140);
        _pass.Width = 350;
        _pass.UseSystemPasswordChar = true;
        _pass.Location = new Point(24, 164);
        _codeBtn.Text = "获取验证码";
        _codeBtn.Width = 112;
        _codeBtn.Height = 27;
        _codeBtn.Location = new Point(262, 163);
        _codeBtn.Visible = false;
        _codeBtn.Click += delegate { SendCode(); };
        _codeTimer.Interval = 1000;
        _codeTimer.Tick += delegate
        {
            _codeLeft--;
            if (_codeLeft <= 0)
            {
                _codeTimer.Stop();
                _codeBtn.Text = "重新获取";
                _codeBtn.Enabled = true;
            }
            else _codeBtn.Text = "重新获取(" + _codeLeft + ")";
        };
        _remember.Text = "30 天内这台电脑免登录";
        _remember.AutoSize = true;
        _remember.Checked = true;
        _remember.Location = new Point(24, 198);
        _go.Text = "登录";
        _go.Width = 350;
        _go.Height = 36;
        _go.Location = new Point(24, 226);
        var notice = new Label();
        // LOGIN_SHARE_NOT_UPLOAD
        notice.Text = "工作区和对话都在公司共享盘上，不另外上传。会操作你指定的已打开标签页；点击和导航第一次要你点头。Cookie 不上公司网关。聊天在本窗口，不要用 Chrome 侧栏再开一套对话。";
        notice.AutoSize = true;
        notice.MaximumSize = new Size(350, 0);
        notice.ForeColor = Color.FromArgb(90, 90, 90);
        notice.Location = new Point(24, 270);
        _err.AutoSize = true;
        _err.ForeColor = Color.FromArgb(217, 45, 32);
        _err.Location = new Point(24, 370);
        _err.MaximumSize = new Size(350, 0);
        box.Height = 430;
        box.Controls.Add(title);
        box.Controls.Add(_tabPwd);
        box.Controls.Add(_tabSms);
        box.Controls.Add(_codeBtn);
        box.Controls.Add(_remember);
        box.Controls.Add(uLab);
        box.Controls.Add(_user);
        box.Controls.Add(pLab);
        box.Controls.Add(_pass);
        box.Controls.Add(_go);
        box.Controls.Add(notice);
        box.Controls.Add(_err);
        _login.Controls.Add(box);
        _login.Resize += delegate
        {
            box.Left = Math.Max(0, (_login.Width - box.Width) / 2);
            box.Top = Math.Max(0, (_login.Height - box.Height) / 2);
        };
        Controls.Add(_login);
        _err.TextChanged += delegate { PushLoginState(); };
        AcceptButton = _go;
        _go.Click += delegate { SignIn(); };
        // company-login-sms-v1: open in the way this computer signed in last (a phone kept: 手机验证码).
        SetMode(File.Exists(Path.Combine(AppHost.Rc8Dir(), "last.phone")) ? "sms" : "password");
        FormClosing += delegate
        {
            if (_logoutWatch != null)
            {
                try { _logoutWatch.Stop(); _logoutWatch.Dispose(); } catch { }
                _logoutWatch = null;
            }
            AppHost.ClearLogin();
            var closingWatch = _leaseWatch;
            _leaseWatch = null;
            _relay = null;
            if (!_serverDesk) AppHost.QuitLease(_personal, _org, closingWatch);
            AppHost.StopDeskNode();
        };
        Shown += delegate
        {
            box.Left = Math.Max(0, (_login.Width - box.Width) / 2);
            box.Top = Math.Max(0, (_login.Height - box.Height) / 2);
            _err.ForeColor = Color.FromArgb(90, 90, 90);
            _err.Text = "正在接通公司网…";
            // company-login-page-v1: WebView2 already here (most opens): the page from the start, no native flash.
            ShowLoginPage();
            var boot = new Thread(new ThreadStart(delegate
            {
                try { AppHost.EnsureCompanyNet(); }
                catch (Exception ex) { AppHost.Log("ts-boot " + ex.Message); }
                try { EnsureWebView2(); }
                catch (Exception wvEx) { AppHost.Log("webview2-boot " + wvEx.Message); }
                try { BeginInvoke(new Action(delegate { if (!IsDisposed && _web == null) ShowLoginPage(); })); }
                catch { }
                try { CheckForUpdate(); }
                catch (Exception upEx) { AppHost.Log("update-check " + upEx.Message); ShowNote("", false); }
                // company-login-remember-v1: a computer signed in within 30 days goes straight in.
                try { BeginInvoke(new Action(delegate { if (!IsDisposed && _web == null) AutoResume(); })); }
                catch { }
            }));
            boot.IsBackground = true;
            boot.Start();
        };
    }

    // company-compat-v1：窗口要微软 WebView2。没有就从公司服务器取微软的安装器装上（当前用户，不要管理员），
    // 不等到登录成功后才报 webview2-missing。
    private void EnsureWebView2()
    {
        var have = DeskPrereq.WebView2Version();
        if (have.Length > 0) { AppHost.Log("webview2 " + have); return; }
        ShowNote("正在安装微软 WebView2 组件（第一次需要，约一两分钟）…", false);
        var ok = DeskPrereq.InstallWebView2(DeskPrereq.WebView2InstallerUrl(global::Site.ZipUrl), AppHost.Log, 600000);
        AppHost.Log("webview2 " + (ok ? DeskPrereq.WebView2Version() : "missing"));
        ShowNote(ok ? "" : "这台电脑缺微软 WebView2 组件，自动安装没成功。请联系管理员，或从微软官网下载「WebView2 Runtime」装上后再打开。", !ok);
    }

    // Runs on the boot thread. Only the dialog and the label touch the UI.
    private void CheckForUpdate()
    {
        ShowNote("正在检查是否有新版…", false);
        AppHost.Log("tree-check skip-on-login");
        if (AppHost.BootLacksWinJunction())
        {
            AppHost.Log("update-force-junction");
            RunUpdate("正在修复本机安装…");
            return;
        }
        var so = AppHost.CheckServedUpdate();
        if (so.IndexOf("UPDATE_AVAILABLE=1") < 0)
        {
            ShowNote("", false);
            return;
        }
        var served = "";
        var m = Regex.Match(so, @"SERVED_MARK=([0-9a-f]{32})");
        if (m.Success) served = m.Groups[1].Value;
        var reason = AppHost.UpdateReason(so);
        var ask = reason.Length > 0
            ? "这台电脑缺少新版的部分组件（" + reason.Substring("incomplete:".Length) + "），需要补装一次。\n\n是 = 现在补装\n否 = 稍后再说\n取消 = 退出"
            : "公司已发新版。\n\n点「是」一键更新，不用打开下载页。\n\n是 = 现在更新\n否 = 稍后再说\n取消 = 退出";
        // company-login-page-v1 (the user, 2026-11-24: 「更新什么的这些弹窗能省则省，更新也做到 UI 里」): with the sign-in page
        // up, the update just runs and its progress is on the page's waiting card; the question stays for the native window.
        // company-no-dialogs-v1: no question either way; the native window shows the progress in its status line.
        var dr = DialogResult.Yes;
        AppHost.Log("update-auto " + (ask.Length > 0 ? "yes" : ""));
        if (dr == DialogResult.Cancel)
        {
            BeginInvoke(new Action(delegate { Close(); }));
            return;
        }
        if (dr == DialogResult.No)
        {
            if (served.Length == 32) AppHost.DeferServedUpdate(served);
            AppHost.Log("update-later");
            ShowNote("", false);
            return;
        }
        RunUpdate("正在准备更新…");
    }

    // Download and install with the window alive: the label shows MB / files.
    private void RunUpdate(string first)
    {
        SetLoginEnabled(false);
        ShowNote(first, false);
        PushWait(first);
        bool installed;
        try
        {
            installed = AppHost.RestoreProductSettled(delegate(string line)
            {
                var text = AppHost.ProgressText(line);
                if (text.Length > 0) { ShowNote(text, false); PushWait(text); }
            }, delegate
            {
                ShowNote("服务器正在发布新版本，一分钟后重新下载…", false);
                PushWait("服务器正在发布新版本，一分钟后重新下载…");
            });
        }
        catch (Exception ex)
        {
            AppHost.Log("update-restore-fail " + ex.Message);
            PushWait("");
            ShowNote("更新没完成（" + ex.Message + "），先用现在这版登录。", true);
            SetLoginEnabled(true);
            return;
        }
        if (!installed)
        {
            PushWait("");
            ShowNote("服务器正在发布新版本，这次先用现在这版登录，下次打开再更新。", false);
            SetLoginEnabled(true);
            return;
        }
        ShowNote("更新完成，正在重新打开…", false);
        PushWait("更新完成，正在重新打开…");
        Thread.Sleep(800);
        AppHost.RelaunchSelf();
    }

    private void ShowNote(string text, bool error)
    {
        try
        {
            BeginInvoke(new Action(delegate
            {
                _err.ForeColor = error ? Color.FromArgb(217, 45, 32) : Color.FromArgb(90, 90, 90);
                _err.Text = text;
                if (!error && text.Length == 0) _err.ForeColor = Color.FromArgb(217, 45, 32);
            }));
        }
        catch { }
    }

    private void SetLoginEnabled(bool on)
    {
        try
        {
            BeginInvoke(new Action(delegate
            {
                _go.Enabled = on;
                _user.Enabled = on;
                _pass.Enabled = on;
                _codeBtn.Enabled = on && _codeLeft <= 0;
            }));
        }
        catch { }
    }

    // company-login-sms-v1: the two ways in. The account box holds the phone number in 手机验证码.
    private void SetMode(string mode)
    {
        _mode = mode == "sms" ? "sms" : "password";
        var sms = _mode == "sms";
        _uLab.Text = sms ? "手机号（花名册里登记的）" : "账号";
        _pLab.Text = sms ? "验证码" : "密码";
        _pass.Text = "";
        _pass.UseSystemPasswordChar = !sms;
        _pass.Width = sms ? 230 : 350;
        _codeBtn.Visible = sms;
        _tabPwd.LinkColor = sms ? Color.FromArgb(37, 99, 235) : Color.FromArgb(20, 20, 20);
        _tabSms.LinkColor = sms ? Color.FromArgb(20, 20, 20) : Color.FromArgb(37, 99, 235);
        var last = "";
        try { last = File.ReadAllText(Path.Combine(AppHost.Rc8Dir(), sms ? "last.phone" : "last.login")).Trim(); }
        catch { }
        _user.Text = Regex.IsMatch(last, sms ? @"^[0-9+]{11,14}$" : @"^[A-Za-z0-9._@-]{1,64}$") ? last : "";
        _err.Text = "";
        if (_user.Text.Length > 0) _pass.Focus(); else _user.Focus();
    }

    private static string Digits(string s)
    {
        return Regex.Replace(s ?? "", @"[^0-9]", "");
    }

    private void SendCode()
    {
        var phone = Digits(_user.Text);
        if (phone.Length == 13 && phone.StartsWith("86")) phone = phone.Substring(2);
        if (!Regex.IsMatch(phone, @"^1[3-9][0-9]{9}$"))
        {
            _err.ForeColor = Color.FromArgb(217, 45, 32);
            _err.Text = "请填 11 位手机号";
            return;
        }
        _codeBtn.Enabled = false;
        _err.ForeColor = Color.FromArgb(90, 90, 90);
        _err.Text = "正在发送验证码…";
        Application.DoEvents();
        try { AppHost.EnsureCompanyNet(); }
        catch (Exception tsEx) { AppHost.Log("ts " + tsEx.Message); }
        string text;
        var code = AppHost.PostLoginJson("/sms-code", "{\"phone\":\"" + phone + "\"}", out text);
        var error = AppHost.JsonField(text, "error");
        if (code == 200)
        {
            _err.Text = "验证码已发送，5 分钟内有效。收不到请确认这个号码已登记在公司花名册里。";
            try { File.WriteAllText(Path.Combine(AppHost.Rc8Dir(), "last.phone"), phone + "\n"); } catch { }
            StartCountdown(60);
            _pass.Focus();
            return;
        }
        _err.ForeColor = Color.FromArgb(217, 45, 32);
        var hint = AppHost.JsonField(text, "hint");
        if (code == 0)
        {
            var netHint = AppHost.CompanyNetHint();
            _err.Text = netHint.Length > 0 ? netHint : AppHost.NetDownText("连不上公司网，请稍后再试");
        }
        else _err.Text = hint.Length > 0 ? hint : "验证码没发出去（" + code + "），请稍后再试";
        if (error == "wait")
        {
            int wait;
            StartCountdown(int.TryParse(AppHost.JsonField(text, "wait"), out wait) && wait > 0 ? wait : 60);
            return;
        }
        _codeBtn.Enabled = true;
        if (error == "sms-off") SetMode("password");
    }

    private void StartCountdown(int secs)
    {
        _codeLeft = secs;
        _codeBtn.Enabled = false;
        _codeBtn.Text = "重新获取(" + secs + ")";
        _codeTimer.Stop();
        _codeTimer.Start();
    }

    // company-login-remember-v1: straight in with this computer's remembered sign-in (after the update check).
    private void AutoResume()
    {
        var tok = AppHost.LoadRemember();
        if (tok.Length == 0) return;
        _go.Enabled = false;
        _err.ForeColor = Color.FromArgb(90, 90, 90);
        _err.Text = "正在自动登录…";
        Application.DoEvents();
        try
        {
            LoginHit hit = null;
            try { hit = AppHost.Resume(tok); }
            catch (WebException wex)
            {
                var answered = wex.Response as HttpWebResponse;
                var code = answered != null ? (int)answered.StatusCode : 0;
                _err.ForeColor = Color.FromArgb(217, 45, 32);
                if (code == 401 || code == 403)
                {
                    AppHost.ForgetRemember(false);
                    _err.Text = "登录已过期，请重新登录";
                    return;
                }
                var netHint = AppHost.CompanyNetHint();
                _err.Text = "自动登录没成功：" + (netHint.Length > 0 ? netHint : AppHost.NetDownText("连不上公司网")) + "。稍后点「登录」再试。";
                return;
            }
            catch { hit = null; }
            if (hit == null)
            {
                AppHost.ForgetRemember(false);
                _err.ForeColor = Color.FromArgb(217, 45, 32);
                _err.Text = "登录已过期，请重新登录";
                return;
            }
            EnterDesk(hit, "", true);
        }
        catch (Exception ex)
        {
            _err.ForeColor = Color.FromArgb(217, 45, 32);
            _err.Text = "打不开本机 Agent：" + AppHost.WithShareHint(ex.Message);
            AppHost.Log(ex.ToString());
        }
        finally
        {
            _go.Enabled = true;
        }
    }

    private void SignIn()
    {
        _err.ForeColor = Color.FromArgb(217, 45, 32);
        _err.Text = "";
        var user = _user.Text.Trim();
        var pass = _pass.Text;
        var sms = _mode == "sms";
        // Back at the sign-in with nothing typed (a seat lost, a stopped Agent): the remembered sign-in, if any.
        if (!sms && pass.Length == 0 && AppHost.LoadRemember().Length > 0)
        {
            AutoResume();
            return;
        }
        if (sms)
        {
            user = Digits(user);
            if (user.Length == 13 && user.StartsWith("86")) user = user.Substring(2);
            pass = Digits(pass);
            if (!Regex.IsMatch(user, @"^1[3-9][0-9]{9}$") || pass.Length != 6)
            {
                _err.Text = "请填手机号和 6 位验证码";
                return;
            }
        }
        else if (user.Length < 2 || pass.Length < 4)
        {
            _err.Text = "账号或密码不对";
            return;
        }
        _go.Enabled = false;
        Application.DoEvents();
        try
        {
            // JOIN_BEFORE_LOGIN
            _err.ForeColor = Color.FromArgb(90, 90, 90);
            _err.Text = "正在接通公司网…";
            Application.DoEvents();
            try { AppHost.EnsureCompanyNet(); }
            catch (Exception tsEx) { AppHost.Log("ts " + tsEx.Message); }
            _err.ForeColor = Color.FromArgb(217, 45, 32);
            _err.Text = "";
            Application.DoEvents();
            LoginHit hit;
            try { hit = sms ? AppHost.SmsLogin(user, pass, _remember.Checked) : AppHost.CheckLogin(user, pass, _remember.Checked); }
            catch (WebException wex)
            {
                // company-login-reason-v1: HttpWebRequest throws on 401 and 429 too. Those are the server's answer,
                // not a broken network: saying 连不上公司网 for a wrong password kept people retrying into the
                // 15-minute lock (2026-11-20, 梁风禾).
                var answered = wex.Response as HttpWebResponse;
                var code = answered != null ? (int)answered.StatusCode : 0;
                if (code == 401 || code == 403)
                {
                    _err.Text = sms ? "验证码不对或已过期，请重新获取" : "账号或密码不对";
                    return;
                }
                if (code == 429)
                {
                    _err.Text = sms ? "验证码输错太多次，请 15 分钟后再试，或用账号密码登录" : "登录失败次数太多，请 15 分钟后再试；忘了密码请找管理员重置";
                    return;
                }
                if (code >= 400)
                {
                    _err.Text = "服务器没有正常回应（" + code + "），请稍后再试；一直这样请找管理员";
                    return;
                }
                var netHint = AppHost.CompanyNetHint();
                _err.Text = netHint.Length > 0 ? netHint : AppHost.NetDownText("连不上公司网，请稍后再试");
                return;
            }
            catch { hit = null; }
            if (hit == null)
            {
                _err.Text = sms ? "验证码不对或已过期，请重新获取" : "账号或密码不对";
                return;
            }
            EnterDesk(hit, sms ? "" : pass, _remember.Checked);
        }
        catch (Exception ex)
        {
            _err.Text = "打不开本机 Agent：" + AppHost.WithShareHint(ex.Message);
            AppHost.Log(ex.ToString());
        }
        finally
        {
            _go.Enabled = true;
        }
    }

    // After any sign-in (password, text code, remembered): the share, the seat, the desk.
    private void EnterDesk(LoginHit hit, string pass, bool remember)
    {
        {
            if (!string.IsNullOrEmpty(hit.RememberToken)) AppHost.SaveRemember(hit.RememberToken);
            else if (!remember) AppHost.ForgetRemember(true);
            if (!AppHost.IsCompanyServer() && AppHost.WinFeatureOn("TDH_TUNNEL") && !AppHost.TunnelInstalledOk() && !AppHost.ViaEntry())
            {
                _err.ForeColor = Color.FromArgb(90, 90, 90);
                _err.Text = "正在安装公司专用网络（只需这一次）。Windows 问「是否允许此应用对你的设备进行更改」时请点「是」。";
                Application.DoEvents();
            }
            // company-employee-entry-v1: through the cloud entry neither the tunnel's enrolment nor the share is reached.
            var viaEntry = AppHost.ViaEntry();
            if (viaEntry) AppHost.Log("tunnel skip via-entry");
            else
            {
                try { AppHost.Log("tunnel " + AppHost.EnsureTunnel(hit.GwToken)); }
                catch (Exception tunEx) { AppHost.Log("tunnel " + tunEx.Message); }
            }
            _err.ForeColor = Color.FromArgb(217, 45, 32);
            _err.Text = "正在挂入公司盘…";
            Application.DoEvents();
            var serverDesk = AppHost.ServerDeskFor(hit);
            // company-desk-server-mode-v1: the desk on the server does not read the share from here; the share is still
            // mounted for Explorer, and its failing does not stop the desk.
            if (serverDesk && viaEntry) AppHost.Log("server-desk share skip via-entry");
            else if (serverDesk)
            {
                try { AppHost.EnsureShare(hit.SmbUser, hit.SmbPass); }
                catch (Exception shareEx) { AppHost.Log("server-desk share " + shareEx.Message); }
            }
            else AppHost.EnsureShare(hit.SmbUser, hit.SmbPass);
            // company-first-login-wait-v1：新员工第一次登录时，服务器刚建好他的共享盘账号，个人目录的授权
            // 可能还差几秒（服务器也会先等授权再回话，这里再兜一层）。先等，不直接报 workspace-missing。
            // company-desk-server-mode-v1: the desk on the server opens the person's folder there, not from this computer.
            if (!serverDesk && !string.IsNullOrEmpty(hit.Personal) && !Directory.Exists(hit.Personal))
            {
                _err.ForeColor = Color.FromArgb(90, 90, 90);
                _err.Text = "正在准备你的个人目录…";
                AppHost.Log("personal-wait " + hit.Personal);
                for (var i = 0; i < 30 && !Directory.Exists(hit.Personal); i++)
                {
                    Application.DoEvents();
                    Thread.Sleep(1000);
                }
                _err.ForeColor = Color.FromArgb(217, 45, 32);
                _err.Text = "";
            }
            if (!serverDesk && (string.IsNullOrEmpty(hit.Personal) || !Directory.Exists(hit.Personal)))
                throw new Exception("company-workspace-missing");
            _authUser = hit.Login;
            _authPass = pass;
            AppHost.PersistLogin(hit);
            _personal = hit.Personal;
            _org = hit.Org ?? "";
            _err.Text = "正在交接会话…";
            Application.DoEvents();
            AppHost.StopDeskNode();
            var oldWatch = _leaseWatch;
            _leaseWatch = null;                 // a watch we stop ourselves is not a seat lost (company-seat-back-v1)
            _relay = null;
            try { AppHost.QuitLease(hit.Personal, hit.Org, oldWatch); } catch { }
            _serverDesk = serverDesk;
            if (serverDesk)
            {
                // No seat, no kernel, no pinned workspaces here: the relay, the hub's answer, then the desk.
                _err.ForeColor = Color.FromArgb(90, 90, 90);
                _err.Text = "正在连接服务器上的工作台…";
                Application.DoEvents();
                var relay = AppHost.StartDeskRelay();
                _relay = relay;
                try { AppHost.WaitServerDesk(delegate(string text) { _err.Text = text; Application.DoEvents(); }); }
                catch
                {
                    _relay = null;
                    AppHost.StopDeskNode();
                    throw;
                }
                WatchRelay(relay);
                _err.Text = "";
                ShowDesk();
                WatchLogout();
                return;
            }
            AppHost.AcquireLease(hit.Personal, hit.Org);
            _err.Text = "正在打开本机 Agent…";
            Application.DoEvents();
            AppHost.StartDesk(hit.Personal, hit.GwToken);
            _leaseWatch = AppHost.StartLeaseWatch(hit.Personal, hit.Org);
            if (_leaseWatch != null)
            {
                // company-seat-back-v1 (2026-11-21, 小潘: his desktop sat on 「重新连接中」 after his laptop took the seat; the
                // user: the desktop signing in should simply put the laptop out). A desk that loses its seat, or whose
                // local Agent stops, goes back to the sign-in with the account filled in and says why; 登录 takes the
                // seat back on this computer (the other one is put out), the usual sign-in. No window left stuck.
                var watch = _leaseWatch;
                var t = new Thread(new ThreadStart(delegate
                {
                    try { watch.WaitForExit(); }
                    catch { return; }
                    var code = 0;
                    try { code = watch.ExitCode; } catch { }
                    try
                    {
                        BeginInvoke(new Action(delegate
                        {
                            if (!object.ReferenceEquals(_leaseWatch, watch)) return;     // a newer sign-in has its own
                            SeatLost(code == 3
                                ? "这个账号已在其他设备登录，这台电脑已退出。点「登录」就在这台电脑继续用，另一台会退出。"
                                : "这台电脑的 TDH 停了。点「登录」重新打开。");
                        }));
                    }
                    catch { }
                }));
                t.IsBackground = true;
                t.Start();
            }
            try { AppHost.PinWorkspaces(hit.Personal, hit.Org); }
            catch (Exception pinEx) { AppHost.Log("pin " + pinEx.Message); }
            ShowDesk();
            WatchLogout();
        }
    }

    // company-desk-server-mode-v1: the relay stopping is this computer's TDH stopping (as the lease watch says it for a
    // local desk): back to the sign-in, with the reason.
    private void WatchRelay(Process relay)
    {
        var t = new Thread(new ThreadStart(delegate
        {
            try { relay.WaitForExit(); }
            catch { return; }
            try
            {
                BeginInvoke(new Action(delegate
                {
                    if (!object.ReferenceEquals(_relay, relay)) return;     // stopped by us, or a newer sign-in's
                    SeatLost("这台电脑的 TDH 停了。点「登录」重新打开。");
                }));
            }
            catch { }
        }));
        t.IsBackground = true;
        t.Start();
    }

    // company-seat-back-v1: back to the sign-in, the account kept (the password only in memory, as it was), the reason said.
    private void SeatLost(string why)
    {
        if (_logoutWatch != null)
        {
            try { _logoutWatch.Stop(); _logoutWatch.Dispose(); } catch { }
            _logoutWatch = null;
        }
        _leaseWatch = null;
        _relay = null;
        AppHost.StopDeskNode();
        if (_web != null)
        {
            Controls.Remove(_web);
            try { _web.Dispose(); } catch { }
            _web = null;
        }
        if (_authUser.Length > 0) _user.Text = _authUser;
        if (_authPass.Length > 0) _pass.Text = _authPass;
        _err.ForeColor = Color.FromArgb(217, 45, 32);
        _err.Text = why;
        _go.Enabled = true;
        _login.Visible = true;
        _login.Enabled = true;
        _login.BringToFront();
        ShowLoginSurface();
        try { Activate(); } catch { }
        AppHost.Log("seat-lost " + why.Substring(0, Math.Min(12, why.Length)));
    }

    private void WatchLogout()
    {
        if (_logoutWatch != null)
        {
            try { _logoutWatch.Stop(); _logoutWatch.Dispose(); } catch { }
        }
        _logoutWatch = new System.Windows.Forms.Timer();
        _logoutWatch.Interval = 800;
        _logoutWatch.Tick += delegate
        {
            if (File.Exists(Path.Combine(AppHost.Rc8Dir(), "gw.token"))) return;
            LogoutToLogin();
        };
        _logoutWatch.Start();
    }

    private void LogoutToLogin()
    {
        if (_logoutWatch != null)
        {
            try { _logoutWatch.Stop(); _logoutWatch.Dispose(); } catch { }
            _logoutWatch = null;
        }
        // company-login-remember-v1: 退出登录 ends this computer's remembered sign-in too.
        AppHost.ForgetRemember(true);
        AppHost.ClearLogin();
        var oldWatch = _leaseWatch;
        _leaseWatch = null;
        _relay = null;
        if (!_serverDesk) AppHost.QuitLease(_personal, _org, oldWatch);
        AppHost.StopDeskNode();
        if (_web != null)
        {
            Controls.Remove(_web);
            try { _web.Dispose(); } catch { }
            _web = null;
        }
        _personal = "";
        _org = "";
        _pass.Text = "";
        _err.Text = "";
        _login.Visible = true;
        _login.Enabled = true;
        _login.BringToFront();
        ShowLoginSurface();
        AppHost.Log("logout-to-login");
    }

    // company-login-page-v1 (the user, 2026-11-24: 「登录窗口好丑」「把登录同步解决」): login.html (beside this exe; the
    // same page the Mac shows) in WebView2 over the native sign-in. The page only asks; every step is still the native
    // one (SendCode, SignIn, AutoResume): what the page typed goes into the native boxes and the native button is
    // pressed, and whatever the native status line says is sent to the page. No WebView2, no login.html, or any
    // failure here: the native sign-in stays, as before.
    // company-login-page-win-off-v1 (2026-11-25): the sign-in page in a WebView2 left the window empty on the office's
    // Windows desks the morning it first ran (it waited for WebView2 on the UI thread before anything else started, so
    // not even the update check ran; after a sign-in the desk's own WebView2 came up empty). The native sign-in, the one
    // these desks ran for weeks, until the page is proven on one of them.
    internal static bool WebLoginOn = Environment.GetEnvironmentVariable("TDH_WEB_LOGIN") == "1";

    private void ShowLoginPage()
    {
        if (!WebLoginOn) return;
        if (_loginWeb != null || _web != null) return;
        if (DeskPrereq.WebView2Version().Length == 0) return;
        var file = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "login.html");
        if (!File.Exists(file)) return;
        try
        {
            var html = File.ReadAllText(file, Encoding.UTF8);
            var w = new WebView2();
            w.Dock = DockStyle.Fill;
            w.Visible = false;
            Controls.Add(w);
            var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TDHarness", "webview");
            Directory.CreateDirectory(data);
            var envTask = CoreWebView2Environment.CreateAsync(null, data);
            AppHost.WaitTask(envTask);
            AppHost.WaitTask(w.EnsureCoreWebView2Async(envTask.Result));
            if (_web != null || IsDisposed) { Controls.Remove(w); w.Dispose(); return; }
            w.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            w.CoreWebView2.Settings.AreDevToolsEnabled = false;
            w.CoreWebView2.Settings.IsStatusBarEnabled = false;
            w.CoreWebView2.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e) { e.Handled = true; };
            w.CoreWebView2.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e)
            {
                if (e.Uri.StartsWith("data:", StringComparison.OrdinalIgnoreCase) || e.Uri.StartsWith("about:", StringComparison.OrdinalIgnoreCase)) return;
                e.Cancel = true;
            };
            w.CoreWebView2.WebMessageReceived += delegate(object sender, CoreWebView2WebMessageReceivedEventArgs e)
            {
                string msg;
                try { msg = e.TryGetWebMessageAsString(); }
                catch { return; }
                LoginStep(msg);
            };
            w.CoreWebView2.NavigationCompleted += delegate
            {
                if (_web != null) return;
                w.Visible = true;
                w.BringToFront();
                PushLoginState();
            };
            _loginWeb = w;
            w.CoreWebView2.NavigateToString(html);
            AppHost.Log("login-page on");
        }
        catch (Exception ex)
        {
            AppHost.Log("login-page off " + ex.Message);
            if (_loginWeb != null) { try { Controls.Remove(_loginWeb); _loginWeb.Dispose(); } catch { } }
            _loginWeb = null;
        }
    }

    private void ShowLoginSurface()
    {
        if (_loginWeb == null) return;
        _loginWeb.Visible = true;
        _loginWeb.BringToFront();
        PushLoginState();
    }

    private static string JsonText(string s)
    {
        var sb = new StringBuilder("\"");
        foreach (var ch in s ?? "")
        {
            if (ch == '"' || ch == '\\') sb.Append('\\').Append(ch);
            else if (ch < ' ') sb.Append("\\u").Append(((int)ch).ToString("x4"));
            else sb.Append(ch);
        }
        return sb.Append('"').ToString();
    }

    private bool ErrIsBad()
    {
        var c = _err.ForeColor;
        return c.R > 150 && c.G < 120;
    }

    private void PostToLogin(string json)
    {
        if (_loginWeb == null || _loginWeb.CoreWebView2 == null) return;
        try { _loginWeb.CoreWebView2.PostWebMessageAsString(json); }
        catch { }
    }

    // The page's waiting card (an update's progress); "" puts the form back. Any thread.
    private void PushWait(string text)
    {
        if (_loginWeb == null) return;
        try { BeginInvoke(new Action(delegate { PostToLogin("{\"type\":\"state\",\"wait\":" + JsonText(text) + ",\"waitSub\":\"\"}"); })); }
        catch { }
    }

    // The native status line, as the page shows it (also each step's 正在… while a sign-in runs).
    private void PushLoginState()
    {
        if (_loginWeb == null || !_loginWeb.Visible) return;
        var text = _err.Text ?? "";
        PostToLogin("{\"type\":\"state\",\"msg\":" + JsonText(text) + ",\"bad\":" + (ErrIsBad() && text.Length > 0 ? "true" : "false") + "}");
    }

    private void LoginStep(string msg)
    {
        var id = AppHost.JsonField(msg, "id");
        var step = AppHost.JsonField(msg, "step");
        if (!Regex.IsMatch(id, @"^m[0-9]{1,9}$")) return;
        string reply;
        try { reply = LoginStepReply(step, msg); }
        catch (Exception ex)
        {
            AppHost.Log("login-page step " + ex.Message);
            reply = "\"ok\":false,\"msg\":" + JsonText("本机登录出错了，请重新打开 TDHarness。");
        }
        PostToLogin("{\"id\":\"" + id + "\"," + reply + "}");
    }

    private string LoginStepReply(string step, string msg)
    {
        if (step == "hello")
        {
            string lastLogin = "", lastPhone = "";
            try { lastLogin = File.ReadAllText(Path.Combine(AppHost.Rc8Dir(), "last.login")).Trim(); } catch { }
            try { lastPhone = File.ReadAllText(Path.Combine(AppHost.Rc8Dir(), "last.phone")).Trim(); } catch { }
            if (!Regex.IsMatch(lastLogin, @"^[A-Za-z0-9._@-]{1,64}$")) lastLogin = "";
            if (!Regex.IsMatch(lastPhone, @"^[0-9+]{11,14}$")) lastPhone = "";
            var text = _err.Text ?? "";
            return "\"ok\":true,\"lastLogin\":" + JsonText(lastLogin) + ",\"lastPhone\":" + JsonText(lastPhone)
                + ",\"mode\":" + JsonText(lastPhone.Length > 0 || lastLogin.Length == 0 ? "sms" : "pwd")
                + ",\"msg\":" + JsonText(text) + ",\"bad\":" + (ErrIsBad() && text.Length > 0 ? "true" : "false");
        }
        var data = msg;
        var remember = AppHost.JsonField(data, "remember") != "false";
        if (step == "sms-code")
        {
            _mode = "sms";
            _user.Text = AppHost.JsonField(data, "phone");
            SendCode();
            var text = _err.Text ?? "";
            if (text.StartsWith("验证码已发送")) return "\"ok\":true";
            return "\"ok\":false,\"smsOff\":" + (_mode == "password" ? "true" : "false") + ",\"msg\":" + JsonText(text.Length > 0 ? text : "验证码没发出去，请稍后再试。");
        }
        if (step == "sms" || step == "password")
        {
            _mode = step == "sms" ? "sms" : "password";
            _user.Text = step == "sms" ? AppHost.JsonField(data, "phone") : AppHost.JsonField(data, "user");
            _pass.Text = step == "sms" ? AppHost.JsonField(data, "code") : AppHost.JsonField(data, "pass");
            _remember.Checked = remember;
            data = null;
            SignIn();
            _pass.Text = "";
            if (_web != null && !_login.Visible) return "\"ok\":true";
            var text = _err.Text ?? "";
            return "\"ok\":false,\"msg\":" + JsonText(text.Length > 0 ? text : "登录没有成功，请再试一次。");
        }
        return "\"ok\":false,\"msg\":" + JsonText("不认识这一步。");
    }

    private void ShowDesk()
    {
        // company-desk-show-safe-v1 (2026-11-25): the desk's WebView2 is made ready behind the sign-in, and the sign-in is
        // put away only then. Before, it was hidden first: a WebView2 that failed or never came up left an empty window
        // (the error went to a label nobody could see). Now the sign-in stays, with the reason.
        var web = new WebView2();
        web.Dock = DockStyle.Fill;
        web.Visible = false;
        Controls.Add(web);
        var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "TDHarness", "webview");
        Directory.CreateDirectory(data);
        try
        {
            var envTask = CoreWebView2Environment.CreateAsync(null, data);
            if (!AppHost.WaitTask(envTask, 60000)) throw new TimeoutException("webview2-env-timeout");
            var ready = web.EnsureCoreWebView2Async(envTask.Result);
            if (!AppHost.WaitTask(ready, 60000)) throw new TimeoutException("webview2-init-timeout");
        }
        catch (Exception ex)
        {
            AppHost.Log("desk-webview " + ex.Message);
            try { Controls.Remove(web); web.Dispose(); } catch { }
            throw new Exception("这台电脑的微软 WebView2 组件没能打开（" + ex.Message + "）。请重启电脑后再打开 TDHarness；还不行请联系管理员");
        }
        _web = web;
        _login.Visible = false;
        _login.Enabled = false;
        if (_loginWeb != null) _loginWeb.Visible = false;
        _web.Visible = true;
        _web.BringToFront();
        _web.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
        _web.CoreWebView2.Settings.AreDevToolsEnabled = false;
        // The desk window shows the desk and nothing else. A page that asks for a
        // new window (an external link, the browser panel's "open outside"
        // button) used to be loaded into this window, which replaced the whole
        // desk with that page and left no way back. Such pages, and any attempt to
        // move this window off the desk, open in the system browser instead.
        _web.CoreWebView2.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            e.Handled = true;
            AppHost.OpenOutside(e.Uri, "new-window");
        };
        _web.CoreWebView2.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (AppHost.IsDeskUrl(e.Uri)) return;
            e.Cancel = true;
            AppHost.OpenOutside(e.Uri, "navigation");
        };
        // company-chat-voice-v1: the chat (its page on this machine's own relay, 127.0.0.1) records voice messages; the
        // microphone is allowed there without WebView2's own question each time. company-meet-v1: so does the desk's own
        // page (见客 records the meeting). Anything else keeps the default.
        _web.CoreWebView2.PermissionRequested += delegate(object sender, CoreWebView2PermissionRequestedEventArgs e)
        {
            if (e.PermissionKind == CoreWebView2PermissionKind.Microphone && (AppHost.IsLocalChatUrl(e.Uri) || AppHost.IsDeskUrl(e.Uri)))
                e.State = CoreWebView2PermissionState.Allow;
        };
        // company-meet-v1 (the site, 2026-12-04: a case's picture 「要全屏」): a page element asking for fullscreen (the
        // case viewer) gets the whole screen: no border, no title bar, the window over the taskbar; back as it was after.
        FormBorderStyle fsBorder = FormBorderStyle;
        FormWindowState fsState = WindowState;
        bool fsOn = false;
        _web.CoreWebView2.ContainsFullScreenElementChanged += delegate(object sender, object e)
        {
            bool want = _web.CoreWebView2.ContainsFullScreenElement;
            if (want == fsOn) return;
            fsOn = want;
            if (want)
            {
                fsBorder = FormBorderStyle;
                fsState = WindowState;
                if (WindowState == FormWindowState.Maximized) WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                WindowState = FormWindowState.Maximized;
            }
            else
            {
                FormBorderStyle = fsBorder;
                WindowState = fsState;
            }
        };
        // company-desk-server-mode-v1: the relay's page has no start token of this computer's to wait for (the hub hands
        // the kernel's on the first GET /); a web-runtime.out left by an earlier local desk must not be read.
        _web.CoreWebView2.Navigate(_serverDesk ? AppHost.BareDeskUrl() : AppHost.WaitDeskNavigateUrl(8000));
    }
}
