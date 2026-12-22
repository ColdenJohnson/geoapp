/* eslint-env jest */
import { clampOffset, commitDistance, commitProgress, isHoldSwipe, pairPrompts, resolveSplitVote } from '../splitVote';

const half = 170;

describe('resolveSplitVote', () => {
  it('springs back for small, slow drags', () => {
    expect(resolveSplitVote(20, 50, half)).toBeNull();
    expect(resolveSplitVote(-30, -100, half)).toBeNull();
    expect(resolveSplitVote(0, 0, half)).toBeNull();
  });

  it('commits by distance; pushing right grows (and votes) the left photo', () => {
    expect(resolveSplitVote(commitDistance(half), 0, half)).toBe(0);
    expect(resolveSplitVote(-commitDistance(half), 0, half)).toBe(1);
  });

  it('commits a short flick in the same direction', () => {
    expect(resolveSplitVote(28, 900, half)).toBe(0);
    expect(resolveSplitVote(-28, -900, half)).toBe(1);
  });

  it('ignores a fast flick against the drag direction or one that barely moved', () => {
    expect(resolveSplitVote(20, -900, half)).toBeNull();
    expect(resolveSplitVote(5, 900, half)).toBeNull();
    expect(resolveSplitVote(20, 900, half)).toBeNull();
  });
});

describe('helpers', () => {
  it('clamps the divider to the edges and amplifies finger travel', () => {
    expect(clampOffset(10, half)).toBe(15);
    expect(clampOffset(9999, half)).toBe(half);
    expect(clampOffset(-9999, half)).toBe(-half);
  });

  it('reports commit progress', () => {
    expect(commitProgress(0, half)).toBe(0);
    expect(commitProgress(commitDistance(half) * 3, half)).toBe(1);
  });

  it('detects a shared quest ignoring case and whitespace', () => {
    expect(pairPrompts([{ message: ' Coffee art ' }, { challenge_prompt: 'coffee ART' }]).shared).toBe('Coffee art');
    const diff = pairPrompts([{ message: 'A' }, { message: 'B' }]);
    expect(diff.shared).toBe('');
    expect(diff.left).toBe('A');
    expect(pairPrompts([{}, {}])).toEqual({ left: '', right: '', shared: '' });
  });
});

describe('isHoldSwipe (hold a thumb, slide toward the other side)', () => {
  it('votes after a long horizontal pull toward the other side, either direction', () => {
    expect(isHoldSwipe(0, 90, 0, 0)).toBe(true);
    expect(isHoldSwipe(1, -90, 10, 0)).toBe(true);
  });

  it('votes on a shorter fast flick toward the other side', () => {
    expect(isHoldSwipe(0, 55, 0, 900)).toBe(true);
    expect(isHoldSwipe(1, -55, 0, -900)).toBe(true);
  });

  it('ignores short or slow movement', () => {
    expect(isHoldSwipe(0, 30, 0, 900)).toBe(false);
    expect(isHoldSwipe(0, 60, 0, 200)).toBe(false);
    expect(isHoldSwipe(1, -60, 0, -200)).toBe(false);
  });

  it('ignores movement toward the held side', () => {
    expect(isHoldSwipe(0, -120, 0, -900)).toBe(false);
    expect(isHoldSwipe(1, 120, 0, 900)).toBe(false);
  });

  it('ignores sloppy diagonal travel', () => {
    expect(isHoldSwipe(0, 90, 80, 0)).toBe(false);
    expect(isHoldSwipe(1, -100, -90, -900)).toBe(false);
  });
});
