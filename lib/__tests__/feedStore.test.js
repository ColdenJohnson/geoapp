/* eslint-env jest */
jest.mock('@/lib/api', () => ({ fetchFeed: jest.fn(), declineQuestChallenge: jest.fn() }));
jest.mock('@/lib/globalToast', () => ({ showGlobalToast: jest.fn() }));

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: jest.fn(async (key) => (store.has(key) ? store.get(key) : null)),
    setItem: jest.fn(async (key, value) => { store.set(key, value); }),
    __store: store,
  };
});

jest.mock('expo-image', () => ({ Image: { prefetch: jest.fn(() => Promise.resolve(true)) } }));

const AsyncStorage = require('@react-native-async-storage/async-storage');
const { declineQuestChallenge, fetchFeed } = require('@/lib/api');
const { showGlobalToast } = require('@/lib/globalToast');
const feed = require('../feedStore');

const item = (id) => ({ id, type: 'photo', pin_id: 'p', prompt: 'x', photo: { _id: `ph-${id}`, file_url: `https://img/${id}` } });

describe('feedStore', () => {
  beforeEach(async () => {
    jest.clearAllMocks();
    AsyncStorage.__store.clear();
    await feed.hydrateFeed(null);
  });

  it('renders the cached first page before the network responds', async () => {
    AsyncStorage.__store.set(feed.feedCacheKey('u1'), JSON.stringify({
      items: [item('a')], pendingChallenges: [], suggestions: [], nextCursor: 'c1',
    }));
    let resolveFetch;
    fetchFeed.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve; }));

    await feed.hydrateFeed('u1');
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['a']);
    expect(feed.getFeedState().hydrated).toBe(true);

    const refreshing = feed.refreshFeed();
    expect(feed.getFeedState().loading).toBe(true);
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['a']);

    resolveFetch({ items: [item('b'), item('a')], nextCursor: 'c2', pendingChallenges: [], suggestions: [] });
    await refreshing;
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['b', 'a']);
    expect(JSON.parse(AsyncStorage.__store.get(feed.feedCacheKey('u1'))).items).toHaveLength(2);
  });

  it('is never "settled empty" while the first load is in flight', async () => {
    let resolveFetch;
    fetchFeed.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve; }));
    await feed.hydrateFeed('u2');
    const refreshing = feed.refreshFeed();
    expect(feed.isFeedSettledEmpty(feed.getFeedState())).toBe(false);
    resolveFetch({ items: [], nextCursor: null, pendingChallenges: [], suggestions: [] });
    await refreshing;
    expect(feed.isFeedSettledEmpty(feed.getFeedState())).toBe(true);

    // A later refresh keeps the empty state instead of flashing a skeleton.
    let resolveSecond;
    fetchFeed.mockImplementationOnce(() => new Promise((resolve) => { resolveSecond = resolve; }));
    const second = feed.refreshFeed({ force: true });
    expect(feed.getFeedState().loading).toBe(true);
    expect(feed.isFeedSettledEmpty(feed.getFeedState())).toBe(true);
    resolveSecond({ items: [], nextCursor: null, pendingChallenges: [], suggestions: [] });
    await second;
  });

  it('keeps cached items when the refresh fails', async () => {
    AsyncStorage.__store.set(feed.feedCacheKey('u3'), JSON.stringify({ items: [item('a')] }));
    fetchFeed.mockRejectedValue(new Error('offline'));
    await feed.hydrateFeed('u3');
    await feed.refreshFeed({ force: true });
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['a']);
    expect(feed.getFeedState().loading).toBe(false);
    expect(feed.isFeedSettledEmpty(feed.getFeedState())).toBe(false);
  });

  it('does not let a slow cache read overwrite a network page that already arrived', async () => {
    let resolveCache;
    AsyncStorage.getItem.mockImplementationOnce(() => new Promise((resolve) => { resolveCache = resolve; }));
    fetchFeed.mockResolvedValue({ items: [item('fresh')], nextCursor: null, pendingChallenges: [], suggestions: [] });
    const hydrating = feed.hydrateFeed('u6');
    await feed.refreshFeed();
    resolveCache(JSON.stringify({ items: [item('stale')], pendingChallenges: [], suggestions: [] }));
    await hydrating;
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['fresh']);
    expect(feed.getFeedState().hydrated).toBe(true);
  });

  it('settles into an error state when the first fetch fails with no cache', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    fetchFeed.mockRejectedValueOnce(new Error('offline'));
    await feed.hydrateFeed('u7');
    await feed.refreshFeed();
    expect(feed.isFeedFailedEmpty(feed.getFeedState())).toBe(true);
    expect(feed.isFeedSettledEmpty(feed.getFeedState())).toBe(false);

    fetchFeed.mockResolvedValueOnce({ items: [item('a')], nextCursor: null, pendingChallenges: [], suggestions: [] });
    await feed.refreshFeed({ force: true });
    expect(feed.getFeedState().error).toBe(false);
    expect(feed.isFeedFailedEmpty(feed.getFeedState())).toBe(false);
    console.warn.mockRestore();
  });

  it('appends the next page with the cursor and drops duplicates', async () => {
    fetchFeed
      .mockResolvedValueOnce({ items: [item('a'), item('b')], nextCursor: 'c1', pendingChallenges: [], suggestions: [] })
      .mockResolvedValueOnce({ items: [item('b'), item('c')], nextCursor: null, pendingChallenges: [], suggestions: [] });
    await feed.hydrateFeed('u4');
    await feed.refreshFeed();
    await feed.loadMoreFeed();
    expect(fetchFeed).toHaveBeenLastCalledWith({ cursor: 'c1', limit: feed.FEED_PAGE_SIZE });
    expect(feed.getFeedState().items.map((i) => i.id)).toEqual(['a', 'b', 'c']);
    expect(feed.getFeedState().nextCursor).toBeNull();
    expect(await feed.loadMoreFeed()).toBeNull();
  });

  it('removes a pending challenge locally and from the cached page', async () => {
    fetchFeed.mockResolvedValue({
      items: [], nextCursor: null, suggestions: [],
      pendingChallenges: [{ id: 'ch1', pin_id: 'p1' }, { id: 'ch2', pin_id: 'p2' }],
    });
    await feed.hydrateFeed('u5');
    await feed.refreshFeed();
    feed.removePendingChallenge('ch1');
    expect(feed.getFeedState().pendingChallenges.map((c) => c.id)).toEqual(['ch2']);
    await Promise.resolve();
    expect(JSON.parse(AsyncStorage.__store.get(feed.feedCacheKey('u5'))).pendingChallenges).toHaveLength(1);
  });

  describe('locally closed challenges', () => {
    const page = (...ids) => ({
      items: [], nextCursor: null, suggestions: [],
      pendingChallenges: ids.map((id) => ({ id, pin_id: `p-${id}` })),
    });

    it('keeps a completed/declined challenge hidden when a refresh still returns it, and forgets it once the server drops it', async () => {
      fetchFeed.mockResolvedValue(page('ch1', 'ch2'));
      await feed.hydrateFeed('u6');
      await feed.refreshFeed();
      feed.removePendingChallenge('ch1');
      await feed.refreshFeed({ force: true }); // server has not caught up yet
      expect(feed.getFeedState().pendingChallenges.map((c) => c.id)).toEqual(['ch2']);

      fetchFeed.mockResolvedValue(page('ch2')); // server now agrees
      await feed.refreshFeed({ force: true });
      fetchFeed.mockResolvedValue(page('ch1', 'ch2')); // a new challenge may reuse nothing, but the id is no longer suppressed
      await feed.refreshFeed({ force: true });
      expect(feed.getFeedState().pendingChallenges.map((c) => c.id)).toEqual(['ch1', 'ch2']);
    });

    it('a refresh already in flight cannot resurrect a challenge removed meanwhile', async () => {
      fetchFeed.mockResolvedValueOnce(page('ch1'));
      await feed.hydrateFeed('u7');
      await feed.refreshFeed();
      let release;
      fetchFeed.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(page('ch1')); }));
      const inflight = feed.refreshFeed({ force: true });
      feed.removePendingChallenge('ch1');
      release();
      await inflight;
      expect(feed.getFeedState().pendingChallenges).toEqual([]);
    });

    it('declineChallenge restores the row and toasts when the server refuses', async () => {
      fetchFeed.mockResolvedValue(page('ch1'));
      declineQuestChallenge.mockResolvedValueOnce({ success: false });
      await feed.hydrateFeed('u8');
      await feed.refreshFeed();
      const pending = feed.declineChallenge('ch1');
      expect(feed.getFeedState().pendingChallenges).toEqual([]);
      await pending;
      await feed.refreshFeed({ force: true });
      expect(showGlobalToast).toHaveBeenCalled();
      expect(feed.getFeedState().pendingChallenges.map((c) => c.id)).toEqual(['ch1']);
    });
  });

  describe('a refresh and what is on screen', () => {
    const ids = () => feed.getFeedState().items.map((i) => i.id);
    const page = (list, rest = {}) => ({ items: list.map(item), nextCursor: 'c', pendingChallenges: [], suggestions: [], ...rest });
    beforeEach(async () => {
      await feed.hydrateFeed('me');
      fetchFeed.mockResolvedValueOnce(page(['a', 'b', 'c']));
      await feed.refreshFeed();
    });

    it('new posts go on top when nothing on screen would go', async () => {
      feed.setFeedOnScreen(['a']);
      fetchFeed.mockResolvedValueOnce(page(['new', 'a', 'b', 'c']));
      await feed.refreshFeed({ force: true });
      expect(ids()).toEqual(['new', 'a', 'b', 'c']);
    });

    it('a card on screen that the new page dropped stays above it, once', async () => {
      feed.setFeedOnScreen(['a', 'b']);
      fetchFeed.mockResolvedValueOnce(page(['new', 'b', 'c']));
      await feed.refreshFeed({ force: true });
      expect(ids()).toEqual(['a', 'b', 'new', 'c']);
    });

    it('further down the list stays, with fresh content, challenges and suggestions', async () => {
      fetchFeed.mockResolvedValueOnce(page(['d', 'e'], { nextCursor: 'c2' }));
      await feed.loadMoreFeed();
      feed.setFeedOnScreen(['d']);
      fetchFeed.mockResolvedValueOnce({ ...page(['new', 'a']), items: [item('new'), { ...item('a'), comment_count: 7 }], suggestions: [{ uid: 's' }] });
      await feed.refreshFeed({ force: true });
      expect(ids()).toEqual(['a', 'b', 'c', 'd', 'e']);
      expect(feed.getFeedState()).toMatchObject({ nextCursor: 'c2', suggestions: [{ uid: 's' }], loading: false });
      expect(feed.getFeedState().items[0].comment_count).toBe(7);
    });

    it('pulling to refresh always gives the new page, also when it joins a refresh under way', async () => {
      feed.setFeedOnScreen(['c']);
      let answer;
      fetchFeed.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
      feed.refreshFeed({ force: true });
      const pulled = feed.refreshFeed({ replace: true });
      answer(page(['x', 'x', 'y']));
      await pulled;
      expect(ids()).toEqual(['x', 'y']);
      expect(fetchFeed).toHaveBeenCalledTimes(2);
    });
  });
});
