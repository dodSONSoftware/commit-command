# Commit Command

**Release:** Dirt Ferret — version 0.13.0.

Commit Command (formerly GitFleet) is a macOS desktop app for working across multiple Git repositories. Open a parent folder to see which repositories have changes, inspect diffs and history, prepare individual or bulk commits, and compare branches with their upstreams. Manual workflows work without an AI provider.

The desktop manifests and About window follow the root [VERSION](VERSION). See the [changelog](CHANGELOG.md) for version history.

## Run the desktop app

If you already have a local installation, open **Commit Command** in Applications or run:

```sh
open "/Applications/Commit Command.app"
```

To run the development bundle from this checkout, use the following command **from the repository root**. Quit any running copy first so you see the build you selected.

```sh
open "app/desktop/src-tauri/target/debug/bundle/macos/Commit Command.app"
```

The local bundle and the copy in Applications are separate. Rebuilding in the checkout updates the development copy when you run the bundle assembly step below.

## Build from source on macOS

Install Git 2.56+, Rust 1.99+, Node.js 22.12+, npm 10+, Python 3 and the macOS command-line developer tools. From the repository root, install the locked frontend dependencies, build the embedded UI, and compile the native host:

```sh
npm --prefix app/desktop ci
npm --prefix app/desktop run build
cargo build --locked --manifest-path app/desktop/src-tauri/Cargo.toml
python3 app/desktop/scripts/dev-bundle.py
codesign --force --sign - "app/desktop/src-tauri/target/debug/bundle/macos/Commit Command.app"
open "app/desktop/src-tauri/target/debug/bundle/macos/Commit Command.app"
```

After editing the UI, repeat the frontend build, native build, bundle assembly and local signing step. The default native build embeds the frontend assets. For terminal diagnostics, launch the compiled host directly:

```sh
app/desktop/src-tauri/target/debug/gitfleet-desktop
```

By default, workspace state lives in `~/Library/Application Support/dev.gitfleet.desktop`. To try a separate workspace configuration, pass `--data-dir` with a directory outside all managed repositories. For example:

```sh
app/desktop/src-tauri/target/debug/gitfleet-desktop --data-dir "$HOME/Library/Application Support/Commit Command Dev"
```

## First workspace and upstream checks

1. Choose **Open folder…** and select the folder containing your repositories. **Workspace Overview** shows working-tree changes and the last upstream check for each tracked branch.
2. Open a repository to inspect **Changes**, **History**, or **Remotes**. A clean working tree describes local files. The Sync pill shows the result of comparing the branch with its upstream.
3. If a check reports **SSH profile required · Configure authentication**, click the pill to open authentication for that repository’s upstream remote. Choose a saved SSH profile and click **Review and assign profile**. If you need a new one, choose **Create SSH profile** and select the known-hosts file, public Ed25519 identity. The current macOS session agent is used by default. You can reuse one profile across repositories, with a separate assignment for each remote.
4. Choose **Check upstream now** in the setup dialog to test this repository, or **Refresh workspace** to check all configured upstreams. **Refresh remotes** reloads the repository’s local connection settings. A failed server check retains its timestamp until another check runs.

Ordinary desktop builds enable controlled Git writes. Individual commits show the selected file versions and message for review. Remote downloads, imports and fast-forward updates have separate review steps. See the [desktop UI guide](docs/DESKTOP_UI_GUIDE.md) and [authentication guide](docs/AUTHENTICATION.md).

Workspace activity, commit graphs and operation history help trace changes across repositories. Bulk commits, guided push queues, reviewed pre-push checks and guarded semantic version updates are available within the supported workflows. Optional AI Assist can draft commit messages from selected changes. The [product specification](docs/GITFLEET_SPECIFICATION.md) and [requirement crosswalk](docs/REQUIREMENT_EXECUTION_CROSSWALK.md) describe scope and coverage.

## Development and validation

The React and TypeScript UI and Tauri host live in [app/desktop](app/desktop/README.md). The [Rust Core](app/core/README.md) owns Git operations, workspace persistence and recovery. Run frontend tests and lint from the repository root:

```sh
npm --prefix app/desktop test
npm --prefix app/desktop run lint
```

For the automated desktop gates and the full Core fixture suite:

```sh
sh app/desktop/scripts/validate.sh
GITFLEET_TEST_GPG=/absolute/path/to/gpg sh app/core/scripts/validate.sh
```

Replace the GPG path with the installed executable. Full macOS validation also requires SSH signing tools and local agent sockets. The project produces local development bundles. Native acceptance, general backup/restore, hierarchical AI analysis, bounded automatic commits and release distribution remain open. See the [acceptance ledger](docs/EXECUTION_STATUS.md), [completion runbook](docs/implementation/COMPLETION_RUNBOOK.md) and [documentation index](docs/README.md).
