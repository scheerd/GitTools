# GitTools Branch Visualizer

A git branch topology viewer that runs in your browser. Shows branch relationships, merge history, and code flow in an intuitive visual layout with a dark VS Code-inspired theme.

## Quick Start (from zip)

1. Install [.NET 10 SDK](https://dotnet.microsoft.com/download/dotnet/10.0) and ensure `git` is in your PATH
2. Extract the zip
3. Run:

```powershell
GitTools.exe "C:\path\to\your\repo"
```

Or double-click `GitTools.exe` to visualize the current directory. The app opens automatically at http://localhost:5077.

Press Ctrl+C to stop the server.

## Quick Start (from source)

```powershell
dotnet run -- "C:\path\to\your\repo"
```

Omit the path argument to use the current directory.

## Features

### Repository Picker

Click the repo name in the toolbar to open the picker:

- **Local Path** — Type a folder path with autocomplete. Git repos are highlighted in green. Use "Search .git repos below" to recursively find all repos under a folder.
- **Clone URL** — Paste a GitHub/GitLab/Azure DevOps URL to clone and visualize.
- **Recent repos** — Previously opened repos are remembered across sessions.
- **Discovered Nearby** — Auto-scans folders near your recent repos to find sibling projects.

### Branch Filter Modes

- **Active branches** — Local branches and their matching remotes
- **All connected branches** — All branches with cross-branch relationships (merges, forks)
- **All branches** — Everything including stale remote-only branches

### Visual HEAD Selection

- **HEAD dropdown** — Select any local branch as the visual HEAD (doesn't change the actual repo)
- **Click a branch tip node** — Sets that branch as HEAD and shows reachability
- **Reachability dimming** — Commits not reachable from the selected HEAD are dimmed

### Visual Guide

- **Lanes** (vertical columns): Each local branch gets its own lane, ordered by ancestry (master leftmost)
- **Solid bold lines** (cross-lane): Branch creation
- **Dashed faint lines** (cross-lane): Sync merges
- **Dotted vertical lines**: Lane continuity gaps
- **White lane**: Master/main branch (always leftmost)
- **Colored lanes**: Feature branches, each with a unique color
- **Yellow dot with white ring**: Current HEAD
- **Large colored dot with ring**: Branch tip
- **Blue highlight ring**: Selected commit

### Commit Interaction

- **Click any commit node** — Expands detail below with author, date, full message, and GitHub link
- **Click collapsed group** (square node or "N commits" label) — Expands the group, shows collapse button
- **Graph expands** — When a commit detail wraps, the canvas stretches to keep nodes aligned

### Ahead/Behind Indicators

When a branch is out of sync with its remote:
- ↑N = commits ahead of remote
- ↓N = commits behind remote (shown in red)

### Resizable Layout

Drag the handle between the graph and commit panes to resize. Lane spacing adjusts dynamically to fill the graph area.

## Architecture

Blazor Server app (.NET 10) with JS interop for canvas rendering:

| File | Purpose |
|------|---------|
| `Program.cs` | ASP.NET Core host, service registration |
| `Services/GitDataService.cs` | Git data extraction via `git` CLI |
| `Services/GitRunner.cs` | Static git process helper |
| `Services/RepoPickerService.cs` | Path autocomplete, recent repos, clone, search |
| `Models/GitModels.cs` | Data model (commits, branches, ahead/behind) |
| `Models/RepoPickerModels.cs` | Picker models (recent repos, suggestions) |
| `Components/Pages/Home.razor` | Main page (toolbar, modal, JS interop) |
| `wwwroot/js/graph.js` | Canvas rendering engine (layout, edges, nodes, HTML commit list) |
| `wwwroot/app.css` | Dark theme styling |
| `AppVersion.cs` | Version constant |

## Version History

- **v2.0.2** — Repository picker (autocomplete, search, clone URL, recent repos, nearby scan), lane assignment fix, chart-expands-with-detail
- **v2.0.1** — Blazor Server migration, three-pane resizable layout, HEAD selector, reachability dimming, commit detail with GitHub links, group expand/collapse
- **v1.0** — Original zero-dependency version (PowerShell + vanilla HTML), preserved on `master` branch
