# GitTools Roadmap

## Architecture Migration
- [x] Migrate from PS1+vanilla HTML to Blazor Server (.NET 10)
- [x] Replace PowerShell HTTP listener with ASP.NET Core backend
- [ ] Move from single-file canvas rendering to component-based UI with resizable panels

## Git Data Sources
- [x] Support local repo mode (current behavior)
- [ ] Support remote Git provider mode (GitHub, Azure DevOps, GitLab) via their REST APIs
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
- [ ] Branch list panel (left sidebar) with solo/hide controls per branch
- [ ] Commit detail panel (right side or bottom) — full message, author, date, changed files list
- [ ] Graph visualization panel (horizontally expandable)
- [ ] Panels resizable via drag handles (split-pane layout)

## UI: Interactive Graph Elements
- [ ] Click commit node → open detail panel with full commit message, author, date, changed files
- [ ] Click a changed file in detail panel → open diff viewer
- [ ] Clickable branch tags → link to Git provider web UI (PR, branch page)
- [x] Clickable collapsed group nodes → expand/collapse individual groups
- [ ] Hover highlight — hovering a branch dims all unrelated commits/edges, making it easy to trace one branch through a complex graph
- [ ] Hover tooltips on nodes and edges (commit summary, branch info)
- [ ] Deep links / URL routing to specific commits or branches

## UI: Branch Visibility
- [ ] Solo mode — isolate a single branch (or multiple) to show only their history; hide everything else
- [ ] Hide mode — hide individual branches from the graph without changing filter mode
- [ ] Visual indicator on hidden/soloed branches in the branch list sidebar

## Conflict Awareness
- [ ] Detect and highlight merge conflicts between branches (files that would conflict if merged)
- [ ] Visual indicator on the graph where conflicting branches diverge
- [ ] Click conflict indicator → link out to Git provider or local tool to resolve

## Future Considerations
- [ ] Diff viewer for selected commits (inline or split view)
- [ ] Branch comparison view
- [ ] Commit search (Ctrl+F) — filter by message, author, or hash with real-time graph highlighting
