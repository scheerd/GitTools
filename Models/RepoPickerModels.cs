namespace GitTools.Models;

public class RecentRepo
{
    public string Path { get; set; } = "";
    public string Name { get; set; } = "";
    public DateTime LastOpened { get; set; }
}

public class DirectorySuggestion
{
    public string FullPath { get; set; } = "";
    public string DisplayName { get; set; } = "";
    public bool IsGitRepo { get; set; }
}
