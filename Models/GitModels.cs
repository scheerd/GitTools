namespace GitTools.Models;

public class GitData
{
    public string RepoPath { get; set; } = "";
    public string RepoName { get; set; } = "";
    public string CurrentBranch { get; set; } = "";
    public string HeadCommit { get; set; } = "";
    public string ExportTime { get; set; } = "";
    public string RemoteWebUrl { get; set; } = "";
    public List<GitCommit> Commits { get; set; } = [];
    public List<GitBranch> Branches { get; set; } = [];
    public List<AheadBehind> AheadBehind { get; set; } = [];
}

public class GitCommit
{
    public string Hash { get; set; } = "";
    public List<string> Parents { get; set; } = [];
    public string Message { get; set; } = "";
    public string Author { get; set; } = "";
    public string Refs { get; set; } = "";
    public string Date { get; set; } = "";
}

public class GitBranch
{
    public string Name { get; set; } = "";
    public string Tip { get; set; } = "";
    public bool Remote { get; set; }
}

public class AheadBehind
{
    public string Branch { get; set; } = "";
    public string Upstream { get; set; } = "";
    public int Ahead { get; set; }
    public int Behind { get; set; }
}
