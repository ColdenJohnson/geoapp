// app/enter_message.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Keyboard, StyleSheet, TextInput } from 'react-native';
import { useCameraPermission } from 'react-native-vision-camera';
import { useRouter } from 'expo-router';

import CameraPermissionGate from '@/components/camera/CameraPermissionGate';
import CaptureReview from '@/components/camera/CaptureReview';
import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';

import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { success as hapticSuccess } from '@/lib/haptics';
import { goBackOrHome } from '@/lib/navigation';
import { type } from '@/theme/typography';

import { resolveMessage, resolveUpload } from '../lib/promiseStore';
import { enqueueNewChallengeUpload } from '@/lib/uploadQueue';
import {
  captureFileExists,
  markDraftClosed,
  markDraftOpen,
  removeCaptureDraft,
  saveCaptureDraft,
} from '@/lib/captureDrafts';

const MAX_LEN = 50;

export default function EnterMessageScreen({ initialUri = null }) {
  const [message, setMessage] = useState('');
  const [uri, setUri] = useState(initialUri);
  const [draftId, setDraftId] = useState(null);
  const [uploading, setUploading] = useState(false);
  const router = useRouter();
  const { hasPermission, requestPermission } = useCameraPermission();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const isAtMaxLength = message.length >= MAX_LEN;
  const hasMessage = message.trim().length > 0;
  const isMounted = useRef(true);
  const didSubmitUpload = useRef(false);

  useEffect(() => () => {
    isMounted.current = false;
    if (!didSubmitUpload.current) {
      resolveMessage('');
      resolveUpload(null);
    }
  }, []);

  const handleUpload = async () => {
    if (!uri || uploading) return;
    const trimmed = message.trim();
    if (!trimmed) return;
    if (!(await captureFileExists(uri))) {
      Alert.alert('Photo missing', 'This photo is no longer available. Please take it again.');
      handleDiscardPhoto();
      return;
    }
    setUploading(true);
    try {
      const queuedItem = await enqueueNewChallengeUpload({
        sourceUri: uri,
        message: trimmed,
      });
      hapticSuccess();
      // The queue holds its own copy now.
      if (draftId) void removeCaptureDraft(draftId);
      didSubmitUpload.current = true;
      resolveMessage(trimmed);
      resolveUpload({ queued: true, queueId: queuedItem.id });
      // No pinId until the upload lands, so this returns to the previous screen instead of the quest.
      goBackOrHome(router);
      // New quest: no photos to compare yet, so the vote uses a generic pair.
      router.push('/vote_now');
    } catch (error) {
      console.error('Error queueing challenge photo', error);
      resolveUpload(null);
      Alert.alert('Upload failed', 'Unable to queue this challenge right now. Please try again.');
    } finally {
      if (isMounted.current) {
        setUploading(false);
      }
    }
  };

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

  if (!uri) {
    return (
      <ChallengeCameraStage
        onPhotoCaptured={handlePhotoCaptured}
        disabled={uploading}
        onClose={() => goBackOrHome(router)}
      />
    );
  }

  return (
    <CaptureReview
      compact
      uri={uri}
      onDiscard={handleDiscardPhoto}
      discardTestID="enter-message-discard"
      actionLabel="Create"
      onAction={handleUpload}
      actionDisabled={!hasMessage}
      loading={uploading}
    >
      <TextInput
        value={message}
        onChangeText={setMessage}
        placeholder="Name your quest"
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.accent}
        maxLength={MAX_LEN}
        returnKeyType="done"
        blurOnSubmit
        onSubmitEditing={Keyboard.dismiss}
        autoFocus
        style={[styles.input, isAtMaxLength && styles.inputMaxed]}
        textAlignVertical="top"
        multiline
      />
    </CaptureReview>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    input: {
      width: '100%',
      minHeight: 56,
      ...type.bodyStrong,
      fontSize: 18,
      backgroundColor: colors.surface,
      borderRadius: radii.group,
      padding: space.s4,
      color: colors.text,
    },
    inputMaxed: { color: colors.danger },
  });
}
