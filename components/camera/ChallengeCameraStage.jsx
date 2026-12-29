import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Camera, useCameraDevice, useCameraFormat } from 'react-native-vision-camera';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BlurIconButton, { ON_MEDIA_ICON } from '@/components/camera/BlurIconButton';
import { PHOTO_ASPECT_RATIO } from '@/components/camera/CapturePreview';
import { useVolumeShutter } from '@/components/camera/useVolumeShutter';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { primary as primaryHaptic, tap as tapHaptic } from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// The camera is always dark (like the system camera) so the white shutter ring and on-photo controls
// read in both modes. Everything after the capture goes back to the themed canvas.
const CAMERA_BACKDROP = '#000000';
// Shown while the camera warms up (and in the simulator): a step above the black backdrop.
const CAMERA_PLACEHOLDER = '#1B1B1D';
const ON_MEDIA_SCRIM = 'rgba(0,0,0,0.45)';
const NATIVE_PHOTO_ASPECT_RATIO = 1 / PHOTO_ASPECT_RATIO;

const DEFAULT_LENS = '1x';
const HALF_LENS = '0.5x';
const TIMER_OPTIONS = [0, 3, 10];
const PHOTO_FORMAT_FILTERS = [
  { photoAspectRatio: NATIVE_PHOTO_ASPECT_RATIO },
  { photoResolution: 'max' },
  { videoResolution: 'max' },
];

function clamp(value, min, max) {
  if (!Number.isFinite(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

function ensureFileUri(path) {
  if (typeof path !== 'string' || !path) {
    return null;
  }
  return path.startsWith('file://') ? path : `file://${path}`;
}

function formatTimerLabel(seconds) {
  return seconds === 0 ? 'Off' : `${seconds}s`;
}

export default function ChallengeCameraStage({
  promptText = '',
  hint = null, // shown instead of the prompt
  onPhotoCaptured,
  disabled = false,
  onClose,
  bottomLeft = null,
}) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const cameraRef = useRef(null);
  const preferredBackDevice = useCameraDevice('back', {
    physicalDevices: ['ultra-wide-angle-camera', 'wide-angle-camera'],
  });
  const fallbackBackDevice = useCameraDevice('back');
  const frontDevice = useCameraDevice('front');
  const [cameraPosition, setCameraPosition] = useState('back');
  const [lensPreset, setLensPreset] = useState(DEFAULT_LENS);
  const [flashEnabled, setFlashEnabled] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerExpanded, setIsTimerExpanded] = useState(false);
  const [countdownValue, setCountdownValue] = useState(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState('');

  const backDevice = preferredBackDevice || fallbackBackDevice;
  const activeDevice = cameraPosition === 'back' ? backDevice : frontDevice;
  const cameraFormat = useCameraFormat(activeDevice, PHOTO_FORMAT_FILTERS);

  const supportsHalfZoom = useMemo(() => (
    cameraPosition === 'back' &&
    !!activeDevice &&
    Array.isArray(activeDevice.physicalDevices) &&
    activeDevice.physicalDevices.includes('ultra-wide-angle-camera') &&
    Number(activeDevice.minZoom) < Number(activeDevice.neutralZoom)
  ), [activeDevice, cameraPosition]);

  const zoomValues = useMemo(() => {
    if (!activeDevice) {
      return { half: 1, normal: 1 };
    }

    const minZoom = Number.isFinite(activeDevice.minZoom) ? activeDevice.minZoom : 1;
    const maxZoom = Number.isFinite(activeDevice.maxZoom) ? activeDevice.maxZoom : 1;
    const normalZoom = clamp(
      Number.isFinite(activeDevice.neutralZoom) ? activeDevice.neutralZoom : 1,
      minZoom,
      maxZoom
    );

    return {
      half: clamp(minZoom, minZoom, normalZoom),
      normal: normalZoom,
    };
  }, [activeDevice]);

  const selectedZoom = lensPreset === HALF_LENS && supportsHalfZoom
    ? zoomValues.half
    : zoomValues.normal;
  const currentLensLabel = lensPreset === HALF_LENS && supportsHalfZoom ? HALF_LENS : DEFAULT_LENS;
  

  // ponytail: dev-only stand-in for the iOS simulator, which has no camera, so E2E flows can capture.
  const useDevPhoto = __DEV__ && !activeDevice;
  const shutterDisabled = disabled || isCapturing || countdownValue !== null
    || (!useDevPhoto && (!activeDevice || !isCameraReady));
  const secondaryControlsDisabled = disabled || isCapturing || countdownValue !== null || !activeDevice;

  useEffect(() => {
    setIsCameraReady(false);
    setCameraError('');
  }, [activeDevice?.id]);

  useEffect(() => {
    setLensPreset(DEFAULT_LENS);
  }, [cameraPosition]);

  useEffect(() => {
    if (!supportsHalfZoom && lensPreset === HALF_LENS) {
      setLensPreset(DEFAULT_LENS);
    }
  }, [lensPreset, supportsHalfZoom]);

  useEffect(() => {
    if (!activeDevice?.hasFlash && flashEnabled) {
      setFlashEnabled(false);
    }
  }, [activeDevice?.hasFlash, flashEnabled]);

  const capturePhoto = useCallback(async () => {
    if (useDevPhoto) {
      const asset = Asset.fromModule(require('@/assets/images/sim_capture.jpg'));
      await asset.downloadAsync();
      // Hand out a disposable copy, like a real capture's temp file, since consumers may move it.
      const devUri = `${FileSystem.cacheDirectory}dev-capture-${Date.now()}.jpg`;
      await FileSystem.copyAsync({ from: asset.localUri, to: devUri });
      onPhotoCaptured(devUri);
      return;
    }
    if (!cameraRef.current || !activeDevice || disabled || isCapturing) {
      return;
    }

    setIsCapturing(true);
    setCameraError('');

    try {
      const photo = await cameraRef.current.takePhoto({
        flash: activeDevice.hasFlash && flashEnabled ? 'on' : 'off',
        enableShutterSound: true,
      });
      const uri = ensureFileUri(photo?.path);
      if (uri) {
        onPhotoCaptured(uri);
      }
    } catch (error) {
      console.error('Failed to capture photo', error);
      setCameraError('Could not capture photo. Try again.');
    } finally {
      setIsCapturing(false);
    }
  }, [activeDevice, disabled, flashEnabled, isCapturing, onPhotoCaptured, useDevPhoto]);

  useEffect(() => {
    if (countdownValue === null) {
      return undefined;
    }

    if (countdownValue === 0) {
      setCountdownValue(null);
      primaryHaptic();
      void capturePhoto();
      return undefined;
    }

    const timeoutId = globalThis.setTimeout(() => {
      setCountdownValue((current) => (current === null ? null : current - 1));
    }, 1000);

    return () => globalThis.clearTimeout(timeoutId);
  }, [capturePhoto, countdownValue]);

  const handleShutterPress = useCallback(() => {
    if (shutterDisabled) {
      return;
    }

    if (timerSeconds > 0) {
      tapHaptic();
      setCountdownValue(timerSeconds);
      return;
    }

    // The volume buttons come through here too, so the capture haptic lives here, not on the press.
    primaryHaptic();
    void capturePhoto();
  }, [capturePhoto, shutterDisabled, timerSeconds]);

  const handleFlipPress = useCallback(() => {
    if (secondaryControlsDisabled) {
      return;
    }

    setCameraPosition((current) => (current === 'back' ? 'front' : 'back'));
  }, [secondaryControlsDisabled]);

  const handleLensToggle = useCallback(() => {
    if (secondaryControlsDisabled || !supportsHalfZoom) {
      return;
    }

    setLensPreset((current) => (current === HALF_LENS ? DEFAULT_LENS : HALF_LENS));
  }, [secondaryControlsDisabled, supportsHalfZoom]);

  const cameraStatusText = cameraError || (!activeDevice ? 'Preparing camera...' : null);

  const isFocused = useVolumeShutter(handleShutterPress);

  return (
    <View style={[styles.stage, { paddingTop: insets.top + space.s2, paddingBottom: insets.bottom + space.s3 }]}>
      {isFocused ? <StatusBar style="light" /> : null}

      <View style={styles.cameraContainer}>
        {activeDevice ? (
          <Camera
            ref={cameraRef}
            style={styles.camera}
            device={activeDevice}
            format={cameraFormat}
            isActive={isFocused}
            photo
            // 'preview' ties the photo to the (portrait-locked) preview. The default 'device' follows
            // how the phone is physically held, so a sideways phone produced a landscape photo.
            outputOrientation="preview"
            zoom={selectedZoom}
            enableZoomGesture={false}
            onInitialized={() => setIsCameraReady(true)}
            onError={(error) => {
              console.error('Camera preview error', error);
              setCameraError('Camera unavailable right now.');
            }}
          />
        ) : null}

        {cameraStatusText ? (
          <View style={styles.cameraStatus}>
            <Text style={styles.cameraStatusText}>{cameraStatusText}</Text>
          </View>
        ) : null}

        {countdownValue !== null && countdownValue > 0 ? (
          <View style={styles.countdownOverlay} pointerEvents="none">
            <Text style={styles.countdownText}>{countdownValue}</Text>
          </View>
        ) : null}

        <View style={styles.cameraControlsOverlay} pointerEvents="box-none">
          <View style={styles.topControls}>
            {onClose ? (
              <BlurIconButton name="xmark" onPress={onClose} accessibilityLabel="Close camera" testID="camera-close" />
            ) : <View />}

            <View style={styles.topRight}>
              {isTimerExpanded ? (
                <View style={styles.timerGroup}>
                  {TIMER_OPTIONS.map((option) => {
                    const selected = timerSeconds === option;
                    return (
                      <PressableScale
                        key={option}
                        testID={`camera-timer-${option}`}
                        accessibilityState={{ selected }}
                        onPress={() => {
                          setTimerSeconds(option);
                          setIsTimerExpanded(false);
                        }}
                        disabled={secondaryControlsDisabled}
                        style={[styles.timerOption, selected && styles.timerOptionActive]}
                      >
                        <Text style={[styles.timerOptionText, selected && { color: colors.accent }]}>
                          {formatTimerLabel(option)}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              ) : null}
              <BlurIconButton
                testID="camera-timer-toggle"
                name="timer"
                active={isTimerExpanded || timerSeconds > 0}
                onPress={() => setIsTimerExpanded((current) => !current)}
                disabled={secondaryControlsDisabled}
                accessibilityLabel="Timer"
              />
              <BlurIconButton
                testID="camera-flash-toggle"
                name={flashEnabled ? 'bolt.fill' : 'bolt.slash.fill'}
                active={flashEnabled}
                onPress={() => setFlashEnabled((current) => !current)}
                disabled={secondaryControlsDisabled || !activeDevice?.hasFlash}
                accessibilityLabel="Flash"
              />
            </View>
          </View>

          <PressableScale
            testID="camera-lens-toggle"
            onPress={handleLensToggle}
            disabled={secondaryControlsDisabled || !supportsHalfZoom}
            accessibilityLabel={`Lens ${currentLensLabel}`}
            style={[styles.lensPill, (secondaryControlsDisabled || !supportsHalfZoom) && { opacity: 0.4 }]}
          >
            <Text style={styles.lensText}>{currentLensLabel}</Text>
          </PressableScale>
        </View>
      </View>

      <View style={styles.controls}>
        {hint || (promptText ? (
          <Text style={styles.promptText} numberOfLines={2}>{promptText}</Text>
        ) : null)}
        <View style={styles.shutterRow}>
          <View style={styles.sideSlotLeft}>{bottomLeft}</View>
          <PressableScale
            testID="camera-shutter"
            accessibilityLabel="Take photo"
            onPress={handleShutterPress}
            disabled={shutterDisabled}
            haptic={null}
            scaleTo={0.92}
            style={[styles.shutterRing, shutterDisabled && { opacity: 0.45 }]}
          >
            <View style={styles.shutterCore} />
          </PressableScale>
          <View style={styles.sideSlotRight}>
            <BlurIconButton
              solid
              testID="camera-flip"
              name="arrow.triangle.2.circlepath.camera"
              size={52}
              onPress={handleFlipPress}
              disabled={secondaryControlsDisabled}
              accessibilityLabel="Flip camera"
            />
          </View>
        </View>
      </View>
    </View>
  );
}

const SHUTTER = 84;

const styles = StyleSheet.create({
    stage: { flex: 1, backgroundColor: CAMERA_BACKDROP },
    cameraContainer: {
      aspectRatio: PHOTO_ASPECT_RATIO,
      flexShrink: 1,
      marginHorizontal: space.s2,
      overflow: 'hidden',
      borderRadius: radii.card,
      backgroundColor: CAMERA_PLACEHOLDER,
    },
    camera: { flex: 1 },
    cameraStatus: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space.s6,
    },
    cameraStatusText: { ...type.meta, color: ON_MEDIA_ICON, textAlign: 'center' },
    countdownOverlay: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.24)',
    },
    countdownText: { ...type.displayXL, fontSize: 120, lineHeight: 130, color: ON_MEDIA_ICON },
    cameraControlsOverlay: {
      ...StyleSheet.absoluteFillObject,
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: space.s3,
    },
    topControls: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    topRight: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
    timerGroup: {
      flexDirection: 'row',
      alignItems: 'center',
      height: 44,
      borderRadius: radii.full,
      backgroundColor: ON_MEDIA_SCRIM,
      paddingHorizontal: space.s1,
    },
    timerOption: { minWidth: 44, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s2 },
    timerOptionActive: { backgroundColor: 'rgba(255,255,255,0.14)' },
    timerOptionText: { ...type.label, color: ON_MEDIA_ICON },
    lensPill: {
      height: 34,
      minWidth: 52,
      borderRadius: 17,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: space.s3,
      backgroundColor: ON_MEDIA_SCRIM,
    },
    lensText: { ...type.label, color: ON_MEDIA_ICON },
    controls: { flex: 1, justifyContent: 'center', gap: space.s3, paddingHorizontal: space.s5 },
    promptText: { ...type.title, color: ON_MEDIA_ICON, textAlign: 'center' },
    shutterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    sideSlotLeft: { flex: 1, alignItems: 'flex-start' },
    sideSlotRight: { flex: 1, alignItems: 'flex-end' },
    // White ring with a gap, white core: the classic camera shutter.
    shutterRing: {
      width: SHUTTER,
      height: SHUTTER,
      borderRadius: SHUTTER / 2,
      borderWidth: 4,
      borderColor: ON_MEDIA_ICON,
      alignItems: 'center',
      justifyContent: 'center',
    },
    shutterCore: { width: SHUTTER - 20, height: SHUTTER - 20, borderRadius: (SHUTTER - 20) / 2, backgroundColor: ON_MEDIA_ICON },
});
