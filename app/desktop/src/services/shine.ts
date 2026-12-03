// One frame loop drives every shine in this document. New controls inherit its phase.
const duration = 4000;
const buttonSpeed = 2;
const root = document.documentElement;
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let frame: number | undefined;

function sweepProgress(timestamp: number) {
  const phase = (timestamp % duration) / duration;
  const sweep = Math.max(0, Math.min(1, (phase - 0.35) / 0.5));
  return sweep * sweep * (3 - 2 * sweep);
}

function update(timestamp: number) {
  const progress = sweepProgress(timestamp);
  const buttonProgress = sweepProgress(timestamp * buttonSpeed);
  root.style.setProperty("--button-shine-offset", `${buttonProgress * 200 - 100}%`);
  root.style.setProperty("--shine-offset", `${progress * 200 - 100}%`);
  root.style.setProperty("--shine-text-offset", `${(1 - progress) * 100}%`);
  frame = requestAnimationFrame(update);
}

function start() {
  if (frame !== undefined) cancelAnimationFrame(frame);
  frame = undefined;
  if (!reducedMotion.matches) update(performance.now());
}

reducedMotion.addEventListener("change", start);
start();

export {};
