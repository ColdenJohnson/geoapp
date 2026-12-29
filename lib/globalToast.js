// A toast that outlives the screen that raised it (e.g. "Reported" after the photo viewer pops).
// The root layout mounts one <Toast> and subscribes here.
let listener = null;

// `onPress` makes the toast tappable, e.g. to retry.
export function showGlobalToast(message, duration, onPress) {
  listener?.(message, duration, onPress);
}

export function setGlobalToastListener(next) {
  listener = next;
  return () => {
    if (listener === next) listener = null;
  };
}
