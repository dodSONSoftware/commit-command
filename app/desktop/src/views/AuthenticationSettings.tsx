import { useEffect, useRef, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { Change, ProfilePolicy } from "../services/request.generated";
import type {
  Choices,
  Profile,
  Settings,
  Transport,
} from "../services/response.generated";
import { bytes } from "../stores/model";
const text = (s: string) => bytes(Array.from(new TextEncoder().encode(s)));
// Profile files contain configuration references only. Local tool bindings are
// validated again by Core when the user reviews and saves the imported draft.
function parseProfile(source: string): Pick<Profile, "name" | "policy"> {
  const data = JSON.parse(source);
  const policy = data?.policy;
  const fields =
    policy?.kind === "ssh"
      ? ["known_hosts", "public_identity", "agent_socket"]
      : policy?.kind === "https"
        ? ["helper", "account"]
        : [];
  if (
    typeof data?.name !== "string" ||
    !data.name.trim() ||
    !fields.length ||
    fields.some((field) => typeof policy[field] !== "string") ||
    Object.keys(policy).some(
      (field) =>
        ![
          "kind",
          ...fields,
          ...(policy.kind === "https" ? ["ca_file"] : []),
        ].includes(field),
    ) ||
    (policy.kind === "https" &&
      policy.ca_file != null &&
      typeof policy.ca_file !== "string")
  ) {
    throw new Error(
      "Choose an SSH or HTTPS profile JSON file containing a name and policy.",
    );
  }
  return { name: data.name, policy };
}

export function AuthenticationSettings({
  bridge,
  workspace,
  worktree,
  remotes,
  busy,
  enabled,
  revision,
  act,
  manager = false,
  initialRemote = "",
  transport,
  onCheckUpstream,
}: {
  manager?: boolean;
  initialRemote?: string;
  transport?: Transport;
  onCheckUpstream?: () => void;
  bridge: Bridge;
  workspace: string;
  worktree: string;
  remotes: string[];
  busy: boolean;
  enabled: boolean;
  revision?: number;
  act: (action: () => Promise<void>) => Promise<void>;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [retry, setRetry] = useState(0);
  const importInput = useRef<HTMLInputElement>(null);
  const initialized = useRef(false);
  const [choices, setChoices] = useState<Choices | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [choosingProfile, setChoosingProfile] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<"https" | "ssh">(
    transport === "ssh" ? "ssh" : "https",
  );
  const [helper, setHelper] = useState("");
  const [account, setAccount] = useState("");
  const [ca, setCa] = useState("");
  const [known, setKnown] = useState("");
  const [identity, setIdentity] = useState("");
  const [agent, setAgent] = useState("");
  const [remote, setRemote] = useState(initialRemote);
  const [profile, setProfile] = useState("");
  useEffect(() => {
    let live = true;
    void act(async () => {
      try {
        const s = value(
          await bridge.request({ kind: "authentication_settings" }),
          "authentication_settings",
        );
        if (live) {
          setSettings(s);
          setError("");
          if (!initialized.current) {
            const compatible = s.profiles.filter(
              (p) => p.policy.kind === transport,
            );
            setProfile(
              s.assignments.find(
                (a) =>
                  a.workspace === workspace &&
                  a.worktree === worktree &&
                  a.remote === initialRemote,
              )?.profile ?? (compatible.length === 1 ? compatible[0].id : ""),
            );
            initialized.current = true;
          }
        }
      } catch (failure) {
        if (live)
          setError(
            `Could not load authentication settings: ${String(failure)}`,
          );
      }
    });
    return () => {
      live = false;
    };
  }, [
    bridge,
    workspace,
    worktree,
    revision,
    act,
    initialRemote,
    retry,
    transport,
  ]);
  const review = (change: Change) =>
    void act(async () => {
      try {
        setNotice("");
        await bridge.request({ kind: "review_authentication", change });
        const updated = value(
          await bridge.request({ kind: "authentication_settings" }),
          "authentication_settings",
        );
        setSettings(updated);
        if (change.kind === "save") {
          const saved = updated.profiles.find((p) => p.name === change.name);
          if (saved) {
            setProfile(saved.id);
            setChoosingProfile(true);
            setShowEditor(false);
            setEditing(null);
            setNotice(
              manager
                ? "Profile saved."
                : "Profile saved. Review its assignment to this remote.",
            );
          }
        }
        if (
          change.kind === "delete" &&
          !updated.profiles.some((p) => p.id === change.id)
        ) {
          setShowEditor(false);
          setEditing(null);
          setProfile("");
          setNotice("Profile deleted.");
        }
        setError("");
      } catch (failure) {
        setError(`Authentication review could not finish: ${String(failure)}`);
      }
    });
  const browse = (
    kind: "helper" | "known_hosts" | "public_identity" | "ca_file",
    set: (path: string) => void,
  ) =>
    void act(async () => {
      const path = await bridge.pickAuthenticationFile?.(kind);
      if (path) set(path);
    });
  function edit(p: Pick<Profile, "name" | "policy">, id: string | null) {
    setShowEditor(true);
    setNotice("");
    setError("");
    setEditing(id);
    setName(p.name);
    setKind(p.policy.kind);
    if (p.policy.kind === "https") {
      setHelper(p.policy.helper);
      setAccount(p.policy.account);
      setCa(p.policy.ca_file ?? "");
    } else {
      setKnown(p.policy.known_hosts);
      setIdentity(p.policy.public_identity);
      setAgent(p.policy.agent_socket);
    }
  }
  const policy: ProfilePolicy =
    kind === "https"
      ? { kind, helper, account, ca_file: ca || null }
      : {
          kind,
          known_hosts: known,
          public_identity: identity,
          agent_socket: agent,
        };
  const valid = Boolean(
    name.trim() &&
    (kind === "https" ? helper && account : known && identity && agent),
  );
  const assigned = settings?.assignments.find(
    (a) =>
      a.workspace === workspace &&
      a.worktree === worktree &&
      a.remote === remote,
  );
  const compatibleProfiles = (settings?.profiles ?? []).filter(
    (p) =>
      !transport || p.policy.kind === transport || p.id === assigned?.profile,
  );
  const selectedProfile = compatibleProfiles.find((p) => p.id === profile);
  return (
    <section aria-label="Authentication profiles and assignments">
      {notice && (
        <p className="auth-notice" role="status">
          {notice}
        </p>
      )}
      {error && (
        <div className="auth-error" role="alert">
          <strong>
            {settings
              ? "Authentication setup needs attention"
              : "Could not load profiles"}
          </strong>
          <p>
            {error.replace(
              /^Authentication review could not finish: (?:Error: )?(?:[a-z_]+: )?/,
              "",
            )}
          </p>
          {error.includes("SSH agent socket is missing") &&
            selectedProfile?.policy.kind === "ssh" && (
              <code className="auth-destination">
                {text(selectedProfile.policy.agent_socket)}
              </code>
            )}
          {!settings && (
            <button disabled={busy} onClick={() => setRetry((v) => v + 1)}>
              Retry authentication settings
            </button>
          )}
        </div>
      )}
      {!settings && !error && (
        <p role="status">Loading authentication settings…</p>
      )}
      {!enabled && (
        <p>Settings changes are disabled in this read-only build.</p>
      )}
      {manager && (
        <div className="auth-actions">
          <input
            hidden
            type="file"
            accept=".json,application/json"
            ref={importInput}
            onChange={async (event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (!file) return;
              try {
                if (file.size > 65536)
                  throw new Error(
                    "Choose a profile file of 64 KiB or smaller.",
                  );
                const imported = parseProfile(await file.text());
                edit(imported, null);
                setNotice("Profile loaded. Review its settings before saving.");
              } catch (failure) {
                setError(`Could not load profile: ${String(failure)}`);
              }
            }}
          />
          <button
            disabled={busy || !enabled || !settings}
            onClick={() => importInput.current?.click()}
          >
            Import profile JSON…
          </button>
        </div>
      )}
      {initialRemote && transport && !["ssh", "https"].includes(transport) && (
        <p>
          To assign an authentication profile, configure this remote with its
          HTTPS or SSH clone URL.
        </p>
      )}
      {!manager && (!showEditor || !initialRemote) && (
        <div className="auth-task">
          <h4>
            {assigned ? "Assigned profile" : "Choose a connection profile"}
          </h4>
          {assigned && (
            <p role="status">
              <strong>
                {text(
                  settings?.profiles.find((p) => p.id === assigned.profile)
                    ?.name ?? "Saved profile",
                )}
              </strong>{" "}
              is assigned to {text(remote)}.
            </p>
          )}
          {!initialRemote && (
            <>
              <label>
                Remote for authentication
                <select
                  value={remote}
                  onChange={(e) => {
                    setRemote(e.target.value);
                    setProfile(
                      settings?.assignments.find(
                        (a) =>
                          a.workspace === workspace &&
                          a.worktree === worktree &&
                          a.remote === e.target.value,
                      )?.profile ?? "",
                    );
                  }}
                >
                  <option value="">Choose an inspected remote</option>
                  {remotes.map((r) => (
                    <option key={r} value={r}>
                      {text(r)}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}
          {initialRemote && settings && (
            <button
              type="button"
              disabled={busy}
              aria-expanded={choosingProfile}
              onClick={() => setChoosingProfile((v) => !v)}
            >
              Load profile…
            </button>
          )}
          {(!initialRemote || choosingProfile) && (
            <>
              <label>
                Authentication profile
                <select
                  value={profile}
                  onChange={(e) => setProfile(e.target.value)}
                >
                  <option value="">
                    {assigned
                      ? "Remove profile assignment"
                      : "Choose a saved profile"}
                  </option>
                  {settings?.profiles.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={!!transport && transport !== p.policy.kind}
                    >
                      {text(p.name)} · {p.policy.kind.toUpperCase()}
                    </option>
                  ))}
                </select>
              </label>
              <button
                className={assigned ? "" : "primary"}
                disabled={
                  busy ||
                  !enabled ||
                  !remote ||
                  !settings ||
                  (!!profile &&
                    !!transport &&
                    selectedProfile?.policy.kind !== transport) ||
                  (!profile && !assigned)
                }
                onClick={() =>
                  review({
                    kind: "assign",
                    workspace,
                    worktree,
                    remote,
                    profile: profile || null,
                  })
                }
              >
                {initialRemote
                  ? profile
                    ? "Review and assign profile"
                    : "Review removal"
                  : "Review remote assignment"}
              </button>
            </>
          )}
          {settings && !compatibleProfiles.length && (
            <p>
              No saved {transport === "ssh" ? "SSH " : ""}profile is available
              for this remote.
            </p>
          )}
          {initialRemote && settings && (
            <div className="auth-actions">
              {assigned && profile === assigned.profile && onCheckUpstream && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={onCheckUpstream}
                >
                  Check upstream now
                </button>
              )}
              {selectedProfile && (
                <button
                  disabled={busy || !enabled}
                  onClick={() => edit(selectedProfile, selectedProfile.id)}
                >
                  Edit {text(selectedProfile.name)}
                </button>
              )}
              <button
                disabled={busy || !enabled}
                onClick={() => {
                  setEditing(null);
                  setNotice("");
                  setName("");
                  setKnown("");
                  setIdentity("");
                  setAgent("");
                  setAccount("");
                  setHelper("");
                  setCa("");
                  setKind(transport === "ssh" ? "ssh" : "https");
                  setError("");
                  setShowEditor(true);
                }}
              >
                Create {transport === "ssh" ? "SSH " : ""}profile
              </button>
            </div>
          )}
          {!initialRemote &&
            settings?.assignments
              .filter(
                (a) => a.workspace === workspace && a.worktree === worktree,
              )
              .map((a) => (
                <p key={a.remote}>
                  Assigned {text(a.remote)} →{" "}
                  {text(
                    settings.profiles.find((p) => p.id === a.profile)?.name ??
                      "Missing profile",
                  )}
                </p>
              ))}
        </div>
      )}
      {(showEditor || !initialRemote) && (
        <div className="auth-editor">
          {initialRemote && (
            <button
              className="auth-back"
              disabled={busy}
              onClick={() => {
                setShowEditor(false);
                setError("");
              }}
            >
              Back to profiles
            </button>
          )}
          <button
            disabled={busy}
            onClick={() =>
              void act(async () => {
                try {
                  setChoices(
                    value(
                      await bridge.request({ kind: "authentication_choices" }),
                      "authentication_choices",
                    ),
                  );
                } catch (failure) {
                  setError(`Tool discovery failed: ${String(failure)}`);
                }
              })
            }
          >
            Find local authentication tools
          </button>
          {choices && (
            <div aria-label="Local authentication suggestions">
              {choices.notes.map((note, i) => (
                <p key={i}>{text(note)}</p>
              ))}
              {kind === "https" && choices.helpers.length === 0 && (
                <p>
                  No supported macOS Keychain helper found in the selected Git
                  installation. Browse to an approved get-only helper
                  explicitly.
                </p>
              )}
              {kind === "https" && choices.helpers.length > 0 && (
                <label>
                  Discovered credential helper
                  <select
                    value=""
                    disabled={busy || !enabled}
                    onChange={(e) => {
                      if (e.target.value) setHelper(e.target.value);
                    }}
                  >
                    <option value="">Choose a helper explicitly</option>
                    {choices.helpers.map((c) => (
                      <option key={c.path} value={c.path}>
                        {text(c.label)} · {text(c.path)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "ssh" && choices.known_hosts && (
                <button
                  disabled={busy || !enabled}
                  onClick={() => setKnown(choices.known_hosts ?? "")}
                >
                  Use detected known-hosts file
                </button>
              )}
              {kind === "ssh" && choices.public_identities.length > 0 && (
                <label>
                  Discovered public identity
                  <select
                    value=""
                    disabled={busy || !enabled}
                    onChange={(e) => {
                      if (e.target.value) setIdentity(e.target.value);
                    }}
                  >
                    <option value="">
                      Choose a public identity explicitly
                    </option>
                    {choices.public_identities.map((path) => (
                      <option key={path} value={path}>
                        {text(path)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {kind === "ssh" &&
                (choices.agent_socket ? (
                  <button
                    disabled={busy || !enabled}
                    onClick={() => setAgent(choices.agent_socket ?? "")}
                  >
                    Use advertised agent socket
                  </button>
                ) : (
                  <p>
                    No usable agent socket is advertised to this app.
                    Start/unlock your external agent and enter its socket path
                    explicitly.
                  </p>
                ))}
            </div>
          )}

          {settings?.profiles.length === 0 && (
            <p>No saved authentication profiles.</p>
          )}
          {!initialRemote &&
            settings?.profiles.map((p) => (
              <article key={p.id}>
                <h4>{text(p.name)}</h4>
                {manager && (
                  <details>
                    <summary>Profile JSON</summary>
                    <p>
                      Save this configuration as a .json file to import it in
                      Settings.
                    </p>
                    <pre>
                      {JSON.stringify(
                        { name: p.name, policy: p.policy },
                        null,
                        2,
                      )}
                    </pre>
                  </details>
                )}

                <p>
                  {p.policy.kind.toUpperCase()} ·{" "}
                  {p.policy.kind === "https"
                    ? text(p.policy.account)
                    : "Selected public identity and agent"}
                </p>
                <button
                  disabled={busy || !enabled}
                  onClick={() => edit(p, p.id)}
                >
                  Edit {text(p.name)}
                </button>
                <button
                  disabled={
                    busy ||
                    !enabled ||
                    settings.assignments.some((a) => a.profile === p.id)
                  }
                  onClick={() => review({ kind: "delete", id: p.id })}
                >
                  Review delete {text(p.name)}
                </button>
              </article>
            ))}
          <form
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) review({ kind: "save", id: editing, name, policy });
            }}
          >
            <h4>{editing ? "Edit profile" : "New profile"}</h4>
            <label>
              Profile name
              <input
                autoFocus={!!initialRemote}
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <label>
              Authentication method
              <select
                disabled={
                  !!initialRemote &&
                  (transport === "ssh" || transport === "https")
                }
                value={kind}
                onChange={(e) => setKind(e.target.value as "https" | "ssh")}
              >
                <option value="https">HTTPS credential helper</option>
                <option value="ssh">SSH agent</option>
              </select>
            </label>
            {kind === "https" ? (
              <>
                <label>
                  Credential helper executable
                  <input
                    value={helper}
                    placeholder="/absolute/path/to/git-credential-osxkeychain"
                    onChange={(e) => setHelper(e.target.value)}
                  />
                </label>
                {bridge.pickAuthenticationFile && (
                  <button
                    type="button"
                    disabled={busy || !enabled}
                    onClick={() => browse("helper", setHelper)}
                  >
                    Browse credential helper executable…
                  </button>
                )}
                <label>
                  Nonsecret account
                  <input
                    value={account}
                    autoComplete="off"
                    onChange={(e) => setAccount(e.target.value)}
                  />
                </label>
                <label>
                  CA file (optional)
                  <input
                    value={ca}
                    placeholder="System certificate trust when empty"
                    onChange={(e) => setCa(e.target.value)}
                  />
                </label>
                {bridge.pickAuthenticationFile && (
                  <button
                    type="button"
                    disabled={busy || !enabled}
                    onClick={() => browse("ca_file", setCa)}
                  >
                    Browse ca file (optional)…
                  </button>
                )}
              </>
            ) : (
              <>
                <label>
                  Known-hosts file
                  <small>
                    Contains the verified SSH host key for this server.
                  </small>
                  <input
                    value={known}
                    onChange={(e) => setKnown(e.target.value)}
                  />
                </label>
                {bridge.pickAuthenticationFile && (
                  <button
                    type="button"
                    disabled={busy || !enabled}
                    onClick={() => browse("known_hosts", setKnown)}
                  >
                    Browse known-hosts file…
                  </button>
                )}
                <label>
                  Ed25519 public identity file
                  <small>
                    Choose the .pub key registered with your Git account.
                  </small>
                  <input
                    value={identity}
                    onChange={(e) => setIdentity(e.target.value)}
                  />
                </label>
                {bridge.pickAuthenticationFile && (
                  <button
                    type="button"
                    disabled={busy || !enabled}
                    onClick={() => browse("public_identity", setIdentity)}
                  >
                    Browse ed25519 public identity file…
                  </button>
                )}
                <label>
                  SSH agent socket
                  <small>
                    Start the agent holding your SSH key, then choose its
                    current socket path.
                  </small>
                  <input
                    value={agent}
                    onChange={(e) => setAgent(e.target.value)}
                  />
                </label>
              </>
            )}
            <button disabled={busy || !enabled || !valid} type="submit">
              Review profile settings
            </button>
            {!initialRemote && editing && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setEditing(null);
                  setNotice("");
                  setName("");
                }}
              >
                Start a new profile
              </button>
            )}
          </form>
          {initialRemote && editing && (
            <details>
              <summary>Manage saved profile</summary>
              <button
                disabled={
                  busy ||
                  !enabled ||
                  settings?.assignments.some((a) => a.profile === editing)
                }
                onClick={() => review({ kind: "delete", id: editing })}
              >
                Review delete profile
              </button>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
