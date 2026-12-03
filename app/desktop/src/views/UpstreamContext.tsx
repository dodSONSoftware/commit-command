import { useEffect, useState } from "react";
import { value, type Bridge } from "../services/bridge";
import type { Inspection, Snapshot } from "../services/response.generated";

export function UpstreamContext({
  bridge,
  workspace,
  worktree,
  snapshot,
}: {
  bridge: Bridge;
  workspace: string;
  worktree: string;
  snapshot: Snapshot;
}) {
  const [report, setReport] = useState<Inspection | null | undefined>(
    undefined,
  );
  useEffect(() => {
    let live = true;
    setReport(undefined);
    void bridge
      .request({ kind: "remotes", workspace, worktree })
      .then((response) => {
        const inspection = value(response, "remotes");
        if (live) setReport(inspection);
      })
      .catch(() => {
        if (live) setReport(null);
      });
    return () => {
      live = false;
    };
  }, [bridge, workspace, worktree, snapshot.observed_at_ms]);

  const remote = report?.remotes.find(
    (item) => item.name === report.upstream_remote,
  );
  const fetch = remote?.fetch.map((item) => item.display) ?? [];
  const push = remote?.push.map((item) => item.display) ?? [];
  const distinctPush =
    push.length > 0 && JSON.stringify(push) !== JSON.stringify(fetch);
  return (
    <span className="upstream-context">
      <span>
        Branch{" "}
        <code>
          {snapshot.branch?.replace(/^refs\/heads\//, "") ?? "unknown"}
        </code>
      </span>
      {snapshot.tracking && (
        <span>
          Upstream{" "}
          <code>
            {snapshot.tracking.reference.replace(/^refs\/remotes\//, "")}
          </code>
        </span>
      )}
      {report?.upstream_remote && (
        <span>
          Remote <code>{report.upstream_remote}</code>
        </span>
      )}
      {fetch.map((address, index) => (
        <span key={index}>
          {distinctPush ? "Fetch" : "Address"} <code>{address}</code>
        </span>
      ))}
      {distinctPush &&
        push.map((address, index) => (
          <span key={index}>
            Push <code>{address}</code>
          </span>
        ))}
      {!fetch.length && !push.length && (
        <span>
          {report === undefined
            ? "Loading remote address…"
            : "Remote address unavailable"}
        </span>
      )}
    </span>
  );
}
