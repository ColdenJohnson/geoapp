// lib/tabBadges.js
// Tiny store for unread dots on the floating tab bar. Default: none. The activity work feeds it:
//   setProfileUnread(true)   // new friend request / reaction / comment / challenge
// and the tab bar reads it with useProfileUnread(). (The Friends tab dot still comes from AuthContext.)
import { useSyncExternalStore } from 'react';

let profileUnread = false;
const listeners = new Set();

export function setProfileUnread(value) {
  const next = Boolean(value);
  if (next === profileUnread) return;
  profileUnread = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useProfileUnread() {
  return useSyncExternalStore(subscribe, () => profileUnread, () => false);
}
