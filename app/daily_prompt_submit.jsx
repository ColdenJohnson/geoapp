import { useCallback, useMemo, useState } from 'react';
import { Alert, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { FontAwesome6, MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCameraPermission } from 'react-native-vision-camera';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { CTAButton } from '@/components/ui/Buttons';
import { usePalette } from '@/hooks/usePalette';
import { goBackOrHome } from '@/lib/navigation';
import { enqueueDailySubmitUpload, waitForUploadQueueItem } from '@/lib/uploadQueue';
import { spacing, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

// Layout mirrors app/upload.jsx (adding a photo to an existing quest) so both capture flows match.
const PHOTO_ASPECT_RATIO = 3 / 4;
const EXTRA_BOTTOM_BUFFER = spacing.md;
const BACK_BUTTON_HEIGHT = 20 + spacing.xs * 2;

export default function DailyPromptSubmitScreen() {
  const { challengeId, prompt, voteChallengeId, votePrompt } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const insets = useSafeAreaInsets();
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

  const backButtonClearance = insets.top + spacing.sm + BACK_BUTTON_HEIGHT;

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => goBackOrHome(router)}
        style={[styles.backButton, { top: insets.top + spacing.sm }]}
        hitSlop={10}
      >
        <MaterialIcons name="arrow-back" size={20} color={colors.text} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>
      <View
        style={[
          styles.content,
          {
            paddingTop: backButtonClearance,
            paddingBottom: spacing.sm + insets.bottom + EXTRA_BOTTOM_BUFFER,
          },
        ]}
      >
        {uri ? (
          <View>
            <View style={styles.card}>
              <Image source={{ uri }} style={styles.photo} contentFit="cover" />
              <View style={[StyleSheet.absoluteFillObject, styles.cardOverlay]} pointerEvents="none" />
              <Pressable
                style={styles.closeButton}
                onPress={() => setUri(null)}
                disabled={submitting}
                hitSlop={12}
                accessibilityLabel="Retake photo"
              >
                <FontAwesome6 name="xmark" size={18} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={styles.actions}>
              <Pressable
                onPress={handleSubmit}
                disabled={submitting}
                style={({ pressed }) => [
                  styles.createAction,
                  pressed && { opacity: 0.7 },
                  submitting && { opacity: 0.5 },
                ]}
              >
                <Text style={styles.createText}>{submitting ? 'SUBMITTING...' : 'SUBMIT>'}</Text>
              </Pressable>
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
      </View>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    container: { flex: 1, backgroundColor: colors.surface },
    backButton: {
      position: 'absolute',
      left: spacing.md,
      zIndex: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.xs,
      paddingRight: spacing.sm,
      paddingLeft: spacing.xs,
    },
    backText: { ...textStyles.navLabel, color: colors.text },
    permissionState: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg },
    permissionTitle: { ...textStyles.title, color: colors.text, textAlign: 'center' },
    content: { flex: 1, padding: spacing.sm, justifyContent: 'center', gap: spacing.lg },
    card: {
      width: '100%',
      maxWidth: 520,
      aspectRatio: PHOTO_ASPECT_RATIO,
      borderRadius: radii.lg,
      overflow: 'hidden',
      backgroundColor: colors.bg,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 18 },
      shadowRadius: 30,
      shadowOpacity: 0.18,
      elevation: 14,
      borderWidth: 1,
      borderColor: colors.barBorder,
    },
    photo: { ...StyleSheet.absoluteFillObject },
    cardOverlay: { backgroundColor: 'rgba(12,7,3,0.1)' },
    closeButton: {
      position: 'absolute',
      top: spacing.md,
      right: spacing.md,
      width: 34,
      height: 34,
      borderRadius: 12,
      backgroundColor: 'rgba(12,7,3,0.48)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    actions: { width: '100%', flexDirection: 'row', marginTop: spacing.sm },
    createAction: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 0 },
    createText: { ...textStyles.accentAction, color: colors.primary },
  });
}
