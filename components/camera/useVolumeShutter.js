import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { VolumeManager } from 'react-native-volume-manager';

// Volume buttons only emit change events, so at max/min volume one direction would do nothing.
// While the camera is visible we park the system volume mid-way and re-center after each press,
// so both buttons keep working; the user's volume is restored when the camera goes away.
export const MID_VOLUME = 0.5;
// Hardware steps are 1/16 (0.0625); anything this close to MID_VOLUME is our own re-center echo.
const SELF_CHANGE_TOLERANCE = 0.02;
const DEBOUNCE_MS = 450;

function isAppStateActive(state) {
  return state !== 'background' && state !== 'inactive';
}

function setVolumeQuietly(value) {
  return Promise.resolve(VolumeManager.setVolume(value, { showUI: false })).catch(() => {});
}

export function useVolumeShutter(onPress) {
  const isFocused = useIsFocused();
  const [appActive, setAppActive] = useState(() => isAppStateActive(AppState.currentState));
  const onPressRef = useRef(onPress);

  useEffect(() => {
    onPressRef.current = onPress;
  }, [onPress]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => setAppActive(isAppStateActive(next)));
    return () => subscription?.remove?.();
  }, []);

  const enabled = isFocused && appActive;

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    let previousVolume = null;
    let lastTriggerAt = 0;

    void VolumeManager.showNativeVolumeUI({ enabled: false });
    Promise.resolve(VolumeManager.getVolume())
      .then((result) => {
        if (cancelled) return;
        previousVolume = Number.isFinite(result?.volume) ? result.volume : null;
        void setVolumeQuietly(MID_VOLUME);
      })
      .catch(() => {});

    const subscription = VolumeManager.addVolumeListener((result) => {
      const volume = Number(result?.volume);
      if (!Number.isFinite(volume) || Math.abs(volume - MID_VOLUME) < SELF_CHANGE_TOLERANCE) {
        return;
      }
      void setVolumeQuietly(MID_VOLUME);
      const now = Date.now();
      if (now - lastTriggerAt < DEBOUNCE_MS) return;
      lastTriggerAt = now;
      onPressRef.current?.();
    });

    return () => {
      cancelled = true;
      subscription?.remove?.();
      if (previousVolume !== null) {
        void setVolumeQuietly(previousVolume);
      }
      void VolumeManager.showNativeVolumeUI({ enabled: true });
    };
  }, [enabled]);

  return isFocused;
}
