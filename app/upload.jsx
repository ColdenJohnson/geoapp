import { useState, useRef, useMemo, useEffect, useContext, useCallback } from 'react'
import { Alert } from "react-native";
import { useCameraPermission } from 'react-native-vision-camera';
import { resolveUpload, resolveUploadSubmit } from '../lib/promiseStore';
import { useRouter, useLocalSearchParams, useNavigation } from 'expo-router';
import { CommonActions } from '@react-navigation/native';
import CameraPermissionGate from '@/components/camera/CameraPermissionGate';
import CaptureReview from '@/components/camera/CaptureReview';
import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { success as hapticSuccess } from '@/lib/haptics';
import { goBackOrHome, buildViewPhotoChallengeRoute } from '@/lib/navigation';
import { AuthContext } from '@/hooks/AuthContext';
import { enqueueAddPhotoUpload, waitForUploadQueueItem } from '@/lib/uploadQueue';
import {
  captureFileExists,
  markDraftClosed,
  markDraftOpen,
  removeCaptureDraft,
  saveCaptureDraft,
} from '@/lib/captureDrafts';
import { isPendingPinId, resolvePinId } from '@/lib/optimisticPins';
import { prefetchPostUploadDuels } from '@/lib/postUploadDuels';

export default function Upload({ initialUri = null }) {
  const [uri, setUri] = useState(initialUri);
  const [draftId, setDraftId] = useState(null);
  const [uploading, setUploading] = useState(false);
  const router = useRouter();
  const navigation = useNavigation();
  const { hasPermission, requestPermission } = useCameraPermission();
  const {
    next,
    prompt,
    uploadRequestId,
    pinId: pinIdParam,
    created_by_handle: createdByHandleParam,
  } = useLocalSearchParams();
  const promptText = useMemo(() => {
    if (typeof prompt === 'string') return prompt.trim();
    if (Array.isArray(prompt) && typeof prompt[0] === 'string') return prompt[0].trim();
    return '';
  }, [prompt]);
  const nextPath = useMemo(() => {
    if (typeof next === 'string') return next.trim();
    if (Array.isArray(next) && typeof next[0] === 'string') return next[0].trim();
    return '';
  }, [next]);
  const pinId = useMemo(() => {
    if (typeof pinIdParam === 'string') return pinIdParam.trim();
    if (Array.isArray(pinIdParam) && typeof pinIdParam[0] === 'string') return pinIdParam[0].trim();
    return '';
  }, [pinIdParam]);

  // Warm the post-upload vote pair for this quest so /vote_now opens instantly.
  useEffect(() => {
    if (pinId && !isPendingPinId(pinId)) prefetchPostUploadDuels(pinId).catch(() => {});
  }, [pinId]);
  const createdByHandle = useMemo(() => {
    if (typeof createdByHandleParam === 'string') return createdByHandleParam.trim();
    if (Array.isArray(createdByHandleParam) && typeof createdByHandleParam[0] === 'string') {
      return createdByHandleParam[0].trim();
    }
    return '';
  }, [createdByHandleParam]);
  const isMounted = useRef(true);
  const didSubmitUpload = useRef(false);
  const { profile, applyUploadResult, celebrateChallengeCompletions } = useContext(AuthContext);

  useEffect(() => () => {
    isMounted.current = false;
    if (!didSubmitUpload.current) {
      // An abandoned capture is kept as a draft (see lib/captureDrafts) rather than deleted.
      if (typeof uploadRequestId === 'string' && uploadRequestId) {
        resolveUpload(null, uploadRequestId);
        resolveUploadSubmit(null, uploadRequestId);
      } else {
        resolveUpload(null);
        resolveUploadSubmit(null);
      }
    }
  }, [uploadRequestId]);

  // For Dev

  // useEffect(() => {
  //   const checkIfEmulator = async () => {
  //     const isEmulator = await DeviceInfo.isEmulator();
  //     if (__DEV__ && Platform.OS === 'ios' && isEmulator) {
  //       console.log("Mocking camera photo for emulator.");
  //       setUri(mockImage); // or local asset
  //     }
  //   };
  //   checkIfEmulator();
  // }, []);

  // async function uploadMockImage() {
  //   try {
  //     const asset = Asset.fromModule(mockImage);
  //     await asset.downloadAsync();
  
  //     const response = await fetch(asset.localUri);
  //     const blob = await response.blob();
  
  //     const ref = storage().ref('images/michael_cornell_sexy.jpeg');
  //     await ref.put(blob);
  
  //     console.log('Upload successful');
  //   } catch (err) {
  //     console.error('Upload failed:', err);
  //   }
  // }
  // For Dev

  // Hooks must run before the permission early-return below.
  const handlePhotoCaptured = useCallback(async (photoUri) => {
    // Persist right away so the photo survives an app kill before it is submitted.
    const draft = await saveCaptureDraft(photoUri).catch((error) => {
      console.warn('Failed to save capture draft', error);
      return null;
    });
    if (!isMounted.current) return;
    setDraftId(draft?.id || null);
    setUri(draft?.uri || photoUri);
  }, []);

  const handleDiscardPhoto = useCallback(() => {
    if (draftId) void removeCaptureDraft(draftId);
    setDraftId(null);
    setUri(null);
  }, [draftId]);

  // The open draft must not be evicted by a capture elsewhere while it's on screen.
  useEffect(() => {
    if (!draftId) return undefined;
    markDraftOpen(draftId);
    return () => markDraftClosed(draftId);
  }, [draftId]);

  if (!hasPermission) {
    return <CameraPermissionGate onRequest={requestPermission} />;
  }

  const handleUpload = async () => {
    if (!uri || uploading) return;
    if (!(await captureFileExists(uri))) {
      Alert.alert('Photo missing', 'This photo is no longer available. Please take it again.');
      handleDiscardPhoto();
      return;
    }
    setUploading(true);
    try {
      const queuedItem = await enqueueAddPhotoUpload({
        sourceUri: uri,
        pinId,
        createdByHandle:
          typeof profile?.handle === 'string' && profile.handle
            ? profile.handle
            : 'you',
        queueId: typeof uploadRequestId === 'string' && uploadRequestId ? uploadRequestId : null,
      });
      hapticSuccess();
      celebrateChallengeCompletions?.(queuedItem?.completedChallengeIds?.length);
      // The queue holds its own copy now.
      if (draftId) void removeCaptureDraft(draftId);
      const queueId = typeof queuedItem?.id === 'string' && queuedItem.id
        ? queuedItem.id
        : typeof uploadRequestId === 'string' && uploadRequestId
          ? uploadRequestId
          : null;

      if (queueId) {
        void waitForUploadQueueItem(queueId)
          .then((result) => {
            void applyUploadResult?.(result);
          })
          .catch((queueError) => {
            console.warn('Failed waiting for queued upload completion', queueError);
          });
      }

      didSubmitUpload.current = true;
      if (typeof uploadRequestId === 'string' && uploadRequestId) {
        resolveUploadSubmit({ submitted: true }, uploadRequestId);
        resolveUpload({ queued: true, queueId: uploadRequestId }, uploadRequestId);
      } else {
        resolveUploadSubmit({ submitted: true });
        resolveUpload({ queued: true });
      }

      if (pinId) {
        // Every join upload ends on the quest with the post-upload vote on top, whatever opened the camera.
        // If that quest is already directly beneath us (opened its Join), pop back to it instead of stacking a
        // second copy, so back from the quest still returns to where the user came from (feed, tab, ...).
        const routes = navigation?.getState?.()?.routes;
        const beneath = Array.isArray(routes) ? routes[routes.length - 2] : null;
        // The quest beneath may still carry a placeholder id that has since resolved, and may be the deep-link route.
        const isQuestRoute = beneath?.name === 'view_photochallenge' || beneath?.name === 'view_photochallenge/[pinId]';
        if (isQuestRoute && resolvePinId(String(beneath.params?.pinId ?? '')) === resolvePinId(pinId)) {
          navigation.dispatch({ ...CommonActions.setParams({ justUploaded: '1' }), source: beneath.key });
          router.back();
        } else {
          router.replace(buildViewPhotoChallengeRoute({
            pinId,
            message: promptText,
            createdByHandle,
            justUploaded: true,
          }));
        }
        router.push({ pathname: '/vote_now', params: { pinId } });
      } else if (nextPath) {
        router.replace(String(nextPath));
      } else {
        goBackOrHome(router);
      }
    } catch (error) {
      console.error('Failed to queue image upload', error);
      if (typeof uploadRequestId === 'string' && uploadRequestId) {
        resolveUpload(null, uploadRequestId);
      } else {
        resolveUpload(null);
      }
      Alert.alert('Upload failed', 'Unable to queue this photo right now. Please try again.');
    } finally {
      if (isMounted.current) {
        setUploading(false);
      }
    }
  };

  if (!uri) {
    return (
      <ChallengeCameraStage
        promptText={promptText}
        onPhotoCaptured={handlePhotoCaptured}
        onClose={() => goBackOrHome(router)}
      />
    );
  }

  return (
    <CaptureReview
      uri={uri}
      onDiscard={handleDiscardPhoto}
      discardTestID="upload-discard"
      caption={promptText}
      actionLabel="Upload"
      onAction={handleUpload}
      loading={uploading}
    />
  );
}
