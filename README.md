# Codex Usage

![Codex Usage in the VS Code status bar](screenshot.jpg)

See how much of your 5-hour and weekly Codex limits you’ve used in the VS Code status bar. Hover over either label to see when the limit resets, how fast you’re using it, and when usage last refreshed. Usage refreshes automatically. A dash means usage is unavailable.

Each dot compares how much of your limit you’ve used with how much time has passed. Green means you’re on pace or below it. The faster you use your limit, the closer the dot gets to red. The dots and countdowns update every minute.

## Run locally

1. Make sure the Codex CLI is installed and signed in with ChatGPT. Run `codex login` if needed.
2. Open this folder in VS Code and press **F5** to launch the Extension Development Host.

The extension reads usage through the [Codex App Server](https://learn.chatgpt.com/docs/app-server), using the CLI's existing sign-in. It runs on the desktop side of VS Code, including when you open a remote workspace.

## Settings

- **Codex Usage: Executable** (`codexUsage.executable`) defaults to `codex`. Set it to the absolute path of the CLI executable if VS Code cannot find it.
- **Codex Usage: Refresh Interval Minutes** (`codexUsage.refreshIntervalMinutes`) defaults to 5.
- **Codex Usage: Pace Green Through** (`codexUsage.paceGreenThrough`) reaches light green at 5 percentage points over pace by default.
- **Codex Usage: Pace Yellow At** (`codexUsage.paceYellowAt`) defaults to 10.
- **Codex Usage: Pace Red At** (`codexUsage.paceRedAt`) defaults to 20. Orange falls halfway between the yellow and red thresholds.
- **Codex Usage: Pace Deep Red At** (`codexUsage.paceDeepRedAt`) defaults to 30. The color stays deep red above this threshold.

Enter thresholds in increasing order above 0 and up to 100. Invalid combinations use the defaults.

## Package

Run `npx @vscode/vsce package --no-dependencies --allow-missing-repository` from this folder, then use **Extensions: Install from VSIX…** in VS Code.
