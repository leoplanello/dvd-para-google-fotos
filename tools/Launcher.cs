// "DVD para Google Fotos.exe": liga o programa em segundo plano (se ainda nao estiver ligado)
// e abre o painel numa janela propria. Sem console, sem passos manuais.
using System;
using System.Diagnostics;
using System.IO;
using System.Net.Sockets;
using System.Threading;
using System.Windows.Forms;

static class Launcher
{
    const int Port = 4747;

    static bool Running()
    {
        try { using (var c = new TcpClient()) { var r = c.BeginConnect("127.0.0.1", Port, null, null); return r.AsyncWaitHandle.WaitOne(400) && c.Connected; } }
        catch { return false; }
    }

    static string FindNode()
    {
        // Node embutido no pacote (nao precisa instalar nada)
        string bundled = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "runtime", "node.exe");
        if (File.Exists(bundled)) return bundled;
        foreach (var dir in (Environment.GetEnvironmentVariable("PATH") ?? "").Split(';'))
        {
            try { var p = Path.Combine(dir.Trim(), "node.exe"); if (File.Exists(p)) return p; } catch { }
        }
        string[] fixedPaths = {
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "nodejs", "node.exe"),
            Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "nodejs", "node.exe"),
        };
        foreach (var p in fixedPaths) if (File.Exists(p)) return p;
        return null;
    }

    static string FindBrowser()
    {
        string pf = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);
        string pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        string[] c = {
            Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(local, @"Google\Chrome\Application\chrome.exe"),
            Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"),
            Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"),
        };
        foreach (var p in c) if (File.Exists(p)) return p;
        return null;
    }

    [STAThread]
    static void Main()
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string url = "http://localhost:" + Port;

        if (!Running())
        {
            string node = FindNode();
            if (node == null)
            {
                MessageBox.Show("O Node.js nao foi encontrado.\n\nDe dois cliques em \"Instalar\" para preparar tudo.",
                    "DVD para Google Fotos", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            var psi = new ProcessStartInfo(node, "server.js")
            {
                WorkingDirectory = dir, CreateNoWindow = true, UseShellExecute = false, WindowStyle = ProcessWindowStyle.Hidden,
            };
            Process.Start(psi);
            for (int i = 0; i < 60 && !Running(); i++) Thread.Sleep(250);
            if (!Running())
            {
                MessageBox.Show("O programa nao iniciou. Tente de novo ou rode \"Instalar\".", "DVD para Google Fotos",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
        }

        string browser = FindBrowser();
        try
        {
            if (browser != null) Process.Start(browser, "--app=" + url + " --start-maximized");
            else Process.Start(url);
        }
        catch { Process.Start(url); }
    }
}
