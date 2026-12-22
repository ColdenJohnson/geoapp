// A toast that outlives the screen that raised it (e.g. "Reported" after the photo viewer pops).
// The root layout mounts one <Toast> and subscribes here.
let listener = null;

export function showGlobalToast(message, duration) {
  listener?.(message, duration);
}

export function setGlobalToastListener(next) {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}
