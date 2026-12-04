# GitFleet authentication on macOS

## Current navigation and capability

Open a repository's **Remotes** tab to see automatically loaded connection cards and contextual authentication controls. **Find local authentication tools** is explicit discovery, not automatic assignment or credential lookup. Manual helper/agent fields remain available, and saving/reviewing profiles and assignments refreshes their displayed state. The [desktop UI guide](DESKTOP_UI_GUIDE.md#remotes) describes task entry points and closed saved-check/download sections. Ordinary desktop builds enable `desktop-writes` by default; read-only builds remain explicit. These presentation changes do not grant network authority or relax destination/host checks.

Authentication is explicit and per remote. GitFleet uses existing credential helpers and SSH agents; it does not collect passwords/tokens, manage a credential store, load private keys or authenticate from background monitoring. Ordinary desktop builds enable controlled remote execution; trust, exact destination review and the supported transport envelope remain required.

## Configure a profile

1. Open a repository’s **Remotes** tab. Its cards load local destinations automatically; check the actual URL and remote name.
2. Click **Configure authentication** on the remote card or the SSH setup pill. The dialog shows the destination. If a compatible profile already exists, choose it and click **Review and assign profile**.
3. For a new profile choose **Create SSH profile** (or **Create profile** for HTTPS). **Find local authentication tools** suggests available file and socket paths. Choose the ones used by this account.
4. SSH uses the selected public Ed25519 identity and verified known-hosts file. Leave the custom socket empty to use the current macOS session agent. Existing explicit paths stay pinned. To switch an existing profile, clear its socket and review and save once. The agent must hold the matching key.
5. HTTPS uses a credential helper, a nonsecret Git account and an optional CA file for a private server.
6. Choose **Review profile settings** and approve the profile change. Choose **Review and assign profile** and approve the destination. Each assignment applies to this worktree and remote.
7. For the upstream remote, choose **Check upstream now** to test access and update the repository’s sync status. Saving the assignment alone only confirms that settings were stored.

Each observation/download has its own review and native approval, showing destination, account/profile, helper/agent bindings and verification policy. Downloading and offline tracking-reference import have separate approvals. A past observation is not another lookup grant.

## HTTPS credentials and native prompts

The validated built-in discovery choice is Git's `git-credential-osxkeychain` on macOS. Provision the appropriate existing credential with your approved external Git client or Keychain tools. GitFleet sends protocol, host/port, repository path and selected account to **get** only. Matching a credential stored by another client depends on that helper's path/account matching rules. If none is found, check the exact account, path, scheme and port externally and prepare a fresh review.

The helper runs unsandboxed as the user and uses the native host's protected HOME, which is bound into the review. Git's network repository/HOME/configuration remain isolated. This allows the existing Keychain helper to find its native store without re-enabling user Git configuration, proxies, arbitrary helper chains or SSH commands. Native unlock/access prompts can occur during approved lookup. Decline the prompt or cancel the operation to stop; rejection never forwards Git store/erase to the helper. GitFleet does not create or replace the server credential for you.

Gitea 1.25.0 HTTPS password and repository-read PAT authentication have been exercised against a disposable real server with the actual macOS helper, followed by separate download/import. This does not establish compatibility with every Gitea version, authentication policy or private deployment. The user's private server was not contacted.

## SSH verification

Only the selected public Ed25519 identity through the selected agent is supported in the current envelope. Host keys are strictly checked against the selected protected known-hosts snapshot. Unknown/changed keys stop execution: verify the fingerprint externally with the server administrator, update the selected file externally, then review/save the profile again. GitFleet never accepts a host key automatically.

Password/keyboard-interactive fallback, private-key loading, implicit certificates, forwarding and arbitrary SSH configuration/proxy commands remain unsupported. Other agent/helper products are not automatically discovered as validated integrations. Explicit custom get-only helpers remain trusted programs; unsupported responses/configurations fail closed. OAuth/browser/terminal-login and other auth mechanisms are not claimed as validated compatibility.

## Changes, failures and cancellation

- Profile, destination, helper/bridge/HOME, CA, public identity, known-hosts or agent-binding changes can require a fresh profile/assignment and operation review. Application upgrades change the bridge binding; edit/review/save affected profiles before further network operations. Existing history remains readable.
- An assigned profile cannot be deleted until its assignments are explicitly removed. Selecting a remote shows its saved assignment; choosing another profile changes only the draft until native approval.
- Locked/denied/missing credentials or authentication rejection stop the read without an alternate helper/account or automatic erase. Resolve the issue externally and prepare a fresh operation.
- Cancellation and Quit terminate the owned Git/bridge/helper process group. Remote reads do not roll back already observed server contact, and cancellation of later publication must be assessed from its durable result/recovery state.
- HTTPS verifies certificates/hostnames, rejects redirects and uses Basic username/password-or-PAT authentication in this supported envelope. Secrets stay out of renderer IPC, arguments/environment, profiles and application journals; private helper state is discarded.
