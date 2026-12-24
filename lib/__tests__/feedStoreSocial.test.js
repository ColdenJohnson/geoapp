/* eslint-env jest */
jest.mock('@/lib/api', () => ({
  fetchFeed: jest.fn(),
  addPhotoReaction: jest.fn(),
  deletePhotoReaction: jest.fn(),
  createPhotoComment: jest.fn(),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(async () => null),
  setItem: jest.fn(async () => {}),
}));
jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn(() => Promise.resolve(true)) } }));

const api = require('@/lib/api');
const feed = require('../feedStore');

const item = {
  id: 'a',
  pin_id: 'p',
  photo: { _id: 'ph-a', file_url: 'https://img/a' },
  reactions: [{ emoji: '❤️', count: 1 }],
  my_reaction: null,
  comment_count: 0,
  top_comments: [],
};

async function seed() {
  await feed.hydrateFeed(null);
  await feed.hydrateFeed('u1');
  api.fetchFeed.mockResolvedValue({ items: [item], pendingChallenges: [], suggestions: [], nextCursor: null });
  await feed.refreshFeed({ force: true });
}
const current = () => feed.getFeedState().items[0];

describe('feed reactions', () => {
  beforeEach(async () => { jest.clearAllMocks(); await seed(); });

  it('updates at once and keeps the change when the request succeeds', async () => {
    api.addPhotoReaction.mockResolvedValue(true);
    const done = feed.reactToFeedItem('a', '🦆');
    expect(current().my_reaction).toBe('🦆');
    expect(current().reactions).toEqual(expect.arrayContaining([{ emoji: '🦆', count: 1 }]));
    expect(await done).toBe(true);
    expect(api.addPhotoReaction).toHaveBeenCalledWith('ph-a', '🦆');
  });

  it('rolls back when the request fails', async () => {
    api.addPhotoReaction.mockResolvedValue(false);
    expect(await feed.reactToFeedItem('a', '🦆')).toBe(false);
    expect(current().my_reaction).toBeNull();
    expect(current().reactions).toEqual([{ emoji: '❤️', count: 1 }]);
  });

  it('removes your reaction with null', async () => {
    api.addPhotoReaction.mockResolvedValue(true);
    api.deletePhotoReaction.mockResolvedValue(true);
    await feed.reactToFeedItem('a', '🦆');
    await feed.reactToFeedItem('a', null);
    expect(api.deletePhotoReaction).toHaveBeenCalledWith('ph-a');
    expect(current().my_reaction).toBeNull();
  });
});

describe('feed comments', () => {
  beforeEach(async () => { jest.clearAllMocks(); await seed(); });

  it('shows the comment immediately and swaps in the saved id', async () => {
    const result = { comment: { _id: 'srv1', text: 'hi' }, stats: { photo_count: 2 }, newly_earned_achievements: [] };
    api.createPhotoComment.mockResolvedValue(result);
    const onSaved = jest.fn();
    const done = feed.commentOnFeedItem('a', ' hi ', { uid: 'me', handle: 'mo' }, { onSaved });
    expect(current().comment_count).toBe(1);
    expect(current().top_comments[0]).toMatchObject({ text: 'hi', handle: 'mo', pending: true });
    await done;
    expect(current().top_comments[0]).toMatchObject({ id: 'srv1', pending: false });
    expect(onSaved).toHaveBeenCalledWith(result);
  });

  it('removes it again when posting fails', async () => {
    api.createPhotoComment.mockResolvedValue({ comment: null });
    const onFailed = jest.fn();
    expect(await feed.commentOnFeedItem('a', 'hi', { uid: 'me' }, { onFailed })).toBe(false);
    expect(onFailed).toHaveBeenCalled();
    expect(current().comment_count).toBe(0);
    expect(current().top_comments).toEqual([]);
  });
});

describe('setFeedPhotoReactions', () => {
  beforeEach(async () => { jest.clearAllMocks(); await seed(); });

  it('mirrors the viewer reactions into the card for that photo', () => {
    feed.setFeedPhotoReactions('ph-a', { reactions: [{ emoji: '🔥', count: 1 }], my_reaction: '🔥' });
    expect(current()).toMatchObject({ my_reaction: '🔥', reactions: [{ emoji: '🔥', count: 1 }] });
  });
});

describe('removeFeedUser', () => {
  it('drops the blocked user\'s posts, comments and challenges at once', async () => {
    await seed();
    const theirs = { ...item, id: 'b', actor: { uid: 'bad' }, photo: { _id: 'ph-b', owner: { uid: 'bad' } } };
    const mixed = { ...item, top_comments: [{ id: 'c1', uid: 'bad' }, { id: 'c2', uid: 'ok' }] };
    const pendingChallenges = [{ id: 'q1', sender: { uid: 'bad' } }, { id: 'q2', sender: { uid: 'ok' } }];
    api.fetchFeed.mockResolvedValue({ items: [theirs, mixed], pendingChallenges, suggestions: [], nextCursor: null });
    await feed.refreshFeed({ force: true });
    feed.removeFeedUser('bad');
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['a']);
    expect(current().top_comments.map((c) => c.id)).toEqual(['c2']);
    expect(feed.getFeedState().pendingChallenges.map((c) => c.id)).toEqual(['q2']);
  });
});
