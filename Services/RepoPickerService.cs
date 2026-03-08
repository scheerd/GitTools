using System.Text.Json;
using GitTools.Models;

namespace GitTools.Services;

public class RepoPickerService
{
    private static readonly string DataDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "GitTools");
    private static readonly string RecentsFile = Path.Combine(DataDir, "recent-repos.json");
    private const int MaxRecents = 15;

    private List<RecentRepo>? _cache;

    // ── Recent repos ──────────────────────────────────────────────

    public List<RecentRepo> GetRecentRepos()
    {
        if (_cache != null) return _cache;
        if (!File.Exists(RecentsFile)) return _cache = [];

        try
        {
            var json = File.ReadAllText(RecentsFile);
            var list = JsonSerializer.Deserialize<List<RecentRepo>>(json) ?? [];
            // Prune entries that no longer exist
            _cache = list.Where(r => Directory.Exists(r.Path)).OrderByDescending(r => r.LastOpened).ToList();
            return _cache;
        }
        catch
        {
            return _cache = [];
        }
    }

    public void AddRecentRepo(string path)
    {
        var list = GetRecentRepos();
        var existing = list.FirstOrDefault(r => string.Equals(r.Path, path, StringComparison.OrdinalIgnoreCase));
        if (existing != null)
        {
            existing.LastOpened = DateTime.Now;
        }
        else
        {
            list.Insert(0, new RecentRepo
            {
                Path = path,
                Name = Path.GetFileName(path),
                LastOpened = DateTime.Now
            });
        }

        _cache = list.OrderByDescending(r => r.LastOpened).Take(MaxRecents).ToList();
        Save();
    }

    public void RemoveRecentRepo(string path)
    {
        var list = GetRecentRepos();
        list.RemoveAll(r => string.Equals(r.Path, path, StringComparison.OrdinalIgnoreCase));
        _cache = list;
        Save();
    }

    private void Save()
    {
        try
        {
            Directory.CreateDirectory(DataDir);
            File.WriteAllText(RecentsFile, JsonSerializer.Serialize(_cache, new JsonSerializerOptions { WriteIndented = true }));
        }
        catch { /* best effort */ }
    }

    // ── Path autocomplete ─────────────────────────────────────────

    public Task<List<DirectorySuggestion>> GetSuggestions(string partialPath)
    {
        return Task.Run(() => GetSuggestionsSync(partialPath));
    }

    private List<DirectorySuggestion> GetSuggestionsSync(string partialPath)
    {
        if (string.IsNullOrWhiteSpace(partialPath))
            return GetDriveRoots();

        // Handle bare drive letters like "C:" → "C:\"
        if (partialPath.Length == 2 && char.IsLetter(partialPath[0]) && partialPath[1] == ':')
            partialPath += "\\";

        var results = new List<DirectorySuggestion>();
        try
        {
            string parentDir;
            string prefix;

            // If the path ends with a separator, list children of that directory
            if (partialPath.EndsWith('\\') || partialPath.EndsWith('/'))
            {
                parentDir = partialPath;
                prefix = "";
            }
            else
            {
                parentDir = Path.GetDirectoryName(partialPath) ?? "";
                prefix = Path.GetFileName(partialPath);
            }

            if (string.IsNullOrEmpty(parentDir) || !Directory.Exists(parentDir))
                return results;

            var dirs = Directory.GetDirectories(parentDir);
            var filtered = string.IsNullOrEmpty(prefix)
                ? dirs
                : dirs.Where(d => Path.GetFileName(d)!.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)).ToArray();

            // If few enough results, check for .git folders
            var checkGit = filtered.Length <= 50;

            foreach (var dir in filtered.Take(20))
            {
                var isRepo = checkGit && Directory.Exists(Path.Combine(dir, ".git"));
                results.Add(new DirectorySuggestion
                {
                    FullPath = dir,
                    DisplayName = Path.GetFileName(dir),
                    IsGitRepo = isRepo
                });
            }

            // Sort: repos first, then alphabetical
            results.Sort((a, b) =>
            {
                if (a.IsGitRepo != b.IsGitRepo) return a.IsGitRepo ? -1 : 1;
                return string.Compare(a.DisplayName, b.DisplayName, StringComparison.OrdinalIgnoreCase);
            });
        }
        catch { /* access denied, etc. */ }

        return results;
    }

    private static List<DirectorySuggestion> GetDriveRoots()
    {
        try
        {
            return DriveInfo.GetDrives()
                .Where(d => d.IsReady)
                .Select(d => new DirectorySuggestion
                {
                    FullPath = d.RootDirectory.FullName,
                    DisplayName = $"{d.Name} ({d.VolumeLabel})",
                    IsGitRepo = false
                }).ToList();
        }
        catch { return []; }
    }

    // ── Nearby repo scan (from recent repo neighborhoods) ─────────

    public Task<List<DirectorySuggestion>> GetNearbyRepos()
    {
        return Task.Run(() =>
        {
            var recents = GetRecentRepos();
            if (recents.Count == 0) return [];

            // Collect parent and grandparent directories from recents
            var scanRoots = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
            foreach (var r in recents)
            {
                var parent = Path.GetDirectoryName(r.Path);
                if (!string.IsNullOrEmpty(parent))
                {
                    scanRoots.Add(parent);
                    var grandparent = Path.GetDirectoryName(parent);
                    if (!string.IsNullOrEmpty(grandparent))
                        scanRoots.Add(grandparent);
                }
            }

            var found = new Dictionary<string, DirectorySuggestion>(StringComparer.OrdinalIgnoreCase);
            foreach (var root in scanRoots)
            {
                try
                {
                    if (!Directory.Exists(root)) continue;
                    // Scan one level deep from each root
                    foreach (var dir in Directory.GetDirectories(root))
                    {
                        if (found.ContainsKey(dir)) continue;
                        if (Directory.Exists(Path.Combine(dir, ".git")))
                        {
                            found[dir] = new DirectorySuggestion
                            {
                                FullPath = dir,
                                DisplayName = Path.GetFileName(dir),
                                IsGitRepo = true
                            };
                        }
                        // Also scan one more level down
                        try
                        {
                            foreach (var subdir in Directory.GetDirectories(dir))
                            {
                                if (found.ContainsKey(subdir)) continue;
                                if (Directory.Exists(Path.Combine(subdir, ".git")))
                                {
                                    found[subdir] = new DirectorySuggestion
                                    {
                                        FullPath = subdir,
                                        DisplayName = $"{Path.GetFileName(dir)}\\{Path.GetFileName(subdir)}",
                                        IsGitRepo = true
                                    };
                                }
                            }
                        }
                        catch { /* access denied */ }
                    }
                }
                catch { /* access denied */ }
            }

            // Remove repos already in recents
            var recentPaths = new HashSet<string>(recents.Select(r => r.Path), StringComparer.OrdinalIgnoreCase);
            return found.Values
                .Where(s => !recentPaths.Contains(s.FullPath))
                .OrderBy(s => s.DisplayName, StringComparer.OrdinalIgnoreCase)
                .ToList();
        });
    }

    // ── Deep scan for .git repos below a path ──────────────────────

    public Task<List<DirectorySuggestion>> SearchForRepos(string rootPath, CancellationToken ct = default)
    {
        return Task.Run(() =>
        {
            var results = new List<DirectorySuggestion>();
            if (string.IsNullOrWhiteSpace(rootPath) || !Directory.Exists(rootPath)) return results;

            var queue = new Queue<string>();
            queue.Enqueue(rootPath);

            while (queue.Count > 0 && results.Count < 100)
            {
                ct.ThrowIfCancellationRequested();
                var dir = queue.Dequeue();

                try
                {
                    foreach (var sub in Directory.GetDirectories(dir))
                    {
                        if (Path.GetFileName(sub).StartsWith('.')) continue; // skip hidden dirs
                        if (Directory.Exists(Path.Combine(sub, ".git")))
                        {
                            // Get last write time for sorting
                            DateTime lastWrite;
                            try { lastWrite = Directory.GetLastWriteTime(sub); }
                            catch { lastWrite = DateTime.MinValue; }

                            results.Add(new DirectorySuggestion
                            {
                                FullPath = sub,
                                DisplayName = Path.GetFileName(sub),
                                IsGitRepo = true
                            });
                            // Don't recurse into git repos (submodules would be found separately)
                        }
                        else
                        {
                            queue.Enqueue(sub);
                        }
                    }
                }
                catch { /* access denied, skip */ }
            }

            return results.OrderBy(r => r.DisplayName, StringComparer.OrdinalIgnoreCase).ToList();
        }, ct);
    }

    // ── Clone from URL ────────────────────────────────────────────

    public async Task<string> CloneFromUrl(string url, CancellationToken ct = default)
    {
        // Validate URL
        url = url.Trim();
        if (!url.StartsWith("http://") && !url.StartsWith("https://") && !url.StartsWith("git@"))
            throw new ArgumentException("URL must start with https:// or git@");

        // Derive a folder name from the URL
        var slug = url;
        if (slug.EndsWith(".git")) slug = slug[..^4];
        slug = slug.Split('/').Last().Split(':').Last();
        if (string.IsNullOrEmpty(slug)) slug = "repo";

        var targetDir = Path.Combine(Path.GetTempPath(), "GitTools", "cloned", slug);

        // If already cloned, do a fetch instead
        if (Directory.Exists(targetDir) && Directory.Exists(Path.Combine(targetDir, ".git")))
        {
            await Task.Run(() => GitRunner.RunOrThrow("fetch --all", targetDir, 60_000), ct);
            return targetDir;
        }

        Directory.CreateDirectory(Path.GetDirectoryName(targetDir)!);

        await Task.Run(() =>
        {
            ct.ThrowIfCancellationRequested();
            GitRunner.RunOrThrow($"clone \"{url}\" \"{targetDir}\"", Path.GetTempPath(), 120_000);
        }, ct);

        return targetDir;
    }
}
