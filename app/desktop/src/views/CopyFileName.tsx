import { useState } from "react";

export function CopyFileName({ name }: { name: string }) {
  const [status, setStatus] = useState("");
  return (
    <>
      <button
        type="button"
        className="copy-file-name"
        aria-label={`Copy filename ${name}`}
        title="Copy filename"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(name);
            setStatus("Filename copied");
          } catch {
            setStatus(
              "Could not copy filename. Select the name to copy it manually.",
            );
          }
        }}
      >
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          aria-hidden="true"
        >
          <rect x="5" y="5" width="9" height="9" rx="1" />
          <path d="M10 5V2H2v8h3" />
        </svg>
      </button>
      <span className="file-copy-status" role="status">
        {status}
      </span>
    </>
  );
}
