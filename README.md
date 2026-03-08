# GitTools Branch Visualizer

A git branch topology viewer that runs in your browser. Shows branch relationships, merge history, and code flow in an intuitive visual layout.

## Requirements

- .NET 10 SDK
- Git in PATH

## Usage

From the project folder:

```powershell
dotnet run -- "C:\path\to\your\repo"
```

Omit the path argument to use the current directory. The app starts at http://localhost:5077 and opens automatically.

### Examples

```powershell
# Specific repo
dotnet run -- "C:\Users\Hey_You_LLM\Desktop\__SOURCE\CQR\scheerd\EquityAnalysis3"

# Current directory
dotnet run
```

Press Ctrl+C to stop the server.

## Features

### Toolbar Controls

- **Repo name** (clickable) — Change repository via path input dialog
- **Branch filter** — Active / All connected / All branches
- **Expand all** — Toggle to show all collapsed commit groups
- **Refresh** — Re-export git data from disk

### Branch Filter Modes

- **Active branches** — Shows only local branches and their matching remotes
- **All connected branches** — Shows all branches that have cross-branch relationships (merges, forks). Hides stale remote-only branches that are just old bookmarks along a local branch's history.
- **All branches** — Shows every branch including stale/orphaned remote-only branches

### Visual Guide

- **Lanes** (vertical columns): Each local branch gets its own lane, ordered by ancestry (master leftmost, child branches to the right)
- **Solid bold lines** (cross-lane): Branch creation — a new branch was cut from the parent branch
- **Dashed faint lines** (cross-lane): Sync merges — pulling another branch's changes in
- **Dotted vertical lines**: Lane exists but has no commits in that range (e.g., master between merges)
- **White lane**: Master/main branch (always leftmost)
- **Colored lanes**: Feature branches, each with a unique color
- **Yellow dot with white ring**: Current HEAD
- **Large colored dot with ring**: Branch tip
- **Collapsed groups**: Click "N commits" labels or the square node to expand/collapse linear runs

### Ahead/Behind Indicators

When a branch is out of sync with its remote, arrows appear below the branch label:
- ↑N = commits ahead of remote
- ↓N = commits behind remote (shown in red)

## Architecture

Blazor Server app with JS interop for canvas rendering:
- `Program.cs` — ASP.NET Core host, service registration
- `Services/GitDataService.cs` — Git data extraction via `git` CLI
- `Models/GitModels.cs` — Data model (commits, branches, ahead/behind)
- `Components/Pages/Home.razor` — Main page component (toolbar, state, JS interop)
- `wwwroot/js/graph.js` — Canvas rendering engine (topology layout, edges, nodes)
- `wwwroot/app.css` — Dark theme styling
- `AppVersion.cs` — Version constant

### Legacy (master branch)

The original zero-dependency version (PowerShell + vanilla HTML) is preserved on the `master` branch:
- `run.ps1` — PowerShell HTTP server
- `index.html` — Self-contained HTML/JS/Canvas renderer
