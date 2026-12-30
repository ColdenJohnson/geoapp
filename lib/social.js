// lib/social.js
// Shared reaction/comment helpers used by the feed cards and (later) the photo viewer.
//
// Data shapes (same as the /feed payload):
//   reactions:    [{ emoji, count }]            count desc, [] when none
//   my_reaction:  emoji | null                  one reaction per user per photo
//   top_comments: [{ id, uid, handle, display_name, text, created_at }]
//
// Backend semantics (POST /photos/:id/reactions): setting REPLACES your previous reaction (upsert);
// DELETE removes it. There is no server-side toggle, so "tap your own emoji again to remove it" is
// decided by the caller (ReactionPicker does this: it reports `null` when you re-pick your emoji).
import { showActionSheet } from '@/lib/actionSheet';
import { addPhotoReaction, createPhotoComment, deletePhotoReaction, reportContent } from '@/lib/api';
import { showGlobalToast } from '@/lib/globalToast';
import { refreshReactionUnlocks } from '@/lib/reactionUnlocks';

// Free for everyone. The rest has to be unlocked (lib/reactionUnlocks.js).
export const REACTION_EMOJIS = ['🔥', '❤️', '😂', '😮', '😋', '🦆', '🫠', '💀', '🏆'];
export const DUCK = '🦆';
export const MAX_COMMENT_LENGTH = 200; // server limit

// Pure: the reactions/my_reaction after you switch to `nextEmoji` (null removes your reaction).
export function applyReactionChange(reactions, myReaction, nextEmoji) {
  const next = new Map();
  for (const { emoji, count } of reactions || []) next.set(emoji, count);
  if (myReaction) {
    const left = (next.get(myReaction) || 0) - 1;
    if (left > 0) next.set(myReaction, left);
    else next.delete(myReaction);
  }
  if (nextEmoji) next.set(nextEmoji, (next.get(nextEmoji) || 0) + 1);
  const list = [...next].map(([emoji, count]) => ({ emoji, count }));
  // Stable count-desc sort so the pills don't jump around when counts tie.
  list.sort((a, b) => b.count - a.count);
  return { reactions: list, my_reaction: nextEmoji || null };
}

// Requests for one photo run one at a time, so rapid taps can't reach the server out of order.
const queues = new Map();
function enqueue(key, task) {
  const run = (queues.get(key) || Promise.resolve()).then(task, task);
  const tail = run.catch(() => {});
  queues.set(key, tail);
  tail.then(() => { if (queues.get(key) === tail) queues.delete(key); });
  return run;
}

// Sends the reaction (or removal for null). Resolves true on success; callers roll back on false, and on null: the
// emoji turned out to be locked, and the user has been told.
export async function sendReaction(photoId, emoji) {
  const ok = await enqueue(`r:${photoId}`, () => (emoji ? addPhotoReaction(photoId, emoji) : deletePhotoReaction(photoId)));
  if (ok === null) {
    showGlobalToast(`${emoji} isn’t unlocked yet`, 2500);
    refreshReactionUnlocks({ force: true });
  }
  return ok;
}

// Posts a comment. Resolves { comment, stats, newly_earned_achievements }; `comment` is null on failure
// (callers roll back). The rest is what AuthContext.applyUploadResult wants.
export function sendComment(photoId, text) {
  return createPhotoComment(photoId, text);
}

// A comment shaped like the feed's top_comments entries, for optimistic display.
export function makeLocalComment(me, text) {
  return {
    id: `local-${Date.now()}`,
    uid: me?.uid || null,
    handle: me?.handle || null,
    display_name: me?.display_name || null,
    text,
    created_at: new Date().toISOString(),
    pending: true,
  };
}

// Pure: top_comments after you add one. Keeps two lines, with yours last so it is visible.
export function applyCommentAdded(topComments, comment, limit = 2) {
  return [...(topComments || []), comment].slice(-limit);
}

const REPORT_REASONS = ['Spam', 'Inappropriate', 'Harassment', 'Other'];

// A small sheet of reasons, then POST /reports. `onDone(ok)` lets the caller toast "Reported" / a failure.
export function reportWithReason(targetType, targetId, onDone) {
  if (!targetId) return;
  showActionSheet(
    REPORT_REASONS.map((reason) => ({
      label: reason,
      onPress: () => { reportContent(targetType, String(targetId), reason).then((ok) => onDone?.(ok)); },
    })),
    'Report'
  );
}

// Pure: top_comments after an edit / delete of comment `commentId`.
export function applyCommentEdited(topComments, commentId, text, editedAt = new Date().toISOString()) {
  return (topComments || []).map((c) => (String(c.id) === String(commentId) ? { ...c, text, edited_at: editedAt } : c));
}
export function applyCommentRemoved(topComments, commentId) {
  return (topComments || []).filter((c) => String(c.id) !== String(commentId));
}
