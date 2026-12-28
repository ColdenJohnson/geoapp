/* eslint-env jest */
jest.mock('@/lib/api', () => ({ fetchFeed: jest.fn(), reportFeedViews: jest.fn(), fetchDailyFeedItems: jest.fn() }));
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

const item = (id, extra = {}) => ({ id, type: 'photo', photo: { _id: id, file_url: `https://img/${id}` }, ...extra });
const locked = (id) => item(id, { type: 'daily_locked', photo: null });
const page = (items, nextCursor = null) => ({ items, nextCursor, pendingChallenges: [], suggestions: [] });
const flushPromises = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve(); };

async function open(items, nextCursor) {
  api.fetchFeed.mockResolvedValue(page(items, nextCursor));
  await feed.hydrateFeed(null);
  await feed.hydrateFeed('u1');
  await feed.refreshFeed({ force: true });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  AsyncStorage.__store.clear();
  api.reportFeedViews.mockResolvedValue(undefined);
});
afterEach(() => jest.useRealTimers());

describe('feed views', () => {
  it('sends seen items as one batch, each once', async () => {
    await open([item('a'), item('b')]);
    feed.markFeedSeen('a');
    feed.markFeedSeen('b');
    feed.markFeedSeen('a');
    expect(api.reportFeedViews).not.toHaveBeenCalled();
    jest.advanceTimersByTime(3000);
    await flushPromises();
    expect(api.reportFeedViews.mock.calls).toEqual([[['a', 'b']]]);
    feed.markFeedSeen('a');
    jest.advanceTimersByTime(3000);
    expect(api.reportFeedViews).toHaveBeenCalledTimes(1);
  });

  it('never counts loading a page, locked daily cards or unknown ids', async () => {
    await open([item('a'), locked('daily:1')]);
    feed.markFeedSeen('daily:1');
    feed.markFeedSeen('nope');
    jest.advanceTimersByTime(10000);
    expect(api.reportFeedViews).not.toHaveBeenCalled();
  });

  it('reports what was seen before asking for the next page or a refresh', async () => {
    await open([item('a')], 'c1');
    const order = [];
    api.reportFeedViews.mockImplementation(async () => { order.push('views'); });
    api.fetchFeed.mockImplementation(async () => { order.push('page'); return page([item('b')]); });
    feed.markFeedSeen('a');
    await feed.loadMoreFeed();
    feed.markFeedSeen('b');
    await feed.refreshFeed({ force: true });
    expect(order).toEqual(['views', 'page', 'views', 'page']);
  });

  it('a slow or failing report never blocks the feed, and is kept for the next app start', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await open([item('a')]);
    api.reportFeedViews.mockReturnValue(new Promise(() => {}));
    feed.markFeedSeen('a');
    api.fetchFeed.mockResolvedValue(page([item('b')]));
    const refreshing = feed.refreshFeed({ force: true });
    await flushPromises();
    jest.advanceTimersByTime(1500);
    await refreshing;
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['b']);

    api.reportFeedViews.mockReset().mockResolvedValue(undefined);
    await open([item('b')]); // new launch
    expect(api.reportFeedViews).toHaveBeenCalledWith(['a']);
    expect(AsyncStorage.__store.get(feed.feedViewsKey('u1'))).toBe('[]');
    console.warn.mockRestore();
  });
});

describe('unlockDailyItems', () => {
  it('swaps locked cards for the real ones in place and re-caches the page', async () => {
    await open([item('a'), locked('daily:1'), item('b'), locked('daily:2')]);
    const real = item('daily:1', { type: 'daily' });
    api.fetchDailyFeedItems.mockResolvedValue([real]);
    await feed.unlockDailyItems();
    expect(feed.getFeedState().items.map((i) => [i.id, i.type])).toEqual([
      ['a', 'photo'], ['daily:1', 'daily'], ['b', 'photo'], ['daily:2', 'daily_locked'],
    ]);
    expect(JSON.parse(AsyncStorage.__store.get(feed.feedCacheKey('u1'))).items[1].photo.file_url).toBe('https://img/daily:1');
  });

  it('waits for a refresh already under way, which could still bring locked cards', async () => {
    await open([locked('daily:1')]);
    let resolvePage;
    api.fetchFeed.mockReturnValue(new Promise((resolve) => { resolvePage = resolve; }));
    api.fetchDailyFeedItems.mockResolvedValue([item('daily:1', { type: 'daily' })]);
    feed.refreshFeed({ force: true });
    const unlocking = feed.unlockDailyItems();
    await flushPromises();
    expect(api.fetchDailyFeedItems).not.toHaveBeenCalled();
    resolvePage(page([locked('daily:1')]));
    await unlocking;
    expect(feed.getFeedState().items[0].type).toBe('daily');
  });

  it('does nothing when no card is locked', async () => {
    await open([item('a')]);
    await feed.unlockDailyItems();
    expect(api.fetchDailyFeedItems).not.toHaveBeenCalled();
  });
});
