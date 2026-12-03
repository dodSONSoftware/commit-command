use super::*;
use std::{
    fs::OpenOptions,
    io::{Read, Seek, SeekFrom, Write},
};
const MAX_IGNORE_BYTES: u64 = 1024 * 1024;

fn exact_pattern(path: &NativePath) -> Result<Vec<u8>> {
    let relative = path.relative()?;
    let bytes = relative.as_os_str().as_encoded_bytes();
    if bytes.contains(&b'\n') || bytes.contains(&b'\r') {
        return Err(invalid(
            "Filenames containing line breaks cannot be added to .gitignore",
        ));
    }
    let mut pattern = vec![b'/'];
    for byte in bytes {
        if matches!(byte, b'*' | b'?' | b'[' | b']' | b'!' | b'#' | b' ') {
            pattern.push(b'\\');
        }
        pattern.push(*byte);
    }
    Ok(pattern)
}
impl Application {
    pub(super) fn ignore_tracked(
        &mut self,
        workspace: &str,
        worktree: &str,
        path: &NativePath,
        generation: &str,
    ) -> Result<StoredWorktree> {
        let relative = path.relative()?;
        let root = self.repository_folder(workspace, Some(worktree))?;
        let id = self.active(workspace)?;
        let tree = WorktreeId(worktree.to_owned());
        let current = self
            .writes
            .workspace
            .refresh_with_options(&id, &tree, &self.read_options)?;
        if !current.status.as_ref().is_some_and(|status| {
            status.generation == generation
                && status.changes.iter().any(|c| {
                    c.path == *path
                        && !c.conflict
                        && matches!(c.index, '.' | 'M')
                        && matches!(c.worktree, '.' | 'M')
                        && c.index_mode.starts_with("100")
                })
        }) {
            return Err(invalid(
                "The tracked change has changed. Refresh the repository and review it again.",
            ));
        }
        let directory =
            nearest_ignore_directory(&root, relative.parent().unwrap_or(Path::new("")))?;
        let target = root.join(&relative);
        if relative.file_name() == Some(std::ffi::OsStr::new(".gitignore"))
            || !std::fs::symlink_metadata(&target)?.is_file()
        {
            return Err(invalid(
                "Choose a regular tracked file other than .gitignore.",
            ));
        }
        let remove = |dry_run: bool| -> Result<()> {
            let mut args =
                inspection::strings(&["-c", "core.hooksPath=/dev/null", "rm", "--cached"]);
            if dry_run {
                args.push("--dry-run".into());
            }
            args.push("--".into());
            args.push(relative.as_os_str().into());
            if !crate::process::git(&root, &args, &self.read_options)?
                .status
                .success()
            {
                return Err(invalid("Git could not stop tracking this file. Check for separately staged edits or a locked index, then refresh and retry."));
            }
            Ok(())
        };
        remove(true)?;
        if !matches_ignore_rule(&root, &relative, &self.read_options, true)? {
            let local = target.strip_prefix(&directory).map_err(|_| stale())?;
            append_pattern(
                &directory,
                &exact_pattern(&NativePath::from_path(local))?,
                || self.check_ignore_edit(workspace, worktree),
            )?;
        }
        if !matches_ignore_rule(&root, &relative, &self.read_options, true)? {
            return Err(invalid(
                "The ignore rule did not take effect. The file is still tracked.",
            ));
        }
        self.check_ignore_edit(workspace, worktree)?;
        remove(false)?;
        self.writes
            .workspace
            .refresh_with_options(&id, &tree, &self.read_options)
    }
    pub(super) fn ignore_untracked(
        &mut self,
        workspace: &str,
        worktree: &str,
        path: &NativePath,
    ) -> Result<StoredWorktree> {
        let pattern = exact_pattern(path)?;
        let root = self.repository_folder(workspace, Some(worktree))?;
        let id = self.active(workspace)?;
        let tree = WorktreeId(worktree.to_owned());
        let current = self
            .writes
            .workspace
            .refresh_with_options(&id, &tree, &self.read_options)?;
        if !current.status.as_ref().is_some_and(|status| {
            status
                .changes
                .iter()
                .any(|change| change.path == *path && change.index == '?' && !change.conflict)
        }) {
            return Err(invalid("Only currently untracked files can be added to .gitignore. Refresh the repository."));
        }
        append_pattern(&root, &pattern, || {
            self.entry(workspace, worktree)?;
            if self.read_options.cancellation.is_cancelled() {
                return Err(Error::with_kind(
                    ErrorKind::Cancelled,
                    "Ignore operation cancelled",
                ));
            }
            Ok(())
        })?;
        self.writes
            .workspace
            .refresh_with_options(&id, &tree, &self.read_options)
    }
}
fn append_pattern(
    root: &Path,
    pattern: &[u8],
    mut check: impl FnMut() -> Result<()>,
) -> Result<()> {
    let target = root.join(".gitignore");
    if let Ok(metadata) = std::fs::symlink_metadata(&target) {
        if !metadata.is_file() || metadata.is_symlink() {
            return Err(invalid(".gitignore must be a regular file, not a symlink"));
        }
    }
    let mut options = OpenOptions::new();
    options.read(true).append(true).create(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    check()?;
    let mut file = options.open(&target)?;
    let metadata = file.metadata()?;
    if !metadata.is_file() || metadata.len() > MAX_IGNORE_BYTES {
        return Err(invalid(
            ".gitignore must be a regular file of at most 1 MiB",
        ));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if metadata.nlink() != 1 {
            return Err(invalid(".gitignore must not be a hard link"));
        }
    }
    let mut existing = Vec::new();
    Read::by_ref(&mut file)
        .take(MAX_IGNORE_BYTES + 1)
        .read_to_end(&mut existing)?;
    if existing.len() as u64 > MAX_IGNORE_BYTES {
        return Err(invalid(".gitignore exceeds 1 MiB"));
    }
    let newline: &[u8] = if existing.windows(2).any(|pair| pair == b"\r\n") {
        b"\r\n"
    } else {
        b"\n"
    };
    let mut addition = Vec::new();
    if !existing.is_empty() && !existing.ends_with(b"\n") {
        addition.extend_from_slice(newline);
    }
    for byte in pattern {
        if *byte == b'\n' {
            addition.extend_from_slice(newline);
        } else {
            addition.push(*byte);
        }
    }
    addition.extend_from_slice(newline);
    check()?;
    if file.seek(SeekFrom::End(0))? != existing.len() as u64 {
        return Err(Error::with_kind(
            ErrorKind::ConcurrentChange,
            ".gitignore changed; try again",
        ));
    }
    file.write_all(&addition)?;
    file.sync_all()?;
    Ok(())
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn escapes_literal_paths_and_refuses_pattern_injection() {
        assert_eq!(
            exact_pattern(&NativePath::Utf8("dir/#file [1]*?.txt ".into())).unwrap(),
            b"/dir/\\#file\\ \\[1\\]\\*\\?.txt\\ "
        );
        for path in ["../outside", "/absolute", ".git/config", "line\nbreak"] {
            assert!(exact_pattern(&NativePath::Utf8(path.into())).is_err());
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct IgnoredFiles {
    pub paths: Vec<NativePath>,
    pub complete: bool,
    pub next: Option<usize>,
}
#[derive(Debug, Clone, Serialize, Deserialize, JsonSchema)]
pub struct GitignoreDocument {
    pub content: String,
    pub fingerprint: String,
    pub exists: bool,
}

fn ignore_bytes(root: &Path) -> Result<Option<Vec<u8>>> {
    let target = root.join(".gitignore");
    match std::fs::symlink_metadata(&target) {
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(error.into()),
        Ok(metadata) if !metadata.is_file() || metadata.is_symlink() => {
            return Err(invalid(".gitignore must be a regular file, not a symlink"))
        }
        Ok(_) => {}
    }
    let mut options = OpenOptions::new();
    options.read(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK);
    }
    let mut file = options.open(target)?;
    let metadata = file.metadata()?;
    if !metadata.is_file() || metadata.len() > MAX_IGNORE_BYTES {
        return Err(invalid(
            ".gitignore must be a regular file of at most 1 MiB",
        ));
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::MetadataExt;
        if metadata.nlink() != 1 {
            return Err(invalid(".gitignore must not be a hard link"));
        }
    }
    let mut bytes = Vec::new();
    Read::by_ref(&mut file)
        .take(MAX_IGNORE_BYTES + 1)
        .read_to_end(&mut bytes)?;
    if bytes.len() as u64 > MAX_IGNORE_BYTES {
        return Err(invalid(".gitignore exceeds 1 MiB"));
    }
    Ok(Some(bytes))
}
fn document_fingerprint(bytes: Option<&[u8]>) -> String {
    let mut identity = vec![u8::from(bytes.is_some())];
    identity.extend_from_slice(bytes.unwrap_or_default());
    digest(&identity)
}
fn replace_ignore(
    root: &Path,
    expected: &str,
    bytes: &[u8],
    mut check: impl FnMut() -> Result<()>,
) -> Result<()> {
    if bytes.len() as u64 > MAX_IGNORE_BYTES {
        return Err(invalid(".gitignore exceeds 1 MiB"));
    }
    let before = ignore_bytes(root)?;
    if document_fingerprint(before.as_deref()) != expected {
        return Err(Error::with_kind(ErrorKind::ConcurrentChange, ".gitignore changed outside this editor. Reload it before saving; your draft has been kept."));
    }
    check()?;
    let target = root.join(".gitignore");
    let temporary = root.join(format!(".commit-command-gitignore-{}.tmp", Uuid::new_v4()));
    let result = (|| -> Result<()> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        if before.is_some() {
            file.set_permissions(std::fs::metadata(&target)?.permissions())?;
        }
        file.write_all(bytes)?;
        file.sync_all()?;
        check()?;
        if document_fingerprint(ignore_bytes(root)?.as_deref()) != expected {
            return Err(Error::with_kind(ErrorKind::ConcurrentChange, ".gitignore changed while saving. Reload it before saving; your draft has been kept."));
        }
        if before.is_some() {
            std::fs::rename(&temporary, &target)?;
        } else {
            std::fs::hard_link(&temporary, &target)?;
            std::fs::remove_file(&temporary)?;
        }
        #[cfg(unix)]
        {
            std::fs::File::open(root)?.sync_all()?;
        }
        Ok(())
    })();
    if result.is_err() {
        let _ = std::fs::remove_file(&temporary);
    }
    result
}
fn is_ignored(root: &Path, path: &Path, options: &inspection::ReadOptions) -> Result<bool> {
    matches_ignore_rule(root, path, options, false)
}
fn matches_ignore_rule(
    root: &Path,
    path: &Path,
    options: &inspection::ReadOptions,
    including_tracked: bool,
) -> Result<bool> {
    let mut args = inspection::strings(&[
        "--no-literal-pathspecs",
        "check-ignore",
        "--quiet",
        "--stdin",
        "-z",
    ]);
    if including_tracked {
        args.push("--no-index".into());
    }
    // Prefix with ./ so a filename beginning with :(...) is never pathspec magic.
    let mut input = b"./".to_vec();
    input.extend_from_slice(path.as_os_str().as_encoded_bytes());
    input.push(0);
    let output = crate::process::git_input(root, &args, options, Some(input))?;
    match output.status.code() {
        Some(0) => Ok(true),
        Some(1) => Ok(false),
        _ => Err(invalid("Git could not check the ignore rule for this path")),
    }
}
/// Use the deepest existing ignore file so nested rules cannot override the exception.
/// Never follow a symlink or cross into another repository while finding it.
fn nearest_ignore_directory(root: &Path, parent: &Path) -> Result<PathBuf> {
    let mut current = root.to_path_buf();
    let mut selected = current.clone();
    for component in parent.components() {
        if !matches!(component, std::path::Component::Normal(_)) {
            return Err(invalid("Invalid ignore-file directory"));
        }
        current.push(component);
        let metadata = std::fs::symlink_metadata(&current)?;
        if !metadata.is_dir()
            || metadata.is_symlink()
            || std::fs::symlink_metadata(current.join(".git")).is_ok()
        {
            return Err(invalid(
                "Ignore rules cannot cross a symlink or nested repository boundary",
            ));
        }
        if std::fs::symlink_metadata(current.join(".gitignore")).is_ok() {
            selected = current.clone();
        }
    }
    Ok(selected)
}
impl Application {
    fn check_ignore_edit(&self, workspace: &str, worktree: &str) -> Result<()> {
        self.entry(workspace, worktree)?;
        if self.read_options.cancellation.is_cancelled() {
            return Err(Error::with_kind(
                ErrorKind::Cancelled,
                "Ignore-file operation cancelled",
            ));
        }
        Ok(())
    }
    pub(super) fn ignored_files(
        &self,
        workspace: &str,
        worktree: &str,
        cursor: usize,
        filter: &str,
    ) -> Result<IgnoredFiles> {
        let root = self.repository_folder(workspace, Some(worktree))?;
        let output = crate::process::git(
            &root,
            &inspection::strings(&[
                "ls-files",
                "--others",
                "--ignored",
                "--exclude-standard",
                "-z",
            ]),
            &self.read_options,
        )?;
        if !output.status.success() {
            return Err(invalid("Git could not list ignored files"));
        }
        let filter = filter.to_lowercase();
        let mut paths = Vec::new();
        let mut matched = 0;
        for raw in output
            .stdout
            .split(|byte| *byte == 0)
            .filter(|raw| !raw.is_empty())
        {
            let path = NativePath::from_git(raw)?;
            if path.relative().is_err()
                || !path
                    .to_path()?
                    .to_string_lossy()
                    .to_lowercase()
                    .contains(&filter)
            {
                continue;
            }
            matched += 1;
            if matched <= cursor {
                continue;
            }
            if paths.len() == 200 {
                return Ok(IgnoredFiles {
                    next: Some(cursor + paths.len()),
                    paths,
                    complete: false,
                });
            }
            paths.push(path);
        }
        Ok(IgnoredFiles {
            paths,
            complete: true,
            next: None,
        })
    }
    pub(super) fn gitignore_document(
        &self,
        workspace: &str,
        worktree: &str,
    ) -> Result<GitignoreDocument> {
        let root = self.repository_folder(workspace, Some(worktree))?;
        let bytes = ignore_bytes(&root)?;
        Ok(GitignoreDocument {
            fingerprint: document_fingerprint(bytes.as_deref()),
            exists: bytes.is_some(),
            content: String::from_utf8(bytes.unwrap_or_default()).map_err(|_| {
                invalid(".gitignore is not UTF-8. Use an external editor to preserve its encoding.")
            })?,
        })
    }
    pub(super) fn save_gitignore(
        &mut self,
        workspace: &str,
        worktree: &str,
        content: &str,
        fingerprint: &str,
    ) -> Result<StoredWorktree> {
        let root = self.repository_folder(workspace, Some(worktree))?;
        if content.contains('\0') {
            return Err(invalid(".gitignore cannot contain NUL characters"));
        }
        let existing = ignore_bytes(&root)?;
        let content = if existing
            .as_ref()
            .is_some_and(|bytes| bytes.windows(2).any(|pair| pair == b"\r\n"))
        {
            content.replace("\r\n", "\n").replace('\n', "\r\n")
        } else {
            content.to_owned()
        };
        replace_ignore(&root, fingerprint, content.as_bytes(), || {
            self.check_ignore_edit(workspace, worktree)
        })?;
        self.writes.workspace.refresh_with_options(
            &self.active(workspace)?,
            &WorktreeId(worktree.into()),
            &self.read_options,
        )
    }
    pub(super) fn unignore_path(
        &mut self,
        workspace: &str,
        worktree: &str,
        path: &NativePath,
    ) -> Result<StoredWorktree> {
        let relative = path.relative()?;
        let pattern = exact_pattern(path)?;
        let root = self.repository_folder(workspace, Some(worktree))?;
        std::fs::symlink_metadata(root.join(&relative))?;
        if !is_ignored(&root, &relative, &self.read_options)? {
            return Err(invalid(
                "This file is no longer ignored. Refresh the ignored files list.",
            ));
        }
        // Remove the exact root rules created by Ignore before adding exceptions.
        if let Some(before) = ignore_bytes(&root)? {
            let after: Vec<u8> = before
                .split_inclusive(|byte| *byte == b'\n')
                .filter(|line| {
                    let line = line.strip_suffix(b"\n").unwrap_or(line);
                    line.strip_suffix(b"\r").unwrap_or(line) != pattern
                })
                .flatten()
                .copied()
                .collect();
            if after != before {
                replace_ignore(&root, &document_fingerprint(Some(&before)), &after, || {
                    self.check_ignore_edit(workspace, worktree)
                })?;
            }
        }
        let mut parents: Vec<PathBuf> = relative
            .ancestors()
            .skip(1)
            .filter(|parent| !parent.as_os_str().is_empty())
            .map(Path::to_path_buf)
            .collect();
        parents.reverse();
        for parent in parents {
            if is_ignored(&root, &parent, &self.read_options)? {
                let directory =
                    nearest_ignore_directory(&root, parent.parent().unwrap_or(Path::new("")))?;
                let local = root
                    .join(&parent)
                    .strip_prefix(&directory)
                    .map_err(|_| stale())?
                    .to_path_buf();
                let mut exception = vec![b'!'];
                exception.extend(exact_pattern(&NativePath::from_path(&local))?);
                exception.extend_from_slice(b"/\n");
                exception.extend(exact_pattern(&NativePath::from_path(&local))?);
                exception.extend_from_slice(b"/*");
                append_pattern(&directory, &exception, || {
                    self.check_ignore_edit(workspace, worktree)
                })?;
            }
        }
        if is_ignored(&root, &relative, &self.read_options)? {
            let directory =
                nearest_ignore_directory(&root, relative.parent().unwrap_or(Path::new("")))?;
            let local = root
                .join(&relative)
                .strip_prefix(&directory)
                .map_err(|_| stale())?
                .to_path_buf();
            let mut exception = vec![b'!'];
            exception.extend(exact_pattern(&NativePath::from_path(&local))?);
            append_pattern(&directory, &exception, || {
                self.check_ignore_edit(workspace, worktree)
            })?;
        }
        if is_ignored(&root, &relative, &self.read_options)? {
            return Err(invalid("Ignore rules were updated, but this file remains ignored. Inspect the repository's ignore rules before retrying."));
        }
        self.writes.workspace.refresh_with_options(
            &self.active(workspace)?,
            &WorktreeId(worktree.into()),
            &self.read_options,
        )
    }
}
