// Pure helpers for the photo viewer (app/view_photo.jsx and components/photo/*).
import { Image } from 'expo-image';

import { space } from '@/theme/tokens';

export const COMMENT_MAX_LENGTH = 200;
export const COMMENT_MAX_LINES = 5;
export const COMMENT_COLLAPSED_LINES = 2;
export const MENTION_PICKER_WIDTH = 248;
export const MENTION_PICKER_ROW_HEIGHT = 58;

const PREFETCH_PHOTO_LIMIT = 6;

export function firstParamValue(value) {
  if (Array.isArray(value)) {
    return value.length > 0 ? value[0] : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || null;
  }
  return null;
}

export function mergeServerPhotosWithPending(serverRows, localRows) {
  const normalizedServerRows = Array.isArray(serverRows) ? serverRows : [];
  const normalizedLocalRows = Array.isArray(localRows) ? localRows : [];
  const optimisticRows = normalizedLocalRows.filter((photo) => photo?.optimistic === true);

  if (optimisticRows.length === 0) {
    return normalizedServerRows;
  }

  const serverFileUrls = new Set(
    normalizedServerRows
      .map((photo) => (typeof photo?.file_url === 'string' ? photo.file_url : null))
      .filter(Boolean)
  );

  const pendingRows = optimisticRows.filter((photo) => {
    const remoteFileUrl = typeof photo?.remote_file_url === 'string' ? photo.remote_file_url : null;
    return !remoteFileUrl || !serverFileUrls.has(remoteFileUrl);
  });

  return [...pendingRows, ...normalizedServerRows];
}

export function prefetchPhotoUrls(rows) {
  if (!Array.isArray(rows)) return;
  for (const row of rows.slice(0, PREFETCH_PHOTO_LIMIT)) {
    const url = row?.file_url;
    // Optimistic local file:// URLs are already on disk; prefetching would copy full-size images into SDImageCache.
    if (typeof url !== 'string' || !url || url.startsWith('file:')) continue;
    Image.prefetch(url).catch((error) => {
      console.warn('Failed to prefetch pin photo', error);
    });
  }
}

// "now", "5m", "3h", "2d", then "Mar 4" (adds the year when it isn't this one).
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function formatTimeAgo(value, now = Date.now()) {
  const parsed = value ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return '';
  const seconds = Math.max(0, Math.floor((now - parsed.getTime()) / 1000));
  if (seconds < 60) return 'now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d`;
  const label = `${MONTH_LABELS[parsed.getMonth()]} ${parsed.getDate()}`;
  return parsed.getFullYear() === new Date(now).getFullYear() ? label : `${label}, ${parsed.getFullYear()}`;
}

export function getOptimisticUploadState(photo) {
  if (photo?.optimistic !== true) return null;
  const state = typeof photo?.upload_state === 'string' ? photo.upload_state.trim() : '';
  return state || 'pending';
}

export function formatOptimisticUploadStateLabel(state) {
  switch (state) {
    case 'uploading':
      return 'Uploading';
    case 'finalizing':
      return 'Finalizing';
    case 'failed':
      return 'Failed';
    case 'pending':
    default:
      return 'Pending';
  }
}

export function getOptimisticUploadStateMessage(photo) {
  const state = getOptimisticUploadState(photo);
  if (!state) {
    return 'Comments are available for uploaded photos.';
  }
  if (state === 'failed') {
    const errorText = typeof photo?.upload_error === 'string' ? photo.upload_error.trim() : '';
    return errorText || 'This upload failed before it reached the server.';
  }
  if (state === 'finalizing') {
    return 'The photo file reached storage and is being attached to the challenge.';
  }
  if (state === 'uploading') {
    return 'The photo file is still uploading.';
  }
  return 'Waiting for a usable network connection to resume uploading.';
}

export function normalizeHandle(value) {
  return typeof value === 'string' ? value.trim().replace(/^@+/, '') : '';
}

export function getFriendDisplayLabel(friend) {
  return friend?.mentionDisplayLabel || friend?.display_name || friend?.handle || 'Unnamed user';
}

export function getFriendHandleLabel(friend) {
  return friend?.mentionHandle ? `@${friend.mentionHandle}` : null;
}

export function estimateMentionAnchorOffset(text, mentionStart, inputWidth) {
  const safeWidth = Number.isFinite(inputWidth) ? inputWidth : 0;
  const innerWidth = Math.max(1, safeWidth - (space.s3 * 2));
  const estimatedCharWidth = 8.2;
  const charsPerLine = Math.max(1, Math.floor(innerWidth / estimatedCharWidth));
  const content = typeof text === 'string' ? text.slice(0, Math.max(0, mentionStart)) : '';

  let column = 0;
  for (const char of content) {
    if (char === '\n') {
      column = 0;
      continue;
    }
    column += 1;
    if (column >= charsPerLine) {
      column = 0;
    }
  }

  return space.s3 + Math.min(innerWidth, column * estimatedCharWidth);
}

// Groups from GET /photos/:id/reactions -> the [{emoji, count}] shape shared with the feed (count desc).
export function reactionsFromGroups(groups) {
  if (!Array.isArray(groups)) return [];
  return groups
    .map(({ emoji, count }) => ({ emoji, count }))
    .sort((a, b) => b.count - a.count);
}
