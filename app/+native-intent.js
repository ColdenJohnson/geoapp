// sidequest://dev/onboarding?... is an instruction for the dev panel, not a screen (components/onboarding/DevPanel.jsx).
export function redirectSystemPath({ path, initial }) {
  if (path?.includes('dev/onboarding')) return initial ? '/' : null;
  return path;
}
