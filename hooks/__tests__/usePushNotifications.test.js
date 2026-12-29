import React from 'react';
import { act, render, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { usePushNotifications } from '../usePushNotifications';
import { registerPushToken, logNotificationEvent } from '@/lib/api';
import { readPinMetaCache, readPinPhotosCache, writePinMetaCache, writePinPhotosCache } from '@/lib/pinChallengeCache';
import { testingRouter } from '../../jest.setup';

jest.mock('@react-native-async-storage/async-storage', () => ({ getItem: jest.fn(async () => null), setItem: jest.fn(async () => {}) }));
jest.mock('@/lib/api', () => ({
  registerPushToken: jest.fn(),
  logNotificationEvent: jest.fn(),
}));

const TestHarness = ({ user, ready }) => {
  usePushNotifications(user, { ready });
  return null;
};

beforeEach(() => {
  jest.clearAllMocks();
  Platform.OS = 'ios';
  Notifications.getLastNotificationResponseAsync.mockResolvedValue(null);
  if (Notifications.__mocks__) {
    Notifications.__mocks__.receivedListeners.length = 0;
    Notifications.__mocks__.responseListeners.length = 0;
  }
});

const { navigationRefMock } = require('expo-router').__mocks__;
let nextId = 0;
const tapOf = (data) => ({ notification: { request: { identifier: `tap-${nextId += 1}`, content: { data } } } });
const settle = () => act(() => new Promise((resolve) => globalThis.setTimeout(resolve, 20)));
const tap = async (response) => {
  // act() runs the effects on exit, so the tap is handled during settle().
  await act(async () => Notifications.__mocks__.responseListeners.forEach((cb) => cb(response)));
  await settle();
};

describe('tapping a notification', () => {
  const comment = { type: 'photo_comment', route: '/view_photochallenge', pinId: 'p1', photoId: 'ph1' };
  const photoScreen = { pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]', params: { pinId: 'p1', photoId: 'ph1' } };
  const drop = { type: 'daily_prompt_drop', route: '/(tabs)/active_challenges', scope: 'daily', challengeId: 'c1' };
  const dailyTab = { pathname: '/(tabs)/active_challenges', params: { scope: 'daily' } };

  it('waits, from a cold start, until sign-in and the first screens are ready, then opens once', async () => {
    const response = tapOf(comment);
    Notifications.getLastNotificationResponseAsync.mockResolvedValue(response);
    const screen = render(<TestHarness user={null} ready={false} />);
    await tap(response); // iOS also delivers the same tap as an event
    screen.rerender(<TestHarness user={{ uid: 'me' }} ready={false} />);
    await settle();
    expect(testingRouter.push).not.toHaveBeenCalled();

    screen.rerender(<TestHarness user={{ uid: 'me' }} ready />);
    await settle();
    await tap(response);
    expect(testingRouter.push.mock.calls).toEqual([[photoScreen]]);
    expect(Notifications.clearLastNotificationResponseAsync).toHaveBeenCalled();
    expect(logNotificationEvent.mock.calls.filter(([e]) => e.event === 'opened')).toEqual([[expect.objectContaining({ uid: 'me' })]]);
  });

  it('while logged out, opens after signing in, and not again at the next sign-in', async () => {
    const screen = render(<TestHarness user={null} />);
    const response = tapOf(comment);
    await tap(response);
    expect(testingRouter.push).not.toHaveBeenCalled();
    screen.rerender(<TestHarness user={{ uid: 'me' }} />);
    await settle();
    expect(testingRouter.push).toHaveBeenCalledTimes(1);

    Notifications.getLastNotificationResponseAsync.mockResolvedValue(response);
    screen.unmount();
    render(<TestHarness user={{ uid: 'other' }} />);
    await settle();
    expect(testingRouter.push).toHaveBeenCalledTimes(1);
  });

  it('opens each of two notifications of the same type, reloading the screen when it is already open', async () => {
    render(<TestHarness user={{ uid: 'me' }} />);
    await tap(tapOf(comment));
    await tap(tapOf({ ...comment, photoId: 'ph2' }));
    expect(testingRouter.push).toHaveBeenCalledTimes(2);

    navigationRefMock.getCurrentRoute.mockReturnValueOnce({ name: photoScreen.pathname.slice(1), params: { ...photoScreen.params, message: 'x' } });
    await tap(tapOf(comment));
    expect(testingRouter.push).toHaveBeenCalledTimes(2);
    expect(testingRouter.replace.mock.calls).toEqual([[photoScreen]]);
  });

  it('goes back to the tab bar for a tab, instead of stacking a second one', async () => {
    render(<TestHarness user={{ uid: 'me' }} />);
    testingRouter.canDismiss.mockReturnValueOnce(true);
    await tap(tapOf(drop));
    expect(testingRouter.dismissTo.mock.calls).toEqual([[dailyTab]]);
    await tap(tapOf(drop));
    expect(testingRouter.push.mock.calls).toEqual([[dailyTab]]);
  });

  it('makes the quest load again, keeping what is cached on screen', async () => {
    await writePinPhotosCache('p1', [{ _id: 'old' }]);
    await writePinMetaCache('p1', { message: 'Red door' });
    render(<TestHarness user={{ uid: 'me' }} />);
    await tap(tapOf({ type: 'quest_challenge_sent', route: '/friends', pinId: 'p1' }));
    expect(await readPinPhotosCache('p1')).toMatchObject({ photos: [{ _id: 'old' }], isFresh: false });
    expect(await readPinMetaCache('p1')).toMatchObject({ meta: { message: 'Red door' }, isFresh: false });
  });
});

describe('usePushNotifications', () => {
  it('does nothing when no user is provided', () => {
    render(<TestHarness user={null} />);
    expect(registerPushToken).not.toHaveBeenCalled();
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('registers a token when notification permission is already granted', async () => {
    Notifications.getPermissionsAsync.mockResolvedValueOnce({ status: 'granted' });

    render(<TestHarness user={{ uid: 'user-1' }} />);

    await waitFor(() => expect(registerPushToken).toHaveBeenCalledWith({
      token: 'ExpoPushToken-mock',
      platform: 'ios',
      timezoneOffsetMinutes: expect.any(Number),
      uid: 'user-1',
    }));

    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.getExpoPushTokenAsync).toHaveBeenCalledWith({ projectId: 'mock-project-id' });
  });

  it('skips registration when permission has not been granted yet', async () => {
    Notifications.getPermissionsAsync.mockResolvedValueOnce({ status: 'undetermined' });

    render(<TestHarness user={{ uid: 'user-2' }} />);

    await waitFor(() => expect(registerPushToken).not.toHaveBeenCalled());
    expect(Notifications.requestPermissionsAsync).not.toHaveBeenCalled();
    expect(Notifications.getExpoPushTokenAsync).not.toHaveBeenCalled();
  });

  it('routes when a notification response is received', async () => {
    const response = {
      notification: {
        request: { content: { data: { route: '/view_photochallenge', pinId: 'abc123' } } },
      },
    };

    const { __mocks__: { responseListeners } } = Notifications;

    render(<TestHarness user={{ uid: 'user-3' }} />);

    await waitFor(() => {
      expect(responseListeners.length).toBeGreaterThan(0);
    });

    responseListeners.forEach((cb) => cb(response));

    await waitFor(() =>
      expect(testingRouter.push).toHaveBeenCalledWith({
        pathname: '/view_photochallenge',
        params: { pinId: 'abc123' },
      })
    );

    expect(logNotificationEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'opened',
      route: '/view_photochallenge',
      uid: 'user-3',
    }));
  });

  it('routes directly to challenge photo detail when pinId and photoId are provided', async () => {
    const response = {
      notification: {
        request: {
          content: {
            data: {
              route: '/view_photochallenge',
              pinId: 'pin-abc',
              photoId: 'photo-xyz',
            },
          },
        },
      },
    };

    const { __mocks__: { responseListeners } } = Notifications;

    render(<TestHarness user={{ uid: 'user-3' }} />);

    await waitFor(() => {
      expect(responseListeners.length).toBeGreaterThan(0);
    });

    responseListeners.forEach((cb) => cb(response));

    await waitFor(() =>
      expect(testingRouter.push).toHaveBeenCalledWith({
        pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
        params: { pinId: 'pin-abc', photoId: 'photo-xyz' },
      })
    );
  });


  it('routes to a public user profile when a uid is provided', async () => {
    const response = {
      notification: {
        request: { content: { data: { route: '/user_profile/[uid]', uid: 'user-42' } } },
      },
    };

    const { __mocks__: { responseListeners } } = Notifications;

    render(<TestHarness user={{ uid: 'user-3' }} />);

    await waitFor(() => {
      expect(responseListeners.length).toBeGreaterThan(0);
    });

    responseListeners.forEach((cb) => cb(response));

    await waitFor(() =>
      expect(testingRouter.push).toHaveBeenCalledWith({
        pathname: '/user_profile/[uid]',
        params: { uid: 'user-42' },
      })
    );

    expect(logNotificationEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'opened',
      route: '/user_profile/[uid]',
      uid: 'user-3',
    }));
  });

  it('opens the Daily segment from a daily quest push', async () => {
    const response = {
      notification: {
        request: { content: { data: { route: '/(tabs)/active_challenges', scope: 'daily', challengeId: 'c1' } } },
      },
    };

    const { __mocks__: { responseListeners } } = Notifications;

    render(<TestHarness user={{ uid: 'user-3' }} />);

    await waitFor(() => {
      expect(responseListeners.length).toBeGreaterThan(0);
    });

    responseListeners.forEach((cb) => cb(response));

    await waitFor(() =>
      expect(testingRouter.push).toHaveBeenCalledWith({
        pathname: '/(tabs)/active_challenges',
        params: { challengeId: 'c1', scope: 'daily' },
      })
    );

    expect(logNotificationEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'opened',
      route: '/(tabs)/active_challenges',
      uid: 'user-3',
    }));
  });

  it('handles cold-start notification by routing once navigation is ready', async () => {
    const response = {
      notification: {
        request: { content: { data: { route: '/(tabs)/vote' } } },
      },
    };

    Notifications.getLastNotificationResponseAsync.mockResolvedValueOnce(response);

    render(<TestHarness user={{ uid: 'user-4' }} />);

    await waitFor(() =>
      expect(testingRouter.push).toHaveBeenCalledWith({
        pathname: '/(tabs)/vote',
        params: {},
      })
    );

    expect(logNotificationEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'opened',
      route: '/(tabs)/vote',
      uid: 'user-4',
    }));
  });

  it('handles cold-start challenge photo notification by routing directly to photo detail', async () => {
    const response = {
      notification: {
        request: {
          content: {
            data: {
              route: '/view_photochallenge',
              pinId: 'pin-cold',
              photoId: 'photo-cold',
            },
          },
        },
      },
    };

    Notifications.getLastNotificationResponseAsync.mockResolvedValueOnce(response);

    render(<TestHarness user={{ uid: 'user-4' }} />);

    await waitFor(() =>
      expect(testingRouter.push).toHaveBeenCalledWith({
        pathname: '/view_photochallenge/[pinId]/view_photo/[photoId]',
        params: { pinId: 'pin-cold', photoId: 'photo-cold' },
      })
    );
  });

  it('logs a received event when a foreground notification arrives', async () => {
    const notification = {
      request: { content: { data: { route: '/enter_message', notificationId: 'n-1' } } },
    };

    const { __mocks__: { receivedListeners } } = Notifications;

    render(<TestHarness user={{ uid: 'user-5' }} />);

    await waitFor(() => expect(receivedListeners.length).toBeGreaterThan(0));

    receivedListeners.forEach((cb) => cb(notification));

    expect(logNotificationEvent).toHaveBeenCalledWith(expect.objectContaining({
      event: 'received',
      route: '/enter_message',
      uid: 'user-5',
      notificationId: 'n-1',
    }));
  });
});
