//! Host-selected agent identity, independent of repository/user SSH configuration.
use super::*;
use crate::remote::{observation::ToolBinding, SshPolicy};
use std::io::Read;
use std::os::unix::fs::{FileTypeExt, MetadataExt, OpenOptionsExt};

fn path(value: &Path, missing: &str) -> Result<PathBuf> {
    let value = fs::canonicalize(value).map_err(|error| {
        if error.kind() == std::io::ErrorKind::NotFound {
            fail(ErrorKind::Io, missing)
        } else {
            error.into()
        }
    })?;
    let text = value
        .to_str()
        .ok_or_else(|| unsupported("SSH policy paths require UTF-8"))?;
    // OpenSSH expands tokens/environment syntax inside several path options.
    if text.chars().any(|c| c.is_control() || "%$\"\\".contains(c)) {
        return Err(unsupported(
            "SSH policy path contains unsupported expansion syntax",
        ));
    }
    Ok(value)
}
fn policy_file(role: &str, value: &Path, limit: usize) -> Result<(ToolBinding, Vec<u8>)> {
    let missing = if role == "ssh_known_hosts" {
        "The known-hosts file is missing. Edit the SSH profile and choose the file containing the verified server key."
    } else {
        "The public identity file is missing. Edit the SSH profile and choose the Ed25519 public key registered with the server."
    };
    let value = path(value, missing)?;
    let mut file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW)
        .open(&value)?;
    let meta = file.metadata()?;
    if !meta.is_file()
        || meta.nlink() != 1
        || meta.mode() & 0o022 != 0
        || (meta.uid() != unsafe { libc::geteuid() } && meta.uid() != 0)
        || meta.len() > limit as u64
    {
        return Err(unsupported(
            "SSH policy requires bounded, protected regular files",
        ));
    }
    let mut bytes = Vec::new();
    Read::by_ref(&mut file)
        .take(limit as u64 + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() > limit {
        return Err(fail(
            ErrorKind::OutputLimit,
            "SSH policy file exceeds its bound",
        ));
    }
    let identity = format!("{}:{}:{:?}", meta.dev(), meta.ino(), meta.created().ok());
    if inspection::fs_identity(&value)? != identity {
        return Err(fail(
            ErrorKind::StaleReview,
            "SSH policy file identity changed",
        ));
    }
    if role == "ssh_public_identity" {
        let text = std::str::from_utf8(&bytes)
            .map_err(|_| unsupported("SSH public identity is invalid"))?;
        let mut fields = text.split_whitespace();
        let kind = fields.next();
        let key = fields.next();
        if kind != Some("ssh-ed25519")
            || key.is_none_or(|v| {
                v.len() != 68
                    || !v
                        .bytes()
                        .all(|b| b.is_ascii_alphanumeric() || b"+/=".contains(&b))
            })
            || text.trim_end_matches(['\r', '\n']).contains(['\r', '\n'])
        {
            return Err(unsupported("Select one plain Ed25519 public key; private keys and certificates are unsupported"));
        }
        // Prevent OpenSSH's implicit sibling certificate discovery.
        if fs::symlink_metadata(value.with_file_name(format!(
                "{}-cert.pub",
                value
                    .file_name()
                    .ok_or_else(|| unsupported("Invalid identity path"))?
                    .to_string_lossy()
            )))
        .is_ok()
        {
            return Err(unsupported(
                "Implicit SSH identity certificates are unsupported",
            ));
        }
    }
    let fingerprint = digest(
        &[
            value.as_os_str().as_encoded_bytes(),
            identity.as_bytes(),
            &bytes,
        ]
        .concat(),
    );
    Ok((
        ToolBinding {
            role: role.into(),
            path: NativePath::from_path(&value),
            fingerprint,
        },
        bytes,
    ))
}
pub(super) fn socket_binding(value: &Path) -> Result<ToolBinding> {
    // Keep the selected absolute socket spelling: canonicalizing /var to
    // /private/var can exceed Darwin's sockaddr_un limit even for a live agent.
    let text = value
        .to_str()
        .ok_or_else(|| unsupported("SSH agent path requires UTF-8"))?;
    if !value.is_absolute()
        || text.len() >= 104
        || text.chars().any(|c| c.is_control() || "%$\"\\".contains(c))
    {
        return Err(unsupported(
            "SSH agent socket path is too long or contains unsupported expansion syntax",
        ));
    }
    let canonical = path(value, "The SSH agent socket is missing. Start the agent that holds this key, then review and save the SSH profile. If the socket moved, select its new path.")?;
    let meta = fs::symlink_metadata(value)?;
    // A launchd listener may be mode 0666 inside a user-only 0700 directory.
    let private_parent = canonical
        .parent()
        .and_then(|dir| fs::metadata(dir).ok())
        .is_some_and(|dir| dir.uid() == unsafe { libc::geteuid() } && dir.mode() & 0o077 == 0);
    if !meta.file_type().is_socket()
        || meta.uid() != unsafe { libc::geteuid() }
        || (meta.mode() & 0o077 != 0 && !private_parent)
    {
        return Err(unsupported(
            "SSH agent must be a private socket owned by the current user",
        ));
    }
    Ok(ToolBinding {
        role: "ssh_agent_socket".into(),
        path: NativePath::from_path(value),
        fingerprint: inspection::fs_identity(value)?,
    })
}
pub(super) fn bindings(policy: Option<&SshPolicy>) -> Result<Vec<ToolBinding>> {
    let policy=policy.ok_or_else(||unsupported("SSH requires an explicit host-selected known-hosts file, public identity and agent socket"))?;
    Ok(vec![
        ToolBinding {
            role: "ssh_client".into(),
            path: NativePath::from_path(Path::new("/usr/bin/ssh")),
            fingerprint: adapter::program_fingerprint(Path::new("/usr/bin/ssh"))?,
        },
        policy_file("ssh_known_hosts", &policy.known_hosts, 1024 * 1024)?.0,
        policy_file("ssh_public_identity", &policy.public_identity, 1024)?.0,
        socket_binding(&policy.agent_socket)?,
    ])
}
fn shell_quote(value: &str) -> String {
    format!("'{}'", value.replace('\'', "'\\''"))
}
pub(super) fn command(bindings: &[ToolBinding], home: &Path) -> Result<String> {
    let get = |role: &str| -> Result<String> {
        if let Some(name) = snapshot_name(role) {
            let value = home
                .join(name)
                .into_os_string()
                .into_string()
                .map_err(|_| unsupported("Invalid SSH snapshot path"))?;
            if value
                .chars()
                .any(|c| c.is_control() || "%$\"\\".contains(c))
            {
                return Err(unsupported(
                    "SSH snapshot path contains unsupported expansion syntax",
                ));
            }
            return Ok(value);
        }
        bindings
            .iter()
            .find(|v| v.role == role)
            .ok_or_else(|| unsupported("SSH policy binding is missing"))?
            .path
            .to_path()?
            .into_os_string()
            .into_string()
            .map_err(|_| unsupported("Invalid SSH policy path"))
    };
    let mut args = vec![
        get("ssh_client")?,
        "-F".into(),
        "/dev/null".into(),
        "-i".into(),
        get("ssh_public_identity")?,
    ];
    for option in [
        "BatchMode=yes",
        "StrictHostKeyChecking=yes",
        "GlobalKnownHostsFile=/dev/null",
        "KnownHostsCommand=none",
        "UpdateHostKeys=no",
        "VerifyHostKeyDNS=no",
        "CheckHostIP=no",
        "IdentitiesOnly=yes",
        "IdentityFile=none",
        "CertificateFile=none",
        "PreferredAuthentications=publickey",
        "PubkeyAuthentication=yes",
        "PubkeyAcceptedAlgorithms=ssh-ed25519",
        "PasswordAuthentication=no",
        "KbdInteractiveAuthentication=no",
        "HostbasedAuthentication=no",
        "GSSAPIAuthentication=no",
        "NumberOfPasswordPrompts=0",
        "AddKeysToAgent=no",
        "UseKeychain=no",
        "PKCS11Provider=none",
        "SecurityKeyProvider=none",
        "ProxyCommand=none",
        "ProxyJump=none",
        "PermitLocalCommand=no",
        "LocalCommand=none",
        "ForwardAgent=no",
        "ClearAllForwardings=yes",
        "ControlMaster=no",
        "ControlPath=none",
        "RequestTTY=no",
        "ConnectTimeout=5",
        "ServerAliveInterval=5",
        "ServerAliveCountMax=1",
    ] {
        args.extend(["-o".into(), option.into()]);
    }
    for (key, role) in [
        ("UserKnownHostsFile", "ssh_known_hosts"),
        ("IdentityAgent", "ssh_agent_socket"),
    ] {
        args.extend(["-o".into(), format!("{key}=\"{}\"", get(role)?)]);
    }
    Ok(args
        .iter()
        .map(|v| shell_quote(v))
        .collect::<Vec<_>>()
        .join(" "))
}
pub(super) fn validate_destination(raw: &str) -> Result<()> {
    if crate::remote::urls::scp_parts(raw).is_some() {
        return Ok(());
    }
    let value =
        url::Url::parse(raw).map_err(|_| unsupported("SSH requires a canonical ssh:// URL"))?;
    if !raw.starts_with("ssh://")
        || value.scheme() != "ssh"
        || value.host_str().is_none()
        || value.username().is_empty()
        || value.password().is_some()
        || value.query().is_some()
        || value.fragment().is_some()
        || value.path() == "/"
        || !value
            .username()
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-".contains(&b))
        || value.username().starts_with('-')
    {
        return Err(unsupported(
            "SSH requires an explicit plain login and repository path without embedded secrets",
        ));
    }
    Ok(())
}

/// Only explicit upstream checks call this after trust and destination validation.
pub(super) fn check_endpoint(raw: &str, options: &ReadOptions) -> Result<String> {
    let (host, port) = if let Some((authority, _)) = crate::remote::urls::scp_parts(raw) {
        let (_, host) = authority
            .split_once('@')
            .ok_or_else(|| unsupported("Invalid SSH host"))?;
        (host.to_owned(), 22)
    } else {
        let url = url::Url::parse(raw).map_err(|_| unsupported("Invalid SSH URL"))?;
        (
            url.host_str()
                .ok_or_else(|| unsupported("Missing SSH host"))?
                .to_owned(),
            url.port().unwrap_or(22),
        )
    };
    let endpoint = format!("{host}:{port}");
    let mut probe = std::process::Command::new("/usr/bin/nc");
    probe.env_clear().env("LC_ALL", "C").args([
        "-z",
        "-v",
        "--",
        host.trim_matches(['[', ']']),
        &port.to_string(),
    ]);
    let mut bounds = options.clone();
    bounds.timeout = bounds.timeout.min(Duration::from_secs(5));
    let output = match process::bounded_input(probe, &bounds, None) {
        Ok(output) => output,
        Err(error) if error.kind == ErrorKind::Timeout => {
            return Err(fail(
                ErrorKind::Timeout,
                &format!("Connection check timed out for {endpoint}."),
            ))
        }
        Err(error) => return Err(error),
    };
    if output.status.success() {
        return Ok(endpoint);
    }
    let diagnostic = String::from_utf8_lossy(&output.stderr).to_ascii_lowercase();
    let reason = if diagnostic.contains("connection refused") {
        "Connection refused. Check that the Git service is running and listening on this port."
    } else if diagnostic.contains("getaddrinfo")
        || diagnostic.contains("nodename nor servname")
        || diagnostic.contains("name or service not known")
    {
        "The hostname could not be resolved. Check the hostname and DNS."
    } else if diagnostic.contains("no route to host")
        || diagnostic.contains("network is unreachable")
    {
        "No network route to the host. Check your network or VPN."
    } else {
        "Could not establish a TCP connection."
    };
    Err(fail(
        ErrorKind::Unavailable,
        &format!("{endpoint} — {reason}"),
    ))
}

fn snapshot_name(role: &str) -> Option<&'static str> {
    match role {
        "ssh_known_hosts" => Some("ssh-known-hosts"),
        "ssh_public_identity" => Some("ssh-identity.pub"),
        _ => None,
    }
}
pub(super) fn snapshot(bindings: &[ToolBinding], home: &Path) -> Result<()> {
    for binding in bindings {
        let Some(name) = snapshot_name(&binding.role) else {
            continue;
        };
        let path = binding.path.to_path()?;
        let limit = if binding.role == "ssh_public_identity" {
            1024
        } else {
            1024 * 1024
        };
        let (actual, bytes) = policy_file(&binding.role, &path, limit)?;
        if &actual != binding {
            return Err(fail(
                ErrorKind::StaleReview,
                "SSH policy changed before snapshot",
            ));
        }
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .mode(0o600)
            .custom_flags(libc::O_NOFOLLOW)
            .open(home.join(name))?;
        file.write_all(&bytes)?;
        store::sync(&file)?;
    }
    store::sync_dir(home)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn checks_profileless_endpoint_before_and_after_listener_stops() {
        let listener = std::net::TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let address = listener.local_addr().unwrap();
        let url = format!("ssh://git@{address}/team/project.git");
        let options = ReadOptions::default();
        assert_eq!(check_endpoint(&url, &options).unwrap(), address.to_string());
        drop(listener);
        let error = check_endpoint(&url, &options).unwrap_err();
        assert!(error
            .to_string()
            .contains(&format!("{address} — Connection refused.")));
    }

    #[test]
    fn missing_agent_identifies_the_resource_and_recovery() {
        let missing = Path::new("/tmp").join(uuid::Uuid::new_v4().to_string());
        let error = socket_binding(&missing).unwrap_err();
        assert_eq!(error.kind, ErrorKind::Io);
        assert!(error.to_string().contains("SSH agent socket is missing"));
    }

    #[test]
    fn actual_ssh_configuration_disables_fallback_and_preserves_shell_quoted_paths() {
        let bindings = vec![
            ToolBinding {
                role: "ssh_client".into(),
                path: NativePath::from_path(Path::new("/usr/bin/ssh")),
                fingerprint: String::new(),
            },
            ToolBinding {
                role: "ssh_agent_socket".into(),
                path: NativePath::from_path(Path::new("/tmp/agent's socket")),
                fingerprint: String::new(),
            },
        ];
        let home =
            std::env::temp_dir().join(format!("gitfleet SSH policy's files-{}", Uuid::new_v4()));
        fs::create_dir(&home).unwrap();
        fs::write(
            home.join("ssh-identity.pub"),
            b"public fixture; -G does not connect or authenticate\n",
        )
        .unwrap();
        let policy = command(&bindings, &home).unwrap();
        let effective = || {
            let result = std::process::Command::new("/bin/sh")
                .env_clear()
                .env("PATH", "/usr/bin:/bin")
                .args(["-c", &format!("{policy} -G fixture.invalid")])
                .output()
                .unwrap();
            assert!(
                result.status.success(),
                "{}",
                String::from_utf8_lossy(&result.stderr)
            );
            String::from_utf8(result.stdout).unwrap()
        };
        let actual = effective();
        for expected in [
            "batchmode yes",
            "stricthostkeychecking true",
            "identitiesonly yes",
            "pubkeyacceptedalgorithms ssh-ed25519",
            "passwordauthentication no",
            "kbdinteractiveauthentication no",
            "forwardagent no",
            "addkeystoagent false",
            "updatehostkeys false",
            "identityagent /tmp/agent's socket",
        ] {
            assert!(actual.contains(expected), "Missing {expected}: {actual}");
        }
        assert!(actual.contains(&format!(
            "userknownhostsfile {}/ssh-known-hosts",
            home.display()
        )));
        assert!(actual.contains(&format!("identityfile {}/ssh-identity.pub", home.display())));
        fs::remove_file(home.join("ssh-identity.pub")).unwrap();
        let missing = effective();
        let identities = missing
            .lines()
            .filter(|s| s.starts_with("identityfile "))
            .collect::<Vec<_>>();
        assert_eq!(identities, vec!["identityfile none"]);
        fs::remove_dir(home).unwrap();
        assert!(command(&bindings, Path::new("/tmp/%d-expanded")).is_err());
        assert!(command(&bindings, Path::new("/tmp/$HOME-expanded")).is_err());
    }
}
