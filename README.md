# GitTools Branch Visualizer

A zero-dependency git branch topology viewer that runs in your browser. Shows branch relationships, merge history, and code flow in an intuitive visual layout.

## Requirements

- PowerShell (Windows PowerShell or PowerShell Core)
- Git in PATH

## Usage

```powershell
powershell .\run.ps1 -RepoPath C:\path\to\your\repo
```

This starts a local web server (default port 8377) and opens the visualizer in your browser. Press Ctrl+C to stop.

### Options

| Parameter | Default | Description |
|-----------|---------|-------------|
| `-RepoPath` | Current directory | Path to the git repository |
| `-Port` | 8377 | Port for the local web server |

## Features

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
- **Collapsed groups**: Click "N commits" labels to expand/collapse linear runs

### Ahead/Behind Indicators

When a branch is out of sync with its remote, arrows appear below the branch label:
- ↑N = commits ahead of remote
- ↓N = commits behind remote (shown in red)

## How It Works

Two files, no build step:
- `run.ps1` — PowerShell HTTP server that exports git data as JSON and serves the viewer
- `index.html` — Self-contained HTML/JS/Canvas renderer
