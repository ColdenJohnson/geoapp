import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { useNavigationContainerRef, useRouter } from 'expo-router';

import { logNotificationEvent, registerPushToken } from '@/lib/api';
import { buildNavigationTarget } from '@/lib/notificationTargets';
import { expirePinCaches } from '@/lib/pinChallengeCache';

// Show alerts/sounds/badges when a notification arrives in the foreground.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

function resolveProjectId() {
  return (
    Constants?.expoConfig?.extra?.eas?.projectId ||
    Constants?.expoConfig?.eas?.projectId ||
    Constants?.easConfig?.projectId ||
    null
  );
}

export async function getNotificationPermissionStatus() {
  const permission = await Notifications.getPermissionsAsync();
  return permission?.status || 'undetermined';
}

export async function requestNotificationPermission() {
  const permission = await Notifications.requestPermissionsAsync();
  return permission?.status || 'undetermined';
}

export async function ensurePushRegistration(user) {
  if (!user?.uid) {
    return null;
  }

  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  const { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') {
    console.log('Push notification permission not granted; skipping registration.');
    return null;
  }

  const projectId = resolveProjectId();
  console.log('[push][client] Resolved projectId=', projectId);
  const tokenResult = await Notifications.getExpoPushTokenAsync(
    projectId ? { projectId } : undefined
  );
  const expoPushToken = tokenResult?.data;
  console.log('[push][client] Expo push token=', expoPushToken);
  if (!expoPushToken) {
    return null;
  }

  console.log('[push][client] Posting token to backend /register_push_token');
  await registerPushToken({
    token: expoPushToken,
    platform: Platform.OS,
    timezoneOffsetMinutes: new Date().getTimezoneOffset(),
    uid: user.uid,
  });
  console.log('[push][client] Backend registration complete');
  return expoPushToken;
}

// Survives remounts: a cold-start tap arrives both as an event and as the "last response".
let lastHandledId = null;

// `ready`: signed in and past the splash and sign-up gates, so the screens exist. A tap waits for it.
export function usePushNotifications(user, { ready = true } = {}) {
  const lastRegisteredToken = useRef(null);
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();
  const [pendingResponse, setPendingResponse] = useState(null);
  const userUid = user?.uid ?? null;

  const emitNotificationEvent = useCallback(
    (event, notificationLike) => {
      const data =
        notificationLike?.notification?.request?.content?.data ||
        notificationLike?.request?.content?.data ||
        notificationLike?.data ||
        notificationLike;

      logNotificationEvent({
        notificationId: data?.notificationId || data?.id || null,
        event,
        uid: userUid,
        route: data?.route,
        payload: data,
      });
    },
    [userUid]
  );

  const openNotification = useCallback(
    async (response) => {
      const id = response?.notification?.request?.identifier;
      if (id && id === lastHandledId) return;
      lastHandledId = id;
      // Otherwise the next sign-in or reload would open it again.
      Notifications.clearLastNotificationResponseAsync().catch(() => {});

      emitNotificationEvent('opened', response);
      const navTarget = buildNavigationTarget(
        response?.notification?.request?.content?.data || response?.notification?.request?.content
      );
      if (!navTarget) return;

      try {
        // The push is about something newer than what's cached (up to 12h old).
        if (navTarget.params.pinId) await expirePinCaches(navTarget.params.pinId);
        // `ready` can turn true in the same commit that mounts the navigator; let it register its state first.
        await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
        const current = navigationRef.getCurrentRoute();
        const isOpen = `/${current?.name}` === navTarget.pathname
          && Object.entries(navTarget.params).every(([key, value]) => current.params?.[key] === value);
        if (navTarget.pathname.startsWith('/(tabs)/') && router.canDismiss()) {
          router.dismissTo(navTarget); // push would stack a second tab bar on top
        } else if (isOpen) {
          router.replace(navTarget); // reload it instead of stacking a copy
        } else {
          router.push(navTarget);
        }
        console.log('[push][client] Routed from notification to', navTarget);
      } catch (err) {
        console.log('[push][client] Failed to route from notification', err?.message || err);
      }
    },
    [emitNotificationEvent, navigationRef, router]
  );

  useEffect(() => {
    let cancelled = false;

    async function registerAsync() {
      try {
        if (!user?.uid) {
          lastRegisteredToken.current = null;
          return;
        }
        console.log('[push][client] Starting registration for uid=', user.uid);

        const existingStatus = await getNotificationPermissionStatus();
        if (existingStatus !== 'granted' || cancelled) {
          console.log('Push notification permission not granted; skipping registration.');
          return;
        }
        console.log('[push][client] Permission granted');

        const expoPushToken = await ensurePushRegistration(user);
        if (!expoPushToken || cancelled) return;

        if (lastRegisteredToken.current === expoPushToken) return;
        lastRegisteredToken.current = expoPushToken;
      } catch (err) {
        console.log('Push registration failed', err?.message || err, err?.stack);
      }
    }

    registerAsync();

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  useEffect(() => {
    const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
      console.log('Push notification received in foreground', notification?.request?.content);
      emitNotificationEvent('received', notification);
    });
    return () => receivedSub.remove();
  }, [emitNotificationEvent]);

  useEffect(() => {
    let cancelled = false;
    const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
      console.log('Push notification response', response?.notification?.request?.content?.data);
      setPendingResponse(response);
    });

    Notifications.getLastNotificationResponseAsync()
      .then((lastResponse) => {
        if (!cancelled && lastResponse) {
          setPendingResponse(lastResponse);
        }
      })
      .catch((err) => {
        console.log('[push][client] Failed to read last notification response', err?.message || err);
      });

    return () => {
      responseSub.remove();
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!ready || !userUid || !pendingResponse) return;
    setPendingResponse(null);
    openNotification(pendingResponse);
  }, [openNotification, pendingResponse, ready, userUid]);
}
