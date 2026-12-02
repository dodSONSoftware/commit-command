export function RepositoryPaneDivider({
  label,
  value,
  fromRight = false,
  maximum = 40,
  onChange,
}: {
  label: string;
  value: number;
  fromRight?: boolean;
  maximum?: number;
  onChange: (value: number) => void;
}) {
  const resize = (next: number) =>
    onChange(Math.max(20, Math.min(maximum, Math.round(next))));
  return (
    <div
      className={`repository-pane-divider${fromRight ? " composer-divider" : ""}`}
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={20}
      aria-valuemax={maximum}
      aria-valuenow={value}
      aria-valuetext={`${value} percent`}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const area = event.currentTarget.parentElement?.getBoundingClientRect();
        if (area?.width)
          resize(
            ((fromRight
              ? area.right - event.clientX
              : event.clientX - area.left) /
              area.width) *
              100,
          );
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          event.currentTarget.releasePointerCapture(event.pointerId);
      }}
      onKeyDown={(event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key))
          return;
        event.preventDefault();
        resize(
          event.key === "Home"
            ? 20
            : event.key === "End"
              ? maximum
              : value +
                (event.key === "ArrowRight" ? 2 : -2) * (fromRight ? -1 : 1),
        );
      }}
    />
  );
}
