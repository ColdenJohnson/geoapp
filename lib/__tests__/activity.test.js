/* eslint-env jest */
jest.mock('@/lib/apiClient', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }));

const { apiGet, apiPost } = require('@/lib/apiClient');
const tabBadges = require('@/lib/tabBadges');
const {
  UNREAD_THROTTLE_MS,
  __resetActivityForTests,
  fetchActivity,
  markActivitySeen,
  refreshActivityUnread,
  setPendingFriendRequests,
} = require('../activity');

describe('fetchActivity', () => {
  beforeEach(() => jest.clearAllMocks());

  it('passes the opaque cursor and normalizes the page', async () => {
    apiGet.mockResolvedValue({ data: { items: [{ id: 'a' }], next_cursor: 'c2' } });
    expect(await fetchActivity({ cursor: 'c=1' })).toEqual({ items: [{ id: 'a' }], nextCursor: 'c2' });
    expect(apiGet).toHaveBeenCalledWith('/activity?v=2&cursor=c%3D1');
    await fetchActivity();
    expect(apiGet).toHaveBeenLastCalledWith('/activity?v=2');
  });
});

describe('unread dot', () => {
  let setSpy;
  beforeEach(() => {
    jest.clearAllMocks();
    __resetActivityForTests();
    setSpy = jest.spyOn(tabBadges, 'setProfileUnread');
  });

  it('lights for new activity or pending requests, and is throttled to 30s', async () => {
    apiGet.mockResolvedValue({ data: { count: 0, pending_friend_requests: 2 } });
    await refreshActivityUnread();
    expect(setSpy).toHaveBeenLastCalledWith(true);

    await refreshActivityUnread();
    expect(apiGet).toHaveBeenCalledTimes(1);

    apiGet.mockResolvedValue({ data: { count: 0, pending_friend_requests: 0 } });
    await refreshActivityUnread({ force: true });
    expect(setSpy).toHaveBeenLastCalledWith(false);

    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + UNREAD_THROTTLE_MS + 1);
    await refreshActivityUnread();
    expect(apiGet).toHaveBeenCalledTimes(3);
    Date.now.mockRestore();
  });

  it('keeps the dot off when the check fails', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    apiGet.mockRejectedValue(new Error('offline'));
    await expect(refreshActivityUnread()).resolves.toBeUndefined();
    expect(setSpy).not.toHaveBeenCalled();
  });

  it('marking seen clears the dot unless requests are still pending', async () => {
    apiPost.mockResolvedValue({ data: { success: true } });
    setPendingFriendRequests(1);
    await markActivitySeen();
    expect(apiPost).toHaveBeenCalledWith('/activity/seen', {});
    expect(setSpy).toHaveBeenLastCalledWith(true);
    setPendingFriendRequests(0);
    expect(setSpy).toHaveBeenLastCalledWith(false);
  });

  it('an unread check started before "seen" cannot relight the dot', async () => {
    let resolveCheck;
    apiGet.mockImplementation(() => new Promise((resolve) => { resolveCheck = resolve; }));
    apiPost.mockResolvedValue({});
    const check = refreshActivityUnread({ force: true });
    await markActivitySeen();
    setSpy.mockClear();
    resolveCheck({ data: { count: 3, pending_friend_requests: 0 } });
    await check;
    expect(setSpy).not.toHaveBeenCalled();
  });
});
