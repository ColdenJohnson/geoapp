/* eslint-env jest */
import { act, renderHook } from '@testing-library/react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import { apiGet, apiPost } from '@/lib/apiClient';
import { showGlobalToast } from '@/lib/globalToast';
import {
  hydrateReactionUnlocks, markEmojiAnnounced, markUnlocksSeen, refreshReactionUnlocks, unlockHint, useReactionUnlocks, useUnlockNews,
} from '@/lib/reactionUnlocks';
import { sendReaction } from '@/lib/social';

jest.mock('@/lib/apiClient', () => ({ apiGet: jest.fn(), apiPost: jest.fn() }));
jest.mock('@/lib/globalToast', () => ({ showGlobalToast: jest.fn() }));
jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map();
  return {
    getItem: jest.fn(async (key) => store.get(key) ?? null),
    setItem: jest.fn(async (key, value) => { store.set(key, value); }),
    __store: store,
  };
});

const item = (emoji, unlocked) => ({ emoji, kind: 'achievement', id: emoji, label: emoji, threshold: 1, progress: 0, unlocked });
const server = (unlocked, joined = 0) => apiGet.mockResolvedValue({
  data: { invites_joined: joined, items: ['🤝', '🚀', '💯'].map((e) => item(e, unlocked.includes(e))) },
});
const refresh = () => act(() => refreshReactionUnlocks({ force: true }));
const news = () => renderHook(useUnlockNews).result.current;
const usable = () => renderHook(useReactionUnlocks).result.current?.items.filter((i) => i.unlocked).map((i) => i.emoji);
const restart = () => act(async () => { hydrateReactionUnlocks(null); await hydrateReactionUnlocks('me'); });

beforeEach(async () => {
  jest.clearAllMocks();
  AsyncStorage.__store.clear();
  await restart();
});

it('what you already had is no news; what comes later is, until it was looked at', async () => {
  server(['🤝'], 1);
  await refresh();
  expect(news()).toEqual({ emojis: [], joined: 0 });
  server(['🤝', '🚀'], 2);
  await refresh();
  expect(news()).toEqual({ emojis: ['🚀'], joined: 1 });
  await restart();
  expect(news()).toEqual({ emojis: ['🚀'], joined: 1 }); // not looked at yet
  act(markUnlocksSeen);
  await restart();
  await refresh();
  expect(news()).toEqual({ emojis: [], joined: 0 });
});

it('a count that falls clears its news, and the next friend is news again', async () => {
  const invites = async (joined) => {
    apiGet.mockResolvedValue({
      data: { invites_joined: joined, items: [{ ...item('🎉', joined >= 3), kind: 'invite', threshold: 3 }] },
    });
    await refresh();
  };
  await invites(2);
  await invites(3);
  expect(news()).toEqual({ emojis: ['🎉'], joined: 1 });
  await invites(2);
  expect(news()).toEqual({ emojis: [], joined: 0 });
  await invites(3);
  act(markUnlocksSeen);
  await invites(2);
  expect(news()).toEqual({ emojis: [], joined: 0 });
  await invites(3);
  expect(news()).toEqual({ emojis: ['🎉'], joined: 1 });
});

it('an emoji the celebration told you about is no news', async () => {
  server([]);
  await refresh();
  act(() => markEmojiAnnounced('💯'));
  server(['💯']);
  await refresh();
  expect(usable()).toEqual(['💯']);
  expect(news().emojis).toEqual([]);
});

it('keeps the last answer offline; a server without unlocks means none', async () => {
  server(['🚀']);
  await refresh();
  apiGet.mockRejectedValue(new Error('offline'));
  await restart();
  await refresh();
  expect(usable()).toEqual(['🚀']);
  apiGet.mockRejectedValue({ response: { status: 404 } });
  await refresh();
  expect(usable()).toBeUndefined();
});

it('another account starts without the first one’s', async () => {
  server(['🚀'], 3);
  await refresh();
  await act(() => hydrateReactionUnlocks('other'));
  expect(usable()).toBeUndefined();
});

it('a reaction refused as locked resolves null, says so and asks for the unlocks again', async () => {
  server([]);
  apiPost.mockRejectedValue({ response: { status: 403, data: { error: 'emoji_locked' } } });
  await act(async () => { expect(await sendReaction('p1', '🚀')).toBeNull(); });
  expect(showGlobalToast).toHaveBeenCalledWith('🚀 isn’t unlocked yet', 2500);
  expect(apiGet).toHaveBeenCalledWith('/reactions/unlocks');
});

it('says how to get one', () => {
  expect(unlockHint({ kind: 'invite', threshold: 1, progress: 0 })).toEqual({ title: 'Invite 1 friend', detail: '0 of 1 joined' });
  expect(unlockHint({ kind: 'achievement', label: 'Epic Quest', threshold: 1500, progress: 1600 })).toEqual({ title: 'Earn Epic Quest', detail: '1500/1500' });
});
