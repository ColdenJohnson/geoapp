/* eslint-env jest */
import { clampOffset, commitDistance, commitProgress, pairPrompts, resolveSplitVote } from '../splitVote';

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
