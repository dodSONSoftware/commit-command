//! Reviewed network reads use a new transport repository with no managed configuration.
use super::*;
use crate::domain::ObjectId;
use crate::remote::{self, observation::*, Transport};
use std::process::Command;

#[derive(Serialize, Deserialize)]
struct StoredObservation {
    version: u32,
    session: String,
    value: Observation,
}
// Only persist fixed descriptions. Transport output can contain credentials and server text.
pub(super) fn transport_failure(stderr: &[u8], fallback: &str) -> Error {
    for line in String::from_utf8_lossy(stderr).lines() {
        let line = line.to_ascii_lowercase();
        let reason = if line.starts_with("ssh: connect to host ")
            || line.starts_with("fatal: unable to access ")
        {
            if line.contains("connection refused") {
                "Connection refused. Check that the Git service is running and listening on the configured port."
            } else if line.contains("timed out") {
                "Connection timed out. Check the network connection and whether the server is reachable."
            } else if line.contains("no route to host") || line.contains("network is unreachable") {
                "No network route to the remote. Check your network or VPN connection."
            } else if line.contains("could not resolve host") {
                "The remote hostname could not be resolved. Check the hostname and DNS."
            } else if line.contains("couldn't connect to server")
                || line.contains("failed to connect to ")
            {
                "Could not connect to the remote. Check the server address, port and service."
            } else if line.contains("ssl certificate problem") {
                "The server certificate could not be verified."
            } else {
                continue;
            }
        } else if line.starts_with("ssh: could not resolve hostname ") {
            "The remote hostname could not be resolved. Check the hostname and DNS."
        } else if line == "host key verification failed." {
            "SSH host key verification failed. Verify the server key against the selected known-hosts file."
        } else if !line.starts_with("remote:") && line.ends_with(": permission denied (publickey).")
        {
            "The SSH server rejected public-key authentication. Check the selected identity and repository account."
        } else if line.starts_with("fatal: authentication failed for ") {
            "The server rejected authentication. Check the credentials for this remote."
        } else {
            continue;
        };
        return fail(ErrorKind::InspectionFailed, reason);
    }
    fail(ErrorKind::InspectionFailed, fallback)
}

fn stale() -> Error {
    fail(ErrorKind::StaleReview, "Remote observation review is stale")
}
fn tool(role: &str, path: &Path) -> Result<ToolBinding> {
    let bound_path = if role == "https_helper" {
        path.to_path_buf()
    } else {
        fs::canonicalize(path)?
    };
    Ok(ToolBinding {
        role: role.into(),
        path: NativePath::from_path(&bound_path),
        fingerprint: adapter::program_fingerprint(path)?,
    })
}
fn tool_path<'a>(plan: &'a ObservationPlan, role: &str) -> Result<&'a NativePath> {
    plan.tools
        .iter()
        .find(|t| t.role == role)
        .map(|t| &t.path)
        .ok_or_else(stale)
}
pub(super) fn toolchain(
    options: &ReadOptions,
    ca: Option<&Path>,
    transport: &Transport,
) -> Result<Vec<ToolBinding>> {
    let git = adapter::find_program("git")
        .map_err(|_| fail(ErrorKind::Unavailable, "Git executable is unavailable"))?;
    let mut command = adapter::clean(&git);
    command.arg("--exec-path");
    let output = process::bounded_input(command, options, None)?;
    if !output.status.success() {
        return Err(fail(
            ErrorKind::Unavailable,
            "Git transport directory is unavailable",
        ));
    }
    let directory = fs::canonicalize(inspection::path_output(output.stdout)?)?;
    let mut tools = vec![tool("git", &git)?];
    if *transport == Transport::Https {
        tools.push(tool("https_helper", &directory.join("git-remote-https"))?);
    }
    // Bind the executable search directory independently of the helper's canonical file path.
    tools.push(ToolBinding {
        role: "exec_directory".into(),
        path: NativePath::from_path(&directory),
        fingerprint: inspection::fs_identity(&directory)?,
    });
    if let Some(ca) = ca {
        tools.push(tool("certificate_authority", ca)?);
    }
    Ok(tools)
}
fn validate_tools(plan: &ObservationPlan) -> Result<()> {
    for binding in &plan.tools {
        let path = binding.path.to_path()?;
        let actual = if binding.role == "ssh_agent_socket" {
            super::ssh_transport::socket_binding(&path)?.fingerprint
        } else if matches!(binding.role.as_str(), "exec_directory" | "credential_home") {
            inspection::fs_identity(&path)?
        } else {
            adapter::program_fingerprint(&path)?
        };
        if actual != binding.fingerprint {
            return Err(stale());
        }
    }
    Ok(())
}
pub(super) fn command(plan: &ObservationPlan, cwd: &Path, home: &Path) -> Result<Command> {
    let mut command = Command::new(tool_path(plan, "git")?.to_path()?);
    let exec = tool_path(plan, "exec_directory")?.to_path()?;
    let path = std::env::join_paths([exec.as_path(), Path::new("/usr/bin"), Path::new("/bin")])
        .map_err(|_| unsupported("Transport executable path cannot be represented"))?;
    command
        .env_clear()
        .current_dir(cwd)
        .env("PATH", path)
        .env("HOME", home)
        .env("XDG_CONFIG_HOME", home)
        .env("CURL_HOME", home)
        .env("LANG", "C")
        .env("LC_ALL", "C")
        .env("TZ", "UTC")
        .env("GIT_EXEC_PATH", exec)
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_NO_LAZY_FETCH", "1")
        .env("GIT_NO_REPLACE_OBJECTS", "1")
        .env("GIT_ASKPASS", "")
        .env(
            "GIT_ALLOW_PROTOCOL",
            match plan.transport {
                Transport::Https => "https",
                Transport::Ssh => "ssh",
                _ => "file",
            },
        )
        .args([
            "--no-pager",
            "--literal-pathspecs",
            "-c",
            "core.hooksPath=",
            "-c",
            "core.fsmonitor=false",
            "-c",
            "core.untrackedCache=false",
            "-c",
            "init.templateDir=",
            "-c",
            "maintenance.auto=false",
            "-c",
            "gc.auto=0",
            "-c",
            "http.sslVerify=true",
            "-c",
            "http.followRedirects=false",
            "-c",
            "http.emptyAuth=false",
            "-c",
            "http.proactiveAuth=none",
            "-c",
            "http.proxy=",
            "-c",
            "credential.helper=",
            "-c",
            "core.askPass=",
            "-c",
            "http.extraHeader=",
            "-c",
            "http.cookieFile=",
            "-c",
            "http.saveCookies=false",
            "-c",
            "submodule.recurse=false",
        ]);
    if let Some(scope) = &plan.authentication {
        command
            .args([
                "-c",
                "http.proactiveAuth=basic",
                "-c",
                "credential.useHttpPath=true",
                "-c",
            ])
            .arg(format!("credential.username={}", scope.account))
            .arg("-c")
            .arg(format!(
                "credential.helper={}",
                crate::credentials::helper_command(scope, &plan.tools)?
            ));
    }
    if plan.transport == Transport::Ssh {
        command
            .env(
                "GIT_SSH_COMMAND",
                super::ssh_transport::command(&plan.tools, home)?,
            )
            .env("GIT_SSH_VARIANT", "ssh");
    }
    if let Some(ca) = plan
        .tools
        .iter()
        .find(|t| t.role == "certificate_authority")
    {
        let mut argument = std::ffi::OsString::from("http.sslCAInfo=");
        argument.push(ca.path.to_path()?);
        command.arg("-c").arg(argument);
    }
    Ok(command)
}
fn local_target(root: &Path, url: &str, policy: &remote::TransportOptions) -> Result<PathBuf> {
    let allowed = policy.local_fixture_root.as_ref().ok_or_else(|| {
        unsupported(
            "Local transport is restricted to an explicitly configured disposable fixture root",
        )
    })?;
    let candidate = if url.starts_with("file://") {
        url::Url::parse(url)
            .map_err(|_| unsupported("Invalid local fixture URL"))?
            .to_file_path()
            .map_err(|_| unsupported("Invalid local fixture path"))?
    } else {
        let path = Path::new(url);
        if path.is_absolute() {
            path.to_path_buf()
        } else {
            root.join(path)
        }
    };
    if candidate
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
        || !candidate.starts_with(allowed)
    {
        return Err(unsupported(
            "Local transport destination is outside the approved fixture root",
        ));
    }
    let target = fs::canonicalize(&candidate)?;
    if !target.starts_with(fs::canonicalize(allowed)?) || !target.is_dir() {
        return Err(unsupported("Local fixture destination binding is invalid"));
    }
    Ok(target)
}
#[derive(Debug, Clone, serde::Serialize, serde::Deserialize, schemars::JsonSchema)]
pub struct UpstreamComparison {
    pub upstream_tip: String,
    pub ahead: u64,
    pub behind: u64,
    pub observed_at_ms: u64,
    pub incoming: Vec<String>,
    pub outgoing: Vec<String>,
}

impl ControlledWrites {
    fn persist_observation(&mut self, stored: &StoredObservation) -> Result<()> {
        let payload = serde_json::to_string(stored)?;
        if payload.len() > 1024 * 1024 {
            return Err(fail(
                ErrorKind::OutputLimit,
                "Observation record exceeds 1 MiB",
            ));
        }
        self.workspace.connection().execute(
            "INSERT OR REPLACE INTO state(key,value) VALUES(?1,?2)",
            params![
                format!("remote-observation:{}", stored.value.plan.id),
                payload
            ],
        )?;
        Ok(())
    }
    fn observation(&mut self, id: &str) -> Result<StoredObservation> {
        Uuid::parse_str(id).map_err(|_| stale())?;
        let payload: Option<String> = self
            .workspace
            .connection()
            .query_row(
                "SELECT value FROM state WHERE key=?1",
                [format!("remote-observation:{id}")],
                |r| r.get(0),
            )
            .optional()?;
        let stored: StoredObservation = serde_json::from_str(&payload.ok_or_else(stale)?)?;
        if stored.version != 1 {
            return Err(fail(
                ErrorKind::NewerSchema,
                "Unsupported remote observation version",
            ));
        }
        Ok(stored)
    }
    pub(crate) fn check_upstream(
        &mut self,
        workspace: &WorkspaceId,
        entry: &crate::workspace::StoredWorktree,
        options: &ReadOptions,
    ) -> Result<UpstreamComparison> {
        let config = self.application_remotes(entry, options)?;
        let remote = config
            .upstream_remote
            .as_deref()
            .ok_or_else(|| unsupported("No upstream configured"))?;
        let reference = config
            .upstream_ref
            .as_deref()
            .ok_or_else(|| unsupported("No upstream branch configured"))?;
        let plan = self.propose_observation(workspace, entry, remote, reference, options, true)?;
        let observed = self.execute_observation(&plan, options.cancellation.clone())?;
        if let Some(issue) = observed.issue {
            return Err(fail(issue.kind, &issue.message));
        }
        let tip = observed
            .oid
            .ok_or_else(|| unsupported("Upstream branch missing on server"))?;
        let root = entry.metadata.root.to_path()?;
        let head = inspection::read(&root, options, |s| {
            inspection::output_text(s.git(&["rev-parse", "--verify", "HEAD"])?)
        })?;
        let local = ObjectId::parse(&head, &entry.metadata.object_format)?;
        let range = format!("{}...{}", local.hex, tip.hex);
        let args = ["rev-list", "--left-right", "--count", &range, "--"];
        let mut alternate = None;
        let counts = match inspection::read(&root, options, |s| s.git(&args)) {
            Ok(bytes) => bytes,
            Err(_) => {
                // New remote commits may be absent locally. Compare the isolated download
                // with the local graph without importing refs or touching the worktree.
                let capture = self.propose_capture(workspace, entry, &plan.id, options)?;
                let result = self.execute_capture(&capture, options.cancellation.clone())?;
                if let Some(issue) = result.issue {
                    return Err(fail(issue.kind, &issue.message));
                }
                if result.artifact.is_none() {
                    return Err(unsupported("Upstream history unavailable"));
                }
                let dir = self
                    .workspace
                    .data_directory()
                    .join("network")
                    .join(&capture.transport.id);
                let mut cmd = command(&capture.transport, &root, &dir.join("home"))?;
                cmd.env(
                    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
                    std::env::join_paths([dir.join("transport.git/objects")])
                        .map_err(|_| unsupported("Unsupported object directory path"))?,
                )
                .args(args);
                let output = process::bounded_input(cmd, options, None)?;
                if !output.status.success() {
                    return Err(unsupported("Cannot compare upstream history"));
                }
                alternate = Some((capture.transport, dir));
                output.stdout
            }
        };
        let text = inspection::output_text(counts)?;
        let (ahead, behind) = text
            .split_once('\t')
            .ok_or_else(|| unsupported("Invalid comparison counts"))?;
        let summaries = |from: &str, to: &str| -> Result<Vec<String>> {
            let range = format!("{from}..{to}");
            let args = [
                "log",
                "--no-decorate",
                "--no-show-signature",
                "--format=%h %s",
                "-50",
                &range,
                "--",
            ];
            let bytes = if let Some((transport, dir)) = &alternate {
                let mut cmd = command(transport, &root, &dir.join("home"))?;
                cmd.env(
                    "GIT_ALTERNATE_OBJECT_DIRECTORIES",
                    std::env::join_paths([dir.join("transport.git/objects")])
                        .map_err(|_| unsupported("Unsupported object directory path"))?,
                )
                .args(args);
                let result = process::bounded_input(cmd, options, None)?;
                if !result.status.success() {
                    return Err(unsupported("Cannot read upstream commits"));
                }
                result.stdout
            } else {
                inspection::read(&root, options, |session| session.git(&args))?
            };
            Ok(String::from_utf8_lossy(&bytes)
                .lines()
                .map(str::to_owned)
                .collect())
        };
        Ok(UpstreamComparison {
            upstream_tip: tip.hex.clone(),
            ahead: ahead
                .parse()
                .map_err(|_| unsupported("Invalid ahead count"))?,
            behind: behind
                .parse()
                .map_err(|_| unsupported("Invalid behind count"))?,
            observed_at_ms: observed.observed_at_ms.ok_or_else(stale)?,
            incoming: if behind == "0" {
                Vec::new()
            } else {
                summaries(&local.hex, &tip.hex)?
            },
            outgoing: if ahead == "0" {
                Vec::new()
            } else {
                summaries(&tip.hex, &local.hex)?
            },
        })
    }
    pub(crate) fn propose_observation(
        &mut self,
        workspace: &WorkspaceId,
        entry: &crate::workspace::StoredWorktree,
        remote: &str,
        reference: &str,
        options: &ReadOptions,
        probe_missing_profile: bool,
    ) -> Result<ObservationPlan> {
        let previous = std::mem::replace(&mut self.options.process, options.clone());
        let result = self
            .prepare_transport_plan_inner(
                workspace,
                entry,
                remote,
                reference,
                options,
                probe_missing_profile,
            )
            .and_then(|plan| {
                self.persist_observation(&StoredObservation {
                    version: 1,
                    session: self.session.clone(),
                    value: Observation {
                        plan: plan.clone(),
                        phase: ObservationPhase::Proposed,
                        oid: None,
                        observed_at_ms: None,
                        issue: None,
                    },
                })?;
                Ok(plan)
            });
        self.options.process = previous;
        result
    }
    pub(super) fn prepare_transport_plan(
        &mut self,
        workspace: &WorkspaceId,
        entry: &crate::workspace::StoredWorktree,
        remote: &str,
        reference: &str,
        options: &ReadOptions,
    ) -> Result<ObservationPlan> {
        self.prepare_transport_plan_inner(workspace, entry, remote, reference, options, false)
    }
    fn prepare_transport_plan_inner(
        &mut self,
        workspace: &WorkspaceId,
        entry: &crate::workspace::StoredWorktree,
        remote: &str,
        reference: &str,
        options: &ReadOptions,
        probe_missing_profile: bool,
    ) -> Result<ObservationPlan> {
        if reference.len() > 1024 || !reference.starts_with("refs/heads/") {
            return Err(fail(
                ErrorKind::InvalidRequest,
                "Choose one full refs/heads/ reference",
            ));
        }
        let root = entry.metadata.root.to_path()?;
        inspection::read(&root, options, |s| {
            s.git(&["check-ref-format", reference]).map(|_| ())
        })?;
        policy::preflight(&entry.metadata, &self.options)?;
        let config =
            policy::effective(&entry.metadata, SigningPreference::Unsigned, &self.options)?;
        self.trusted(&entry.id, &entry.metadata, &config)?;
        let resolved = remote::resolve_for_observation(
            &root,
            self.options.global_config.as_deref(),
            remote,
            options,
        )?;
        let (transport_options, authentication_profile) = crate::authentication::effective(
            self.workspace.connection(),
            &self.options.remote,
            workspace,
            &entry.id,
            remote,
            &resolved.url,
            &resolved.transport,
        )?;
        let local = if resolved.transport == Transport::Local {
            Some(local_target(&root, &resolved.url, &transport_options)?)
        } else {
            None
        };
        let local_binding = local.as_deref().map(inspection::fs_identity).transpose()?;
        if resolved.transport == Transport::Ssh {
            super::ssh_transport::validate_destination(&resolved.url)?;
        }
        let mut tools = toolchain(
            options,
            transport_options.ca_file.as_deref(),
            &resolved.transport,
        )?;
        if resolved.transport == Transport::Ssh {
            if probe_missing_profile && transport_options.ssh.is_none() {
                let endpoint = super::ssh_transport::check_endpoint(&resolved.url, options)?;
                return Err(unsupported(&format!("{endpoint} accepted a TCP connection. Assign an SSH profile to check the upstream.")));
            }
            tools.extend(super::ssh_transport::bindings(
                transport_options.ssh.as_ref(),
            )?);
        }
        let authentication = if resolved.transport == Transport::Https {
            if let Some(policy) = transport_options.https_credentials.as_ref() {
                tools.extend(crate::credentials::bindings(policy)?);
                Some(crate::credentials::scope(&resolved.url, &policy.account)?)
            } else {
                None
            }
        } else {
            None
        };
        let plan = ObservationPlan {
            id: Uuid::new_v4().to_string(),
            workspace: workspace.clone(),
            worktree: entry.id.clone(),
            metadata: entry.metadata.clone(),
            remote: remote.into(),
            reference: reference.into(),
            destination: resolved
                .inspection
                .remotes
                .iter()
                .find(|r| r.name == remote)
                .ok_or_else(stale)?
                .fetch[0]
                .display
                .clone(),
            transport: resolved.transport.clone(),
            config_digest: resolved.inspection.config_digest,
            generation: resolved.inspection.generation,
            created_at_ms: now_ms(),
            tools,
            local_target: local.as_deref().map(NativePath::from_path),
            local_binding,
            authentication,
            authentication_profile,
        };
        Ok(plan)
    }
    pub(crate) fn cancel_observation(&mut self, id: &str) -> Result<()> {
        let mut stored = self.observation(id)?;
        if stored.value.phase == ObservationPhase::Proposed {
            stored.value.phase = ObservationPhase::Cancelled;
            self.persist_observation(&stored)?;
        }
        Ok(())
    }
    pub(crate) fn execute_observation(
        &mut self,
        plan: &ObservationPlan,
        cancellation: inspection::Cancellation,
    ) -> Result<Observation> {
        let previous =
            std::mem::replace(&mut self.options.process.cancellation, cancellation.clone());
        let result = self.execute_observation_inner(plan, cancellation);
        self.options.process.cancellation = previous;
        result
    }
    fn execute_observation_inner(
        &mut self,
        plan: &ObservationPlan,
        cancellation: inspection::Cancellation,
    ) -> Result<Observation> {
        let mut stored = self.observation(&plan.id)?;
        if stored.session != self.session
            || stored.value.phase != ObservationPhase::Proposed
            || serde_json::to_vec(&stored.value.plan)? != serde_json::to_vec(plan)?
        {
            return Err(stale());
        }
        let mut options = self.options.process.clone();
        options.cancellation = cancellation;
        options.max_output = 1024 * 1024;
        stored.value.phase = ObservationPhase::Running;
        self.persist_observation(&stored)?;
        let result = (|| {
            let _common = crate::locking::ExclusiveLock::acquire(
                File::open(plan.metadata.common_dir.to_path()?)?,
                "Shared repository is write-locked",
            )?;
            let url = self.revalidate_transport(plan, &options)?;
            let (_, home, repository) = self.initialize_transport(plan, &options)?;
            let mut probe = command(plan, &repository, &home)?;
            probe.args([
                "ls-remote",
                "--refs",
                "--exit-code",
                "--",
                &url,
                &plan.reference,
            ]);
            let output = process::transport(probe, &options, || Ok(()))?;
            if output.status.code() == Some(2) && output.stdout.is_empty() {
                return Ok(None);
            }
            if !output.status.success() {
                return Err(transport_failure(&output.stderr, "Git could not read the remote reference. The transport did not report a recognized cause."));
            }
            let line = inspection::output_text(output.stdout)?;
            let (oid, reference) = line
                .split_once('\t')
                .ok_or_else(|| fail(ErrorKind::InvalidData, "Invalid remote reference response"))?;
            if reference != plan.reference {
                return Err(fail(
                    ErrorKind::InvalidData,
                    "Remote returned an unexpected or ambiguous reference",
                ));
            }
            ObjectId::parse(oid, &plan.metadata.object_format).map(Some)
        })();
        match result {
            Ok(oid) => {
                stored.value.phase = ObservationPhase::Complete;
                stored.value.oid = oid;
                stored.value.observed_at_ms = Some(now_ms());
            }
            Err(error) => {
                stored.value.phase = if error.kind == ErrorKind::Cancelled {
                    ObservationPhase::Cancelled
                } else {
                    ObservationPhase::Blocked
                };
                stored.value.issue = Some(error.into());
            }
        }
        self.persist_observation(&stored)?;
        Ok(stored.value)
    }
    pub(super) fn revalidate_transport(
        &mut self,
        plan: &ObservationPlan,
        options: &ReadOptions,
    ) -> Result<String> {
        policy::preflight(&plan.metadata, &self.options)?;
        let config = policy::effective(&plan.metadata, SigningPreference::Unsigned, &self.options)?;
        self.trusted(&plan.worktree, &plan.metadata, &config)?;
        let resolved = remote::resolve_for_observation(
            &plan.metadata.root.to_path()?,
            self.options.global_config.as_deref(),
            &plan.remote,
            options,
        )?;
        if resolved.inspection.config_digest != plan.config_digest
            || resolved.inspection.generation != plan.generation
            || resolved.transport != plan.transport
        {
            return Err(stale());
        }
        let (transport_options, profile) = crate::authentication::effective(
            self.workspace.connection(),
            &self.options.remote,
            &plan.workspace,
            &plan.worktree,
            &plan.remote,
            &resolved.url,
            &resolved.transport,
        )?;
        if profile != plan.authentication_profile {
            return Err(stale());
        }
        if plan.transport == Transport::Ssh {
            super::ssh_transport::validate_destination(&resolved.url)?;
            let current = super::ssh_transport::bindings(transport_options.ssh.as_ref())?;
            let expected = plan
                .tools
                .iter()
                .filter(|b| b.role.starts_with("ssh_"))
                .cloned()
                .collect::<Vec<_>>();
            if current != expected {
                return Err(stale());
            }
        }
        if plan.transport == Transport::Https {
            let actual = transport_options
                .https_credentials
                .as_ref()
                .map(|p| crate::credentials::scope(&resolved.url, &p.account))
                .transpose()?;
            if actual != plan.authentication {
                return Err(stale());
            }
            if let Some(policy) = transport_options.https_credentials.as_ref() {
                let expected = plan
                    .tools
                    .iter()
                    .filter(|t| t.role.starts_with("credential_"))
                    .cloned()
                    .collect::<Vec<_>>();
                if crate::credentials::bindings(policy)? != expected {
                    return Err(stale());
                }
            }
        }
        validate_tools(plan)?;
        let url = if let Some(expected) = &plan.local_target {
            let target = local_target(
                &plan.metadata.root.to_path()?,
                &resolved.url,
                &self.options.remote,
            )?;
            if NativePath::from_path(&target) != *expected
                || Some(inspection::fs_identity(&target)?) != plan.local_binding
            {
                return Err(stale());
            }
            url::Url::from_file_path(target)
                .map_err(|_| unsupported("Invalid fixture URL"))?
                .to_string()
        } else {
            resolved.url
        };
        Ok(url)
    }
    pub(super) fn initialize_transport(
        &self,
        plan: &ObservationPlan,
        options: &ReadOptions,
    ) -> Result<(PathBuf, PathBuf, PathBuf)> {
        let base = self.workspace.data_directory().join("network");
        if !base.exists() {
            store::private_dir(&base)?;
        }
        use std::os::unix::fs::PermissionsExt;
        let metadata = fs::symlink_metadata(&base)?;
        if !metadata.is_dir() || metadata.is_symlink() || metadata.permissions().mode() & 0o077 != 0
        {
            return Err(unsupported("Unsafe network artifact directory"));
        }
        let directory = base.join(&plan.id);
        store::private_dir(&directory)?;
        let home = directory.join("home");
        store::private_dir(&home)?;
        if plan.transport == Transport::Ssh {
            super::ssh_transport::snapshot(&plan.tools, &home)?;
        }
        let repository = directory.join("transport.git");
        self.initialize_bare_repository(plan, &directory, &home, &repository, options)?;
        Ok((directory, home, repository))
    }
    /// Git init briefly creates a symlink to probe filesystem support. It has no
    /// untrusted input/template and is bounded by time/output; callers inspect
    /// completed artifacts before processing any downloaded objects.
    pub(super) fn initialize_bare_repository(
        &self,
        plan: &ObservationPlan,
        directory: &Path,
        home: &Path,
        repository: &Path,
        options: &ReadOptions,
    ) -> Result<()> {
        let mut init = command(plan, directory, home)?;
        init.args([
            "init",
            "--bare",
            "-q",
            "--object-format",
            if plan.metadata.object_format == ObjectFormat::Sha1 {
                "sha1"
            } else {
                "sha256"
            },
        ])
        .arg(repository);
        if !process::bounded_input(init, options, None)?
            .status
            .success()
        {
            return Err(fail(
                ErrorKind::InspectionFailed,
                "Cannot initialize isolated transport repository",
            ));
        }
        Ok(())
    }
    pub(super) fn completed_observation(
        &mut self,
        id: &str,
        workspace: &WorkspaceId,
        worktree: &WorktreeId,
    ) -> Result<Observation> {
        let stored = self.observation(id)?;
        if stored.value.plan.workspace != *workspace
            || stored.value.plan.worktree != *worktree
            || stored.value.phase != ObservationPhase::Complete
            || stored.value.oid.is_none()
            || stored.value.observed_at_ms.is_none()
        {
            return Err(fail(
                ErrorKind::InvalidRequest,
                "Choose a completed observation of an existing branch in this worktree",
            ));
        }
        Ok(stored.value)
    }
    pub(crate) fn observation_audit_detail(&self, payload: &str) -> Result<Observation> {
        let stored: StoredObservation = serde_json::from_str(payload)?;
        if stored.version != 1 {
            return Err(fail(
                ErrorKind::NewerSchema,
                "Unsupported observation record",
            ));
        }
        Ok(stored.value)
    }
    pub(crate) fn observations(
        &mut self,
        workspace: &WorkspaceId,
        worktree: Option<&WorktreeId>,
        offset: usize,
    ) -> Result<ObservationPage> {
        if offset > 1_000_000 {
            return Err(fail(
                ErrorKind::InvalidRequest,
                "Observation offset limit exceeded",
            ));
        }
        let (payloads, more) = {
            let mut statement = self.workspace.connection().prepare("SELECT value FROM state WHERE key LIKE 'remote-observation:%' AND json_extract(value,'$.value.plan.workspace')=?1 AND (?2 IS NULL OR json_extract(value,'$.value.plan.worktree')=?2) ORDER BY json_extract(value,'$.value.plan.created_at_ms') DESC,key LIMIT 51 OFFSET ?3")?;
            let rows = statement.query_map(
                params![workspace.0, worktree.map(|id| &id.0), offset as i64],
                |r| r.get::<_, String>(0),
            )?;
            let mut payloads = Vec::new();
            let mut size = 0;
            let mut more = false;
            for payload in rows {
                let payload = payload?;
                if payload.len() > 1024 * 1024 {
                    return Err(fail(
                        ErrorKind::OutputLimit,
                        "Stored observation exceeds 1 MiB",
                    ));
                }
                if payloads.len() == 50 || size + payload.len() > 4 * 1024 * 1024 {
                    more = true;
                    break;
                }
                size += payload.len();
                payloads.push(payload);
            }
            (payloads, more)
        };
        let mut items = Vec::new();
        for payload in payloads {
            let mut stored: StoredObservation = serde_json::from_str(&payload)?;
            if stored.version != 1 || stored.value.plan.workspace != *workspace {
                return Err(fail(
                    ErrorKind::NewerSchema,
                    "Invalid remote observation record",
                ));
            }
            if stored.value.phase == ObservationPhase::Running
                || (stored.value.phase == ObservationPhase::Proposed
                    && stored.session != self.session)
            {
                stored.value.phase = ObservationPhase::Interrupted;
            }
            items.push(stored.value);
        }
        let next = more.then_some(offset + items.len());
        Ok(ObservationPage { items, next })
    }
}

#[cfg(test)]
mod diagnostic_tests {
    use super::transport_failure;

    #[test]
    fn classifies_client_failures_without_retaining_destination_or_server_text() {
        for (diagnostic, prefix) in [
            (
                "ssh: connect to host private-host port 2222: Connection refused",
                "Connection refused.",
            ),
            (
                "ssh: Could not resolve hostname private-host: unknown host",
                "The remote hostname",
            ),
            (
                "fatal: unable to access 'https://private-host/repo': Connection timed out",
                "Connection timed out.",
            ),
            (
                "git@private-host: Permission denied (publickey).",
                "The SSH server rejected",
            ),
            (
                "remote: private-host: Permission denied (publickey).",
                "Unknown failure",
            ),
        ] {
            let error = transport_failure(diagnostic.as_bytes(), "Unknown failure");
            assert!(error.to_string().contains(prefix));
            assert!(!error.to_string().contains("private-host"));
        }
    }
}
