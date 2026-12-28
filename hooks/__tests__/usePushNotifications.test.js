import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';

import { usePushNotifications } from '../usePushNotifications';
import { registerPushToken, logNotificationEvent } from '@/lib/api';
import { testingRouter } from '../../jest.setup';

jest.mock('@/lib/api', () => ({
  registerPushToken: jest.fn(),
  logNotificationEvent: jest.fn(),
}));

const TestHarness = ({ user }) => {
  usePushNotifications(user);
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
