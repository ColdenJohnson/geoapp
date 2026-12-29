export const HANDLE_REGEX = /^[a-zA-Z0-9_]{3,20}$/;
export const HANDLE_VALIDATION_MESSAGE = 'Handle must be 3-20 letters, numbers, or underscores.';
const HANDLE_MIN = 3;
const HANDLE_MAX = 20;

export function normalizeHandleInput(value) {
  if (typeof value !== 'string') {
    return '';
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return '';
  }

  return trimmed.replace(/^@/, '');
}

export function getHandleValidationMessage(value) {
  const normalized = normalizeHandleInput(value);
  if (!normalized) {
    return null;
  }

  return HANDLE_REGEX.test(normalized) ? null : HANDLE_VALIDATION_MESSAGE;
}

// Still too short, but fine so far: worth a hint, not an error.
export const isHandleUnfinished = (value) => {
  const handle = normalizeHandleInput(value);
  return handle.length < HANDLE_MIN && /^[a-zA-Z0-9_]*$/.test(handle);
};

// "Juno Vega" -> "junovega", for suggestions from a name. Accents are dropped, not the letters under them.
export const handleFromName = (name) => (
  String(name || '').normalize('NFD').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, HANDLE_MAX)
);

// Handles close to `base`, best first. Whether they are free is for the server to say.
export function suggestHandles(base, year = new Date().getFullYear()) {
  const stem = normalizeHandleInput(base).toLowerCase();
  if (!stem) return [];
  const yy = String(year).slice(-2);
  return [`${stem}_irl`, `${stem}outside`, `its${stem}`, `${stem}${yy}`, `the${stem}`, `${stem}_${yy}`]
    .filter((handle) => HANDLE_REGEX.test(handle));
}
