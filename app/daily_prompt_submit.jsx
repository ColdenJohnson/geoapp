import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCameraPermission } from 'react-native-vision-camera';

import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { CTAButton } from '@/components/ui/Buttons';
import { usePalette } from '@/hooks/usePalette';
import { goBackOrHome } from '@/lib/navigation';
import { enqueueDailySubmitUpload, waitForUploadQueueItem } from '@/lib/uploadQueue';
import { spacing, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

export default function DailyPromptSubmitScreen() {
  const { challengeId, prompt, voteChallengeId, votePrompt } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { hasPermission, requestPermission } = useCameraPermission();
  const [uri, setUri] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handlePhotoCaptured = useCallback((photoUri) => setUri(photoUri), []);

  const handleSubmit = useCallback(async () => {
    if (!uri || submitting || !challengeId) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    setSubmitting(true);
    try {
      const queuedItem = await enqueueDailySubmitUpload({
        sourceUri: uri,
        challengeId: String(challengeId),
      });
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
    return (
      <SafeAreaView style={styles.safe}>
        <View style={styles.permissionState}>
          <MaterialIcons name="camera-alt" size={40} color={colors.textMuted} />
          <Text style={styles.permissionTitle}>Camera access needed</Text>
          <CTAButton title="Grant Access" onPress={requestPermission} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <Pressable onPress={() => goBackOrHome(router)} style={styles.backButton} hitSlop={10}>
        <MaterialIcons name="arrow-back" size={20} color={colors.text} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      {uri ? (
        <View style={styles.previewStage}>
          <Image source={{ uri }} style={styles.previewImage} contentFit="cover" />
          <Text style={styles.promptText} numberOfLines={3}>"{prompt}"</Text>
          <View style={styles.previewActions}>
            <Pressable
              style={({ pressed }) => [styles.retakeButton, pressed && styles.pressed]}
              onPress={() => setUri(null)}
              disabled={submitting}
            >
              <Text style={styles.retakeText}>Retake</Text>
            </Pressable>
            <CTAButton
              title="Submit"
              onPress={handleSubmit}
              loading={submitting}
              style={styles.submitButton}
            />
          </View>
        </View>
      ) : (
        <ChallengeCameraStage
          promptText={String(prompt || '')}
          helperText=""
          onPhotoCaptured={handlePhotoCaptured}
          disabled={submitting}
        />
      )}
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    backButton: {
      position: 'absolute',
      top: spacing.xl,
      left: spacing.md,
      zIndex: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.pill,
      backgroundColor: 'rgba(0,0,0,0.4)',
    },
    backText: { ...textStyles.bodySmallStrong, color: '#FFFFFF' },
    permissionState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
    permissionTitle: { ...textStyles.title, color: colors.text, textAlign: 'center' },
    previewStage: { flex: 1, padding: spacing.lg, paddingTop: spacing['4xl'], gap: spacing.md },
    previewImage: { flex: 1, borderRadius: radii.lg, backgroundColor: colors.surface },
    promptText: { ...textStyles.title, color: colors.text, fontStyle: 'italic', textAlign: 'center' },
    previewActions: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
    retakeButton: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: spacing.md,
      borderRadius: radii.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    retakeText: { ...textStyles.bodyStrong, color: colors.text },
    submitButton: { flex: 2 },
    pressed: { opacity: 0.7 },
  });
}
