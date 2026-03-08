# GitTools Roadmap

## Architecture Migration
- [x] Migrate from PS1+vanilla HTML to Blazor Server (.NET 10)
- [x] Replace PowerShell HTTP listener with ASP.NET Core backend
- [x] Move from single-file canvas rendering to component-based UI with resizable panels
- [x] Extract GitRunner static helper from GitDataService

## Git Data Sources
- [x] Support local repo mode (current behavior)
- [x] Clone-from-URL mode (GitHub/GitLab/Azure DevOps — clones to temp and visualizes)
- [ ] Support remote Git provider mode via REST APIs (no clone needed)
- [ ] Git authentication layer (PAT tokens, OAuth) for remote access
- [ ] Abstract git data retrieval so local and remote share the same data model

## User Authentication & State
- [ ] User credentialing for Azure deployment (Azure AD / Entra ID)
- [ ] Persistent user state storage (selected repo, filter settings, expanded nodes, layout preferences)
- [ ] Per-user session management

## Azure Deployment
- [ ] Package as Azure App Service or Azure Container App
- [ ] CI/CD pipeline for deployment
- [ ] Configuration for private Azure environment (VNet, private endpoints if needed)

## UI: Resizable Panel Layout
- [x] Three-pane layout: graph canvas | resize handle | commit info
- [x] Drag-to-resize with dynamic lane spacing
- [x] Commit detail panel — full message, author, date, GitHub link
- [x] Chart expands with detail section to keep nodes aligned with commit labels
- [ ] Branch list panel (left sidebar) with solo/hide controls per branch
- [ ] Changed files list in commit detail

## UI: Repository Picker
- [x] Click repo name to open picker modal
- [x] Path autocomplete with directory browsing
- [x] Git repo detection (highlighted in green, "git repo" indicator)
- [x] "Search .git repos below" — deep recursive scan from entered path
- [x] Discovered Nearby — auto-scans neighborhoods of recent repos
- [x] Recent repos list (persisted to %LOCALAPPDATA%\GitTools\recent-repos.json)
- [x] Clone URL tab — clone from GitHub/GitLab and visualize
- [x] Help text in dialog

## UI: Interactive Graph Elements
- [x] Click commit node → expand detail with full message, author, date
- [x] Click commit node on branch tip → set visual HEAD, show reachability
- [x] HEAD selector dropdown (visual only, doesn't change actual repo HEAD)
- [x] Reachability dimming — dim commits not reachable from selected HEAD
- [x] Clickable collapsed group nodes → expand/collapse individual groups
- [x] Collapse label at top of expanded group
- [x] GitHub/GitLab commit link in expanded detail section
- [x] Synchronized scrolling between graph and commit panes
- [ ] Click a changed file in detail panel → open diff viewer
- [ ] Clickable branch tags → link to Git provider web UI (PR, branch page)
- [ ] Hover highlight — hovering a branch dims all unrelated commits/edges
- [ ] Hover tooltips on nodes and edges (commit summary, branch info)
- [ ] Deep links / URL routing to specific commits or branches

## UI: Branch Visibility
- [ ] Solo mode — isolate a single branch (or multiple)
- [ ] Hide mode — hide individual branches from the graph
- [ ] Visual indicator on hidden/soloed branches in the branch list sidebar

## Conflict Awareness
- [ ] Detect and highlight merge conflicts between branches
- [ ] Visual indicator on the graph where conflicting branches diverge
- [ ] Click conflict indicator → link out to Git provider or local tool to resolve

## Future Considerations
- [ ] Diff viewer for selected commits (inline or split view)
- [ ] Branch comparison view
- [ ] Commit search (Ctrl+F) — filter by message, author, or hash with real-time graph highlighting
