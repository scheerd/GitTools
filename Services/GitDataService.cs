using System.Diagnostics;
using GitTools.Models;

namespace GitTools.Services;

public class GitDataService
{
    private string _repoPath;

    public string RepoPath => _repoPath;

    public GitDataService(string repoPath)
    {
        _repoPath = repoPath;
    }

    public void SetRepoPath(string path)
    {
        var fullPath = Path.GetFullPath(path);
        if (!IsGitRepo(fullPath))
            throw new InvalidOperationException($"Not a git repository: {fullPath}");
        _repoPath = fullPath;
    }

    public bool IsGitRepo(string path)
    {
        if (!Directory.Exists(path)) return false;
        var result = RunGit("rev-parse --is-inside-work-tree", path);
        return result.Trim() == "true";
    }

    public GitData Export()
    {
        var currentBranch = RunGit("branch --show-current", _repoPath).Trim();
        var headCommit = RunGit("rev-parse --short HEAD", _repoPath).Trim();

        // Get all commits
        var logLines = RunGit("log --all --format=\"%h|%P|%s|%D|%ai\"", _repoPath)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries);

        var commits = new List<GitCommit>();
        foreach (var line in logLines)
        {
            var parts = line.Split('|', 5);
            if (parts.Length < 5) continue;

            var parentsFull = parts[1].Trim();
            var parentsShort = new List<string>();
            if (!string.IsNullOrEmpty(parentsFull))
            {
                foreach (var p in parentsFull.Split(' ', StringSplitOptions.RemoveEmptyEntries))
                {
                    var shortHash = RunGit($"rev-parse --short {p}", _repoPath).Trim();
                    if (!string.IsNullOrEmpty(shortHash))
                        parentsShort.Add(shortHash);
                }
            }

            commits.Add(new GitCommit
            {
                Hash = parts[0].Trim(),
                Parents = parentsShort,
                Message = parts[2].Trim(),
                Refs = parts[3].Trim(),
                Date = parts[4].Trim()
            });
        }

        // Get local branches
        var branches = new List<GitBranch>();
        var branchLines = RunGit("branch --format=\"%(refname:short)|%(objectname:short)\"", _repoPath)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries);
        foreach (var line in branchLines)
        {
            var parts = line.Split('|', 2);
            if (parts.Length == 2)
                branches.Add(new GitBranch { Name = parts[0].Trim(), Tip = parts[1].Trim(), Remote = false });
        }

        // Get remote branches
        var remoteBranchLines = RunGit("branch -r --format=\"%(refname:short)|%(objectname:short)\"", _repoPath)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries);
        foreach (var line in remoteBranchLines)
        {
            var parts = line.Split('|', 2);
            if (parts.Length == 2)
            {
                var name = parts[0].Trim();
                if (!name.EndsWith("/HEAD"))
                    branches.Add(new GitBranch { Name = name, Tip = parts[1].Trim(), Remote = true });
            }
        }

        // Compute ahead/behind
        var aheadBehind = new List<AheadBehind>();
        var localBranchNames = RunGit("branch --format=\"%(refname:short)\"", _repoPath)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries);
        foreach (var br in localBranchNames)
        {
            var brName = br.Trim();
            var upstream = RunGit($"rev-parse --abbrev-ref \"{brName}@{{upstream}}\"", _repoPath).Trim();
            if (string.IsNullOrEmpty(upstream) || upstream.StartsWith("fatal")) continue;

            var ab = RunGit($"rev-list --left-right --count \"{brName}...{upstream}\"", _repoPath).Trim();
            if (string.IsNullOrEmpty(ab)) continue;

            var abParts = ab.Split('\t', StringSplitOptions.RemoveEmptyEntries);
            if (abParts.Length == 2 && int.TryParse(abParts[0], out var ahead) && int.TryParse(abParts[1], out var behind))
            {
                aheadBehind.Add(new AheadBehind
                {
                    Branch = brName,
                    Upstream = upstream,
                    Ahead = ahead,
                    Behind = behind
                });
            }
        }

        return new GitData
        {
            RepoPath = _repoPath,
            RepoName = Path.GetFileName(_repoPath),
            CurrentBranch = currentBranch,
            HeadCommit = headCommit,
            ExportTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"),
            Commits = commits,
            Branches = branches,
            AheadBehind = aheadBehind
        };
    }

    private static string RunGit(string arguments, string workingDirectory)
    {
        try
        {
            var psi = new ProcessStartInfo
            {
                FileName = "git",
                Arguments = arguments,
                WorkingDirectory = workingDirectory,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                UseShellExecute = false,
                CreateNoWindow = true
            };

            using var process = Process.Start(psi);
            if (process == null) return "";

            var output = process.StandardOutput.ReadToEnd();
            process.WaitForExit(30_000);
            return output;
        }
        catch
        {
            return "";
        }
    }
}
