import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { VolumeManager } from 'react-native-volume-manager';

// Volume buttons only emit change events, so at max/min volume one direction would do nothing.
// While the camera is visible we park the system volume mid-way and re-center after each press,
// so both buttons keep working; the user's volume is restored when the camera goes away.
export const MID_VOLUME = 0.5;
// Hardware steps are 1/16 (0.0625); anything this close to MID_VOLUME is our own re-center echo...
const SELF_CHANGE_TOLERANCE = 0.02;
// ...but only shortly after we parked: if parking silently fails, a real press can land on MID_VOLUME
// and must still count. Right after a park every event is ignored (the echo can be slow or stepped).
const PARK_SETTLE_MS = 350;
const PARK_ECHO_WINDOW_MS = 1500;
const DEBOUNCE_MS = 450;
const FIRST_PARK_DELAY_MS = 150;

function isAppStateActive(state) {
  return state !== 'background' && state !== 'inactive';
}

// The native HUD is suppressed by a hidden MPVolumeView in the window; showNativeVolumeUI({enabled:true}) removes it.
// The system applies a volume change a beat after setVolume resolves, so re-enabling right after the restore lets
// iOS flash the volume popup (every time the camera closes, incl. right after a shot). Hold the HUD hidden for a
// moment after the restore instead; a camera opening in that window cancels the pending re-enable.
const HUD_REENABLE_DELAY_MS = 1500;
let hudReenableTimer = null;

function holdNativeHud() {
  globalThis.clearTimeout(hudReenableTimer);
  hudReenableTimer = null;
  void VolumeManager.showNativeVolumeUI({ enabled: false });
}

function releaseNativeHudSoon() {
  globalThis.clearTimeout(hudReenableTimer);
  hudReenableTimer = globalThis.setTimeout(() => {
    hudReenableTimer = null;
    void VolumeManager.showNativeVolumeUI({ enabled: true });
  }, HUD_REENABLE_DELAY_MS);
}

// Test hook: drop a pending re-enable so no real timer outlives a test.
export function cancelPendingHudReenable() {
  globalThis.clearTimeout(hudReenableTimer);
  hudReenableTimer = null;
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
    let lastParkAt = 0;

    const park = () => {
      lastParkAt = Date.now();
      return setVolumeQuietly(MID_VOLUME);
    };

    // Subscribe first and park without waiting on getVolume: the native calls run in order, so the
    // read still sees the user's volume, and a slow/failed read can't leave the buttons unparked.
    const subscription = VolumeManager.addVolumeListener((result) => {
      const volume = Number(result?.volume);
      if (!Number.isFinite(volume)) return;
      const now = Date.now();
      const sinceParked = now - lastParkAt;
      if (sinceParked < PARK_SETTLE_MS) return;
      if (sinceParked < PARK_ECHO_WINDOW_MS && Math.abs(volume - MID_VOLUME) < SELF_CHANGE_TOLERANCE) return;

      // Fire first, re-center after, so a hiccup in the volume plumbing can never eat a press.
      if (now - lastTriggerAt >= DEBOUNCE_MS) {
        lastTriggerAt = now;
        onPressRef.current?.();
      }
      void park();
    });

    holdNativeHud();
    Promise.resolve(VolumeManager.getVolume())
      .then((result) => {
        const volume = Number(result?.volume);
        if (!Number.isFinite(volume)) return;
        previousVolume = volume;
        // Unmounted before the read landed: restore now (the HUD stays held until the delayed release below).
        if (cancelled) {
          void setVolumeQuietly(volume).then(releaseNativeHudSoon);
        }
      })
      .catch(() => {});
    // The native hold needs a beat to put the hidden MPVolumeView in the window; parking before that flashes the HUD.
    const firstParkTimer = globalThis.setTimeout(() => { void park(); }, FIRST_PARK_DELAY_MS);

    return () => {
      cancelled = true;
      globalThis.clearTimeout(firstParkTimer);
      subscription?.remove?.();
      if (previousVolume !== null) {
        void setVolumeQuietly(previousVolume);
      }
      releaseNativeHudSoon();
    };
  }, [enabled]);

  return isFocused;
}
