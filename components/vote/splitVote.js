// Pure gesture math for the Split Reveal vote. Everything is a worklet so the pan runs on the UI thread.
// Side 0 = left photo (A), side 1 = right photo (B). `offset` is how far the divider has moved from center:
// positive = divider pushed right = the LEFT photo grows.

export const DRAG_GAIN = 1.5; // divider travels further than the finger, so a short swipe is enough
export const COMMIT_FRACTION = 0.4; // commit by distance once the divider passed 40% of the way to an edge
export const MIN_COMMIT_PX = 40;
export const FLICK_VELOCITY = 450; // px/s: a quick flick commits even if short
export const FLICK_MIN_PX = 24; // divider travel (finger travel is a third less, see DRAG_GAIN)

export function clampOffset(translationX, half) {
  'worklet';
  return Math.max(-half, Math.min(half, translationX * DRAG_GAIN));
}

export function commitDistance(half) {
  'worklet';
  return Math.max(MIN_COMMIT_PX, half * COMMIT_FRACTION);
}

// Which photo wins when the finger lifts: 0, 1, or null (spring back).
export function resolveSplitVote(offset, velocityX, half) {
  'worklet';
  const side = offset > 0 ? 0 : 1;
  const distance = Math.abs(offset);
  if (distance >= commitDistance(half)) return side;
  const sameDirection = offset > 0 ? velocityX > 0 : velocityX < 0;
  if (distance >= FLICK_MIN_PX && sameDirection && Math.abs(velocityX) >= FLICK_VELOCITY) return side;
  return null;
}

// Hold-then-swipe: while a thumb is held (split fully on that photo) the SAME finger slides toward the other side.
// Needs clear, mostly horizontal travel (a long pull, or a shorter fast flick); sloppy wobble never votes.
export const HOLD_SWIPE_PX = 80; // about the distance from one thumb to the other
export const HOLD_FLICK_PX = 48;
export const HOLD_FLICK_VELOCITY = 700; // px/s toward the other side
export const HOLD_HORIZONTAL_RATIO = 1.5; // |dx| must beat |dy| by this much

// True once the finger has clearly travelled toward the side opposite the held photo (0 = left thumb held).
export function isHoldSwipe(heldIndex, translationX, translationY, velocityX) {
  'worklet';
  const toward = heldIndex === 0 ? translationX : -translationX; // positive = toward the other side
  if (toward <= 0 || toward < Math.abs(translationY) * HOLD_HORIZONTAL_RATIO) return false;
  if (toward >= HOLD_SWIPE_PX) return true;
  const towardVelocity = heldIndex === 0 ? velocityX : -velocityX;
  return toward >= HOLD_FLICK_PX && towardVelocity >= HOLD_FLICK_VELOCITY;
}

// 0..1 drag progress toward committing, for the growing side's emphasis.
export function commitProgress(offset, half) {
  'worklet';
  return Math.min(1, Math.abs(offset) / commitDistance(half));
}

export function photoPrompt(photo) {
  for (const value of [photo?.message, photo?.challenge_prompt, photo?.prompt]) {
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
}

// One shared prompt chip when both photos answer the same quest, else per-half prompts.
export function pairPrompts(photos) {
  const left = photoPrompt(photos?.[0]);
  const right = photoPrompt(photos?.[1]);
  const shared = left && left.toLowerCase() === right.toLowerCase() ? left : '';
  return { left, right, shared };
}
