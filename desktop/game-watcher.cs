// Lightweight, local-only game launch watcher for the Windows installer.
// No game memory/files, network access, or input hooks: it only checks process names.
using System;
using System.Diagnostics;
using System.IO;
using System.Threading;

internal sealed class GameLaunchGate
{
    private bool seenGame;

    // One launch per game session; manually quitting OWPick mid-game is respected.
    public bool ShouldLaunch(bool gameRunning, bool appRunning)
    {
        if (!gameRunning) { seenGame = false; return false; }
        if (seenGame) return false;
        seenGame = true;
        return !appRunning;
    }
}

internal static class Program
{
    private static bool RunningInSession(string processName, int sessionId)
    {
        Process[] processes = Process.GetProcessesByName(processName);
        try
        {
            foreach (Process process in processes)
            {
                try { if (process.SessionId == sessionId) return true; }
                catch (InvalidOperationException) { }
                catch (System.ComponentModel.Win32Exception) { }
            }
            return false;
        }
        finally { foreach (Process process in processes) process.Dispose(); }
    }

    private static int SelfTest()
    {
        GameLaunchGate gate = new GameLaunchGate();
        if (gate.ShouldLaunch(false, false)) return 1;
        if (!gate.ShouldLaunch(true, false)) return 2;
        if (gate.ShouldLaunch(true, false)) return 3;
        if (gate.ShouldLaunch(false, false)) return 4;
        if (gate.ShouldLaunch(true, true)) return 5;
        if (gate.ShouldLaunch(true, false)) return 6;
        if (gate.ShouldLaunch(false, false)) return 7;
        if (!gate.ShouldLaunch(true, false)) return 8;
        return 0;
    }

    public static int Main(string[] args)
    {
        if (args.Length == 1 && args[0] == "--self-test") return SelfTest();
        if (args.Length != 1) return 10;

        string exe;
        try { exe = Path.GetFullPath(args[0]); }
        catch (Exception) { return 11; }
        if (!String.Equals(Path.GetFileName(exe), "OWPick.exe", StringComparison.OrdinalIgnoreCase))
            return 12;

        bool created;
        using (Mutex mutex = new Mutex(true, @"Local\OWPickGameWatcher", out created))
        {
            if (!created) return 0;
            int session = Process.GetCurrentProcess().SessionId;
            GameLaunchGate gate = new GameLaunchGate();

            // The scheduled task stops this process when its switch is disabled
            // or the program is being removed or updated.
            while (true)
            {
                try
                {
                    bool gameRunning = RunningInSession("Overwatch", session);
                    bool appRunning = RunningInSession("OWPick", session);
                    if (gate.ShouldLaunch(gameRunning, appRunning) && File.Exists(exe))
                    {
                        ProcessStartInfo info = new ProcessStartInfo(exe, "--hidden");
                        info.WorkingDirectory = Path.GetDirectoryName(exe);
                        info.UseShellExecute = false;
                        info.CreateNoWindow = true;
                        using (Process started = Process.Start(info)) { }
                    }
                }
                catch (Exception) { /* Keep watching; never interrupt the game. */ }
                Thread.Sleep(4000);
            }
        }
    }
}
