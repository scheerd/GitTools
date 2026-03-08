using GitTools.Components;
using GitTools.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.AddRazorComponents()
    .AddInteractiveServerComponents();

// Determine repo path from command-line args or current directory
var repoPath = args.Length > 0 ? args[0] : Directory.GetCurrentDirectory();
builder.Services.AddSingleton(new GitDataService(repoPath));
builder.Services.AddSingleton<RepoPickerService>();

var app = builder.Build();

if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler("/Error", createScopeForErrors: true);
}

app.UseAntiforgery();
app.MapStaticAssets();
app.MapRazorComponents<App>()
    .AddInteractiveServerRenderMode();

// Print startup info and open browser once the server is listening
var gitService = app.Services.GetRequiredService<GitDataService>();
var pickerService = app.Services.GetRequiredService<RepoPickerService>();
if (GitDataService.IsGitRepo(gitService.RepoPath))
    pickerService.AddRecentRepo(gitService.RepoPath);
var url = "http://localhost:" + (builder.Configuration["Urls"]?.Split(':').Last() ?? "5077");
Console.ForegroundColor = ConsoleColor.Cyan;
Console.WriteLine("GitTools Branch Visualizer");
Console.ResetColor();
Console.WriteLine($"  Repo: {gitService.RepoPath}");
Console.WriteLine($"  URL:  {url}");
Console.WriteLine();

app.Lifetime.ApplicationStarted.Register(() =>
{
    System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true });
});

app.Run();
