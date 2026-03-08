using System.Diagnostics;

namespace GitTools.Services;

public static class GitRunner
{
    /// <summary>Returns stdout, empty string on error (backward compat).</summary>
    public static string Run(string arguments, string workingDirectory, int timeoutMs = 30_000)
    {
        try
        {
            using var process = Start(arguments, workingDirectory);
            if (process == null) return "";
            var output = process.StandardOutput.ReadToEnd();
            process.WaitForExit(timeoutMs);
            return output;
        }
        catch
        {
            return "";
        }
    }

    /// <summary>Returns stdout, throws on non-zero exit or timeout.</summary>
    public static string RunOrThrow(string arguments, string workingDirectory, int timeoutMs = 60_000)
    {
        using var process = Start(arguments, workingDirectory)
            ?? throw new InvalidOperationException("Failed to start git process");

        var output = process.StandardOutput.ReadToEnd();
        var error = process.StandardError.ReadToEnd();

        if (!process.WaitForExit(timeoutMs))
        {
            try { process.Kill(); } catch { }
            throw new TimeoutException($"Git command timed out after {timeoutMs / 1000}s");
        }

        if (process.ExitCode != 0)
            throw new InvalidOperationException($"git {arguments.Split(' ')[0]} failed: {error.Trim()}");

        return output;
    }

    private static Process? Start(string arguments, string workingDirectory)
    {
        return Process.Start(new ProcessStartInfo
        {
            FileName = "git",
            Arguments = arguments,
            WorkingDirectory = workingDirectory,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            UseShellExecute = false,
            CreateNoWindow = true
        });
    }
}
