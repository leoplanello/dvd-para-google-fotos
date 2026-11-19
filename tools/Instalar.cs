// "Instalar.exe": roda o instalador (scripts\instalar.ps1) numa janela amigavel.
using System;
using System.Diagnostics;
using System.IO;

static class Instalar
{
    static int Main(string[] args)
    {
        string dir = AppDomain.CurrentDomain.BaseDirectory;
        string script = Path.Combine(dir, "scripts", "instalar.ps1");
        if (!File.Exists(script)) { Console.WriteLine("Nao achei scripts\\instalar.ps1. Copie a pasta inteira do programa."); Console.ReadKey(); return 1; }
        var psi = new ProcessStartInfo("powershell.exe",
            "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\" " + string.Join(" ", args))
        { WorkingDirectory = dir, UseShellExecute = false };
        var p = Process.Start(psi);
        p.WaitForExit();
        return p.ExitCode;
    }
}
