# GitTools Roadmap

## Architecture Migration
- [ ] Migrate from PS1+vanilla HTML to a proper web framework (Blazor, or ASP.NET Core + frontend framework)
- [ ] Replace PowerShell HTTP listener with ASP.NET Core backend for proper async, routing, middleware support
- [ ] Move from single-file canvas rendering to component-based UI with resizable panels

## Git Data Sources
- [ ] Support local repo mode (current behavior)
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
- [ ] Branch list panel (left sidebar)
- [ ] Commit list panel (tabular, sortable/filterable)
- [ ] Graph visualization panel (horizontally expandable)
- [ ] Panels resizable via drag handles (split-pane layout)

## UI: Interactive Graph Elements
- [ ] Clickable commit nodes → open detail panel with full commit message, author, date, changed files
- [ ] Clickable branch tags → link to Git provider web UI (PR, branch page)
- [ ] Clickable collapsed group nodes → expand that single group (already works for individual groups)
- [ ] Hover tooltips on nodes and edges
- [ ] Deep links / URL routing to specific commits or branches

## Future Considerations
- [ ] Merge request / PR creation from within the app
- [ ] Diff viewer for selected commits
- [ ] Branch comparison view
