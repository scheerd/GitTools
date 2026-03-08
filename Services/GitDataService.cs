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

    public static bool IsGitRepo(string path)
    {
        if (!Directory.Exists(path)) return false;
        var result = GitRunner.Run("rev-parse --is-inside-work-tree", path);
        return result.Trim() == "true";
    }

    public GitData Export()
    {
        var currentBranch = GitRunner.Run("branch --show-current", _repoPath).Trim();
        var headCommit = GitRunner.Run("rev-parse --short HEAD", _repoPath).Trim();

        // Get all commits
        var logLines = GitRunner.Run("log --all --format=\"%h|%P|%s|%D|%ai|%an\"", _repoPath)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries);

        var commits = new List<GitCommit>();
        foreach (var line in logLines)
        {
            var parts = line.Split('|', 6);
            if (parts.Length < 5) continue;

            var parentsFull = parts[1].Trim();
            var parentsShort = new List<string>();
            if (!string.IsNullOrEmpty(parentsFull))
            {
                foreach (var p in parentsFull.Split(' ', StringSplitOptions.RemoveEmptyEntries))
                {
                    var shortHash = GitRunner.Run($"rev-parse --short {p}", _repoPath).Trim();
                    if (!string.IsNullOrEmpty(shortHash))
                        parentsShort.Add(shortHash);
                }
            }

            commits.Add(new GitCommit
            {
                Hash = parts[0].Trim(),
                Parents = parentsShort,
                Message = parts[2].Trim(),
                Author = parts.Length > 5 ? parts[5].Trim() : "",
                Refs = parts[3].Trim(),
                Date = parts[4].Trim()
            });
        }

        // Get local branches
        var branches = new List<GitBranch>();
        var branchLines = GitRunner.Run("branch --format=\"%(refname:short)|%(objectname:short)\"", _repoPath)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries);
        foreach (var line in branchLines)
        {
            var parts = line.Split('|', 2);
            if (parts.Length == 2)
                branches.Add(new GitBranch { Name = parts[0].Trim(), Tip = parts[1].Trim(), Remote = false });
        }

        // Get remote branches
        var remoteBranchLines = GitRunner.Run("branch -r --format=\"%(refname:short)|%(objectname:short)\"", _repoPath)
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
        var localBranchNames = GitRunner.Run("branch --format=\"%(refname:short)\"", _repoPath)
            .Split('\n', StringSplitOptions.RemoveEmptyEntries);
        foreach (var br in localBranchNames)
        {
            var brName = br.Trim();
            var upstream = GitRunner.Run($"rev-parse --abbrev-ref \"{brName}@{{upstream}}\"", _repoPath).Trim();
            if (string.IsNullOrEmpty(upstream) || upstream.StartsWith("fatal")) continue;

            var ab = GitRunner.Run($"rev-list --left-right --count \"{brName}...{upstream}\"", _repoPath).Trim();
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

        // Parse remote URL into a web URL for commit links
        var remoteWebUrl = "";
        var remoteUrl = GitRunner.Run("remote get-url origin", _repoPath).Trim();
        if (!string.IsNullOrEmpty(remoteUrl) && !remoteUrl.StartsWith("fatal"))
        {
            // git@github.com:owner/repo.git → https://github.com/owner/repo
            // https://github.com/owner/repo.git → https://github.com/owner/repo
            // Also handles Azure DevOps, GitLab, etc.
            if (remoteUrl.StartsWith("git@"))
            {
                remoteWebUrl = remoteUrl.Replace("git@", "https://").Replace(":", "/");
            }
            else
            {
                remoteWebUrl = remoteUrl;
            }
            if (remoteWebUrl.EndsWith(".git"))
                remoteWebUrl = remoteWebUrl[..^4];
        }

        return new GitData
        {
            RepoPath = _repoPath,
            RepoName = Path.GetFileName(_repoPath),
            CurrentBranch = currentBranch,
            HeadCommit = headCommit,
            ExportTime = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"),
            RemoteWebUrl = remoteWebUrl,
            Commits = commits,
            Branches = branches,
            AheadBehind = aheadBehind
        };
    }

}
