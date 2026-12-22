/* eslint-env jest */
import { addPhotoReaction, deletePhotoReaction } from '@/lib/api';
import { applyCommentAdded, applyReactionChange, sendReaction } from '@/lib/social';

jest.mock('@/lib/api', () => ({
  addPhotoReaction: jest.fn(),
  deletePhotoReaction: jest.fn(),
  createPhotoComment: jest.fn(),
}));

describe('applyReactionChange', () => {
  const base = [{ emoji: '🦆', count: 2 }, { emoji: '❤️', count: 1 }];

  it('adds a first reaction', () => {
    expect(applyReactionChange([], null, '🔥')).toEqual({ reactions: [{ emoji: '🔥', count: 1 }], my_reaction: '🔥' });
  });

  it('replaces your previous reaction and drops emptied pills', () => {
    const out = applyReactionChange(base, '❤️', '🦆');
    expect(out.reactions).toEqual([{ emoji: '🦆', count: 3 }]);
    expect(out.my_reaction).toBe('🦆');
  });

  it('removes your reaction with null', () => {
    const out = applyReactionChange(base, '🦆', null);
    expect(out.reactions).toEqual([{ emoji: '🦆', count: 1 }, { emoji: '❤️', count: 1 }]);
    expect(out.my_reaction).toBeNull();
  });
});

describe('applyCommentAdded', () => {
  it('keeps two lines with the new comment last', () => {
    expect(applyCommentAdded([{ id: 1 }, { id: 2 }], { id: 3 }).map((c) => c.id)).toEqual([2, 3]);
    expect(applyCommentAdded([], { id: 3 }).map((c) => c.id)).toEqual([3]);
  });
});

describe('sendReaction', () => {
  it('posts an emoji, deletes on null, and runs per-photo requests in order', async () => {
    const order = [];
    let release;
    addPhotoReaction.mockImplementationOnce(() => new Promise((resolve) => { release = () => { order.push('add'); resolve(true); }; }));
    deletePhotoReaction.mockImplementationOnce(async () => { order.push('delete'); return true; });

    const first = sendReaction('p1', '🦆');
    const second = sendReaction('p1', null);
    await Promise.resolve();
    expect(deletePhotoReaction).not.toHaveBeenCalled();
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(['add', 'delete']);
    expect(addPhotoReaction).toHaveBeenCalledWith('p1', '🦆');
  });
});

describe('comment edit/delete helpers', () => {
  const { applyCommentEdited, applyCommentRemoved } = require('@/lib/social');
  it('edits and removes top comments by id', () => {
    const top = [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }];
    expect(applyCommentEdited(top, 'a', 'z', 't')[0]).toEqual({ id: 'a', text: 'z', edited_at: 't' });
    expect(applyCommentRemoved(top, 'a')).toEqual([{ id: 'b', text: 'y' }]);
  });
});
