/* eslint-env jest */
// Switching what comes below the "all caught up" line (lib/feedStore switchFeedPath).
jest.mock('@/lib/api', () => ({ fetchFeed: jest.fn(), reportFeedViews: jest.fn(async () => {}), fetchDailyFeedItems: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: jest.fn(async (key) => store.get(key) ?? null),
    setItem: jest.fn(async (key, value) => { store.set(key, value); }),
    __store: store,
  };
});
jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn(() => Promise.resolve(true)) } }));

const AsyncStorage = require('@react-native-async-storage/async-storage');
const api = require('@/lib/api');
const feed = require('../feedStore');

const item = (id) => ({ id, type: 'photo', photo: { _id: id, file_url: `https://img/${id}` } });
const line = { id: 'caught_up', type: 'caught_up', older_cursor: 'old', suggested_cursor: 'sug' };
const page = (ids, nextCursor = null) => ({ items: ids.map((id) => (id === 'line' ? line : item(id))), nextCursor, pendingChallenges: [], suggestions: [] });
const shown = () => feed.getFeedState().items.map((i) => i.id);

let pages;
beforeEach(async () => {
  jest.clearAllMocks();
  AsyncStorage.__store.clear();
  pages = {
    first: page(['n1', 'line', 's1', 's2'], 'sug2'),
    sug: page(['s1', 's2', 's3'], 'sug2'),
    sug2: page(['s4']),
    old: page(['o1', 's2', 'o2'], 'old2'),
    old2: page(['s3', 'o3']),
  };
  api.fetchFeed.mockImplementation(async ({ cursor } = {}) => pages[cursor || 'first']);
  await feed.hydrateFeed(null);
  await feed.hydrateFeed('u1');
  await feed.refreshFeed({ force: true });
});

it('replaces what is below the line, continues on that path, and switches back', async () => {
  await feed.switchFeedPath(true);
  expect(shown()).toEqual(['n1', 'caught_up', 'o1', 's2', 'o2']);
  expect(feed.getFeedState().items[1].older).toBe(true);
  await feed.loadMoreFeed();
  expect(shown()).toEqual(['n1', 'caught_up', 'o1', 's2', 'o2', 's3', 'o3']);
  await feed.switchFeedPath(false);
  expect(shown()).toEqual(['n1', 'caught_up', 's1', 's2', 's3']);
  expect(feed.getFeedState().nextCursor).toBe('sug2');
});

it('what was seen never comes back on either path; what was only loaded is not seen and may', async () => {
  feed.markFeedSeen('s2');
  feed.markFeedSeen('caught_up');
  await feed.switchFeedPath(true);
  expect(api.reportFeedViews.mock.calls).toEqual([[['s2']]]); // told the server first; s1 and the line don't count
  expect(shown()).toEqual(['n1', 'caught_up', 'o1', 'o2']);
  feed.markFeedSeen('o1');
  await feed.switchFeedPath(false);
  expect(shown()).toEqual(['n1', 'caught_up', 's1', 's3']);
  await feed.switchFeedPath(true);
  expect(shown()).toEqual(['n1', 'caught_up', 'o2']);
});

it('skips on when a whole page was already seen', async () => {
  await feed.switchFeedPath(true);
  ['o1', 's2', 'o2'].forEach(feed.markFeedSeen);
  await feed.switchFeedPath(false);
  await feed.switchFeedPath(true);
  expect(shown()).toEqual(['n1', 'caught_up', 's3', 'o3']);
});

it('at the end: older posts go below the suggestions, and can be hidden again', async () => {
  await feed.loadMoreFeed();
  await feed.switchFeedPath(true, { atEnd: true });
  expect(shown()).toEqual(['n1', 'caught_up', 's1', 's2', 's4', 'older_start', 'o1', 'o2']);
  await feed.loadMoreFeed();
  expect(shown().slice(-2)).toEqual(['s3', 'o3']);
  feed.hideOlderPosts();
  expect(shown()).toEqual(['n1', 'caught_up', 's1', 's2', 's4']);
  expect(feed.getFeedState().nextCursor).toBeNull();
});

it('switching while a page loads drops that page; the old rows stay until the new ones are there', async () => {
  let deliver;
  api.fetchFeed.mockImplementationOnce(() => new Promise((resolve) => { deliver = resolve; }));
  const loading = feed.loadMoreFeed();
  await Promise.resolve();
  const switching = feed.switchFeedPath(true);
  expect(shown()).toEqual(['n1', 'caught_up', 's1', 's2']);
  expect(feed.getFeedState().switching).toBe(true);
  expect(await feed.loadMoreFeed()).toBeNull();
  await switching;
  deliver(page(['s4']));
  await loading;
  expect(shown()).toEqual(['n1', 'caught_up', 'o1', 's2', 'o2']);
  expect(feed.getFeedState()).toMatchObject({ switching: false, loadingMore: false, nextCursor: 'old2' });
});

it('a failed switch changes nothing and can be tried again', async () => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  api.fetchFeed.mockRejectedValueOnce(new Error('offline'));
  expect(await feed.switchFeedPath(true)).toBe(false);
  expect(shown()).toEqual(['n1', 'caught_up', 's1', 's2']);
  expect(feed.getFeedState()).toMatchObject({ switching: false, nextCursor: 'sug2' });
  expect(await feed.switchFeedPath(true)).toBe(true);
  expect(shown()).toContain('o1');
});

it('a refresh resets the choice, and the cached page never keeps it', async () => {
  await feed.switchFeedPath(true);
  feed.removeFeedPhoto('o1'); // rewrites the cached page
  const cached = JSON.parse(AsyncStorage.__store.get(feed.feedCacheKey('u1')));
  expect(cached.items.map((i) => i.id)).toEqual(['n1', 'caught_up']);
  expect([cached.items[1].older, cached.nextCursor]).toEqual([false, 'sug']);
  await feed.refreshFeed({ force: true });
  expect(shown()).toEqual(['n1', 'caught_up', 's1', 's2']);
  expect(feed.getFeedState().items[1].older).toBeUndefined();
});

it('a refresh that lands during the switch: the choice applies to the new list', async () => {
  pages.first = page(['n2', 'n1', 'line', 's1'], 'sug2');
  const refresh = feed.refreshFeed({ force: true });
  const switching = feed.switchFeedPath(true);
  await refresh;
  await switching;
  expect(shown()).toEqual(['n2', 'n1', 'caught_up', 'o1', 's2', 'o2']);
});
