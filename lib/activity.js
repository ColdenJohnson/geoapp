// lib/activity.js
// Client for GET /activity, GET /activity/unread_count and POST /activity/seen, plus the throttled unread
// check that drives the Profile tab dot (lib/tabBadges.js).
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { usePathname } from 'expo-router';

import { apiGet, apiPost } from '@/lib/apiClient';
import { setProfileUnread } from '@/lib/tabBadges';

export const UNREAD_THROTTLE_MS = 30000;

// GET /activity -> { items, nextCursor }. The cursor is opaque. Throws on network errors.
export async function fetchActivity({ cursor } = {}) {
  const path = cursor ? `/activity?cursor=${encodeURIComponent(cursor)}` : '/activity';
  const response = await apiGet(path);
  const data = response?.data || {};
  return {
    items: Array.isArray(data.items) ? data.items : [],
    nextCursor: data.next_cursor || null,
  };
}

let lastCheckedAt = 0;
let pendingRequests = 0;

// Dot = anything new since the last visit, or friend requests still waiting for an answer.
// Throttled to one request per 30s unless `force`. Never throws (the dot is decoration).
export async function refreshActivityUnread({ force = false } = {}) {
  const now = Date.now();
  if (!force && now - lastCheckedAt < UNREAD_THROTTLE_MS) return;
  lastCheckedAt = now;
  try {
    const response = await apiGet('/activity/unread_count');
    const count = Number(response?.data?.count) || 0;
    pendingRequests = Number(response?.data?.pending_friend_requests) || 0;
    setProfileUnread(count > 0 || pendingRequests > 0);
  } catch (error) {
    console.warn('Failed to check unread activity', error);
  }
}

// Opening the activity screen: stamp "seen" and clear the dot (unanswered friend requests keep it lit).
export async function markActivitySeen() {
  setProfileUnread(pendingRequests > 0);
  try {
    await apiPost('/activity/seen', {});
  } catch (error) {
    console.warn('Failed to mark activity seen', error);
  }
}

// The activity screen knows how many requests are still unanswered; everything else on it is seen.
export function setPendingFriendRequests(count) {
  pendingRequests = Math.max(0, count);
  setProfileUnread(pendingRequests > 0);
}

// Mount once in the always-mounted tab shell: checks on start, on app foreground, and on tab changes.
export function useActivityUnreadSync() {
  const pathname = usePathname();
  useEffect(() => {
    refreshActivityUnread();
  }, [pathname]);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshActivityUnread();
    });
    return () => subscription.remove();
  }, []);
}

// Test helper.
export function __resetActivityForTests() {
  lastCheckedAt = 0;
  pendingRequests = 0;
}
