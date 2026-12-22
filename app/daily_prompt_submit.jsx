import { useCallback, useState } from 'react';
import { Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCameraPermission } from 'react-native-vision-camera';

import CameraPermissionGate from '@/components/camera/CameraPermissionGate';
import CaptureReview from '@/components/camera/CaptureReview';
import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { success as hapticSuccess } from '@/lib/haptics';
import { goBackOrHome } from '@/lib/navigation';
import { enqueueDailySubmitUpload, waitForUploadQueueItem } from '@/lib/uploadQueue';

export default function DailyPromptSubmitScreen() {
  const { challengeId, prompt, voteChallengeId, votePrompt } = useLocalSearchParams();
  const router = useRouter();
  const { hasPermission, requestPermission } = useCameraPermission();
  const [uri, setUri] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handlePhotoCaptured = useCallback((photoUri) => setUri(photoUri), []);

  const handleSubmit = useCallback(async () => {
    if (!uri || submitting || !challengeId) return;
    setSubmitting(true);
    try {
      const queuedItem = await enqueueDailySubmitUpload({
        sourceUri: uri,
        challengeId: String(challengeId),
      });
      hapticSuccess();
      // Fire-and-forget: the queue survives connection loss and retries as this same
      // submission on reconnect, so we navigate away immediately (see lib/uploadQueue.js).
      void waitForUploadQueueItem(queuedItem.id).catch((error) => {
        console.warn('Daily prompt submission failed after queueing', error);
      });
      if (voteChallengeId) {
        // Submitting unlocks yesterday's vote, so drop the user straight into it.
        router.replace({
          pathname: '/daily_prompt_vote',
          params: { challengeId: String(voteChallengeId), prompt: String(votePrompt || '') },
        });
      } else {
        // Back (not replace) so the quests tab keeps its Daily scope instead of remounting on Explore.
        goBackOrHome(router);
      }
    } catch (error) {
      console.error('Failed to queue daily prompt submission', error);
      Alert.alert('Submission failed', 'Unable to submit this photo right now. Please try again.');
      setSubmitting(false);
    }
  }, [challengeId, router, submitting, uri, voteChallengeId, votePrompt]);

  if (!hasPermission) {
    return <CameraPermissionGate onRequest={requestPermission} />;
  }

  if (!uri) {
    return (
      <ChallengeCameraStage
        promptText={String(prompt || '')}
        onPhotoCaptured={handlePhotoCaptured}
        disabled={submitting}
        onClose={() => goBackOrHome(router)}
      />
    );
  }

  return (
    <CaptureReview
      uri={uri}
      onDiscard={() => setUri(null)}
      discardLabel="Retake photo"
      caption={String(prompt || '')}
      actionLabel="Submit"
      onAction={handleSubmit}
      loading={submitting}
    />
  );
}
