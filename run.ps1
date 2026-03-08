param(
    [string]$RepoPath = (Get-Location).Path,
    [int]$Port = 8377
)

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RepoPath = (Resolve-Path $RepoPath).Path

# Load Windows Forms for folder picker dialog
Add-Type -AssemblyName System.Windows.Forms

Write-Host "GitTools Branch Visualizer" -ForegroundColor Cyan
Write-Host "  Repo: $RepoPath"
Write-Host "  Port: $Port"
Write-Host ""

# Verify it's a git repo
Push-Location $RepoPath
$isGit = git rev-parse --is-inside-work-tree 2>$null
if ($isGit -ne "true") {
    Write-Host "ERROR: $RepoPath is not a git repository" -ForegroundColor Red
    Pop-Location
    exit 1
}
Pop-Location

function Export-GitData {
    Push-Location $RepoPath

    $currentBranch = git branch --show-current 2>$null
    $headCommit = git rev-parse --short HEAD 2>$null

    # Get all commits with format: hash|parents|subject|refs|date
    $logLines = git log --all --format="%h|%P|%s|%D|%ai" 2>$null

    $commits = @()
    foreach ($line in $logLines) {
        $parts = $line -split '\|', 5
        if ($parts.Count -ge 5) {
            # Shorten parent hashes
            $parentsFull = $parts[1].Trim()
            $parentsShort = @()
            if ($parentsFull -ne "") {
                foreach ($p in $parentsFull -split ' ') {
                    $short = git rev-parse --short $p 2>$null
                    if ($short) { $parentsShort += $short }
                }
            }
            $commits += @{
                hash = $parts[0].Trim()
                parents = $parentsShort
                message = $parts[2].Trim()
                refs = $parts[3].Trim()
                date = $parts[4].Trim()
            }
        }
    }

    # Get local branch names and their tips
    $branches = @()
    $branchLines = git branch --format="%(refname:short)|%(objectname:short)" 2>$null
    foreach ($line in $branchLines) {
        $parts = $line -split '\|', 2
        if ($parts.Count -eq 2) {
            $branches += @{ name = $parts[0].Trim(); tip = $parts[1].Trim(); remote = $false }
        }
    }

    # Get remote branch names
    $remoteBranchLines = git branch -r --format="%(refname:short)|%(objectname:short)" 2>$null
    foreach ($line in $remoteBranchLines) {
        $parts = $line -split '\|', 2
        if ($parts.Count -eq 2) {
            $name = $parts[0].Trim()
            if ($name -notlike "*/HEAD") {
                $branches += @{ name = $name; tip = $parts[1].Trim(); remote = $true }
            }
        }
    }

    # Compute ahead/behind for each local branch vs its upstream
    $aheadBehind = @()
    $localBranchNames = git branch --format="%(refname:short)" 2>$null
    foreach ($br in $localBranchNames) {
        $br = $br.Trim()
        $upstream = git rev-parse --abbrev-ref "$br@{upstream}" 2>$null
        if ($upstream) {
            $ab = git rev-list --left-right --count "$br...$upstream" 2>$null
            if ($ab) {
                $abParts = $ab -split '\s+'
                $aheadBehind += @{
                    branch = $br
                    upstream = $upstream
                    ahead = [int]$abParts[0]
                    behind = [int]$abParts[1]
                }
            }
        }
    }

    $data = @{
        repoPath = $RepoPath
        repoName = Split-Path $RepoPath -Leaf
        currentBranch = $currentBranch
        headCommit = $headCommit
        exportTime = (Get-Date -Format "yyyy-MM-dd HH:mm:ss")
        commits = $commits
        branches = $branches
        aheadBehind = $aheadBehind
    }

    Pop-Location
    return ($data | ConvertTo-Json -Depth 5)
}

# Initial export
Write-Host "Exporting git data..." -ForegroundColor Yellow
$jsonData = Export-GitData
Write-Host "  Exported $( ($jsonData | ConvertFrom-Json).commits.Count ) commits" -ForegroundColor Green

# Start HTTP server
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
try {
    $listener.Start()
} catch {
    Write-Host "ERROR: Could not start server on port $Port. Try a different port with -Port." -ForegroundColor Red
    Write-Host $_.Exception.Message
    exit 1
}

Write-Host ""
Write-Host "Server running at http://localhost:$Port/" -ForegroundColor Green
Write-Host "Press Ctrl+C to stop." -ForegroundColor DarkGray
Write-Host ""

# Register cleanup for Ctrl+C and window close
$null = Register-EngineEvent -SourceIdentifier PowerShell.Exiting -Action {
    if ($listener -and $listener.IsListening) { $listener.Stop(); $listener.Close() }
}

# Open browser
Start-Process "http://localhost:$Port/"

$running = $true
try {
    while ($running -and $listener.IsListening) {
        # Use async GetContext with timeout so Ctrl+C can interrupt
        $task = $listener.GetContextAsync()
        while (-not $task.AsyncWaitHandle.WaitOne(500)) {
            # This loop lets Ctrl+C break through every 500ms
        }
        if (-not $listener.IsListening) { break }

        $context = $task.GetAwaiter().GetResult()
        $request = $context.Request
        $response = $context.Response

        $path = $request.Url.AbsolutePath

        try {
            switch ($path) {
                "/" {
                    $htmlPath = Join-Path $scriptDir "index.html"
                    $content = [System.IO.File]::ReadAllBytes($htmlPath)
                    $response.ContentType = "text/html; charset=utf-8"
                    $response.OutputStream.Write($content, 0, $content.Length)
                }
                "/git-data.json" {
                    $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonData)
                    $response.ContentType = "application/json; charset=utf-8"
                    $response.OutputStream.Write($bytes, 0, $bytes.Length)
                }
                "/refresh" {
                    Write-Host "  Refreshing git data..." -ForegroundColor Yellow
                    $jsonData = Export-GitData
                    $commitCount = ($jsonData | ConvertFrom-Json).commits.Count
                    Write-Host "  Refreshed: $commitCount commits" -ForegroundColor Green
                    $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonData)
                    $response.ContentType = "application/json; charset=utf-8"
                    $response.OutputStream.Write($bytes, 0, $bytes.Length)
                }
                "/pick-repo" {
                    # FolderBrowserDialog requires an STA runspace
                    $rs = [RunspaceFactory]::CreateRunspace()
                    $rs.ApartmentState = [System.Threading.ApartmentState]::STA
                    $rs.Open()
                    $ps = [PowerShell]::Create().AddScript({
                        param($startPath)
                        Add-Type -AssemblyName System.Windows.Forms
                        $dlg = New-Object System.Windows.Forms.FolderBrowserDialog
                        $dlg.Description = "Select a Git repository folder"
                        $dlg.SelectedPath = $startPath
                        $dlg.ShowNewFolderButton = $false
                        $result = $dlg.ShowDialog()
                        if ($result -eq [System.Windows.Forms.DialogResult]::OK) {
                            return $dlg.SelectedPath
                        }
                        return $null
                    }).AddArgument($RepoPath)
                    $ps.Runspace = $rs
                    $picked = $ps.Invoke() | Select-Object -First 1
                    $ps.Dispose()
                    $rs.Close()
                    if ($picked) {
                        Push-Location $picked
                        $isGitRepo = git rev-parse --is-inside-work-tree 2>$null
                        Pop-Location
                        if ($isGitRepo -eq "true") {
                            $RepoPath = $picked
                            Write-Host "  Switched to repo: $RepoPath" -ForegroundColor Cyan
                            $jsonData = Export-GitData
                            $commitCount = ($jsonData | ConvertFrom-Json).commits.Count
                            Write-Host "  Exported: $commitCount commits" -ForegroundColor Green
                            $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonData)
                            $response.ContentType = "application/json; charset=utf-8"
                            $response.OutputStream.Write($bytes, 0, $bytes.Length)
                        } else {
                            $err = @{ error = "Not a git repository: $picked" } | ConvertTo-Json
                            $bytes = [System.Text.Encoding]::UTF8.GetBytes($err)
                            $response.ContentType = "application/json; charset=utf-8"
                            $response.StatusCode = 400
                            $response.OutputStream.Write($bytes, 0, $bytes.Length)
                        }
                    } else {
                        # User cancelled — return current data unchanged
                        $bytes = [System.Text.Encoding]::UTF8.GetBytes($jsonData)
                        $response.ContentType = "application/json; charset=utf-8"
                        $response.OutputStream.Write($bytes, 0, $bytes.Length)
                    }
                }
                "/stop" {
                    $bytes = [System.Text.Encoding]::UTF8.GetBytes('{"status":"stopping"}')
                    $response.ContentType = "application/json"
                    $response.OutputStream.Write($bytes, 0, $bytes.Length)
                    $running = $false
                }
                default {
                    $response.StatusCode = 404
                    $msg = [System.Text.Encoding]::UTF8.GetBytes("Not Found")
                    $response.OutputStream.Write($msg, 0, $msg.Length)
                }
            }
        } finally {
            $response.Close()
        }
    }
} catch [System.OperationCanceledException] {
    # Normal Ctrl+C
} finally {
    if ($listener.IsListening) { $listener.Stop() }
    $listener.Close()
    Write-Host "Server stopped." -ForegroundColor Yellow
}
