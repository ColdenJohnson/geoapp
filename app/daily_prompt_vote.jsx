import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { CTAButton } from '@/components/ui/Buttons';
import { usePalette } from '@/hooks/usePalette';
import { loadDailyVoteOptions, peekDailyVoteOptions } from '@/lib/dailyVoteCache';
import { goBackOrHome } from '@/lib/navigation';
import { enqueueDailyVote, waitForUploadQueueItem } from '@/lib/uploadQueue';
import { spacing, radii } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const DOUBLE_TAP_WINDOW_MS = 300;

export default function DailyPromptVoteScreen() {
  const { challengeId, prompt: promptParam } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  // Prefetched on app open (lib/dailyVoteCache), so this usually renders the options immediately.
  const cached = peekDailyVoteOptions(challengeId);
  const [loading, setLoading] = useState(!cached);
  const [options, setOptions] = useState(Array.isArray(cached?.options) ? cached.options : []);
  const [prompt, setPrompt] = useState(cached?.prompt || String(promptParam || ''));
  const [alreadyVoted, setAlreadyVoted] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const lastTapRef = useRef({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await loadDailyVoteOptions(challengeId);
      if (cancelled) return;
      setOptions(Array.isArray(result?.options) ? result.options : []);
      if (result?.prompt) setPrompt(result.prompt);
      setAlreadyVoted(!!result?.alreadyVoted);
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [challengeId]);

  const handleVote = useCallback((submissionId) => {
    if (selectedId || alreadyVoted) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setSelectedId(submissionId);
    const shownIds = options.map((o) => o._id);
    enqueueDailyVote({
      challengeId: String(challengeId),
      submissionId,
      shownSubmissionIds: shownIds,
    }).then((queuedItem) => {
      void waitForUploadQueueItem(queuedItem.id).catch((error) => {
        console.warn('Daily prompt vote failed after queueing', error);
      });
    }).catch((error) => {
      console.error('Failed to queue daily prompt vote', error);
    });
    globalThis.setTimeout(() => {
      goBackOrHome(router);
    }, 700);
  }, [alreadyVoted, challengeId, options, router, selectedId]);

  const handlePress = useCallback((submissionId) => {
    const now = Date.now();
    const last = lastTapRef.current[submissionId] || 0;
    lastTapRef.current[submissionId] = now;
    if (now - last < DOUBLE_TAP_WINDOW_MS) {
      handleVote(submissionId);
    }
  }, [handleVote]);

  return (
    <SafeAreaView style={styles.safe}>
      <Pressable onPress={() => goBackOrHome(router)} style={styles.backButton} hitSlop={10}>
        <MaterialIcons name="arrow-back" size={20} color={colors.text} />
        <Text style={styles.backText}>Back</Text>
      </Pressable>

      <Text style={styles.prompt} numberOfLines={3}>"{prompt}"</Text>

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : alreadyVoted ? (
        <View style={styles.centered}>
          <MaterialIcons name="check-circle" size={40} color={colors.success} />
          <Text style={styles.centeredText}>You already voted on this one.</Text>
          <CTAButton title="Back" onPress={() => goBackOrHome(router)} />
        </View>
      ) : options.length === 0 ? (
        <View style={styles.centered}>
          <Text style={styles.centeredText}>No submissions to vote on yet.</Text>
          <CTAButton title="Back" onPress={() => goBackOrHome(router)} />
        </View>
      ) : (
        <>
          <Text style={styles.helper}>Double-tap your favorite</Text>
          <View style={styles.grid}>
            {options.map((option) => (
              <Pressable
                key={option._id}
                style={[styles.tile, selectedId === option._id && styles.tileSelected]}
                onPress={() => handlePress(option._id)}
                disabled={!!selectedId}
              >
                <Image source={{ uri: option.file_url }} style={styles.tileImage} contentFit="cover" />
                {selectedId === option._id ? (
                  <View style={styles.tileSelectedOverlay}>
                    <MaterialIcons name="favorite" size={40} color="#FFFFFF" />
                  </View>
                ) : null}
              </Pressable>
            ))}
          </View>
        </>
      )}
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg, padding: spacing.md, paddingTop: spacing['4xl'] },
    backButton: {
      // In-flow (not absolute) so SafeAreaView keeps it below the status bar / Dynamic Island.
      alignSelf: 'flex-start',
      marginLeft: spacing.md,
      marginTop: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
    },
    backText: { ...textStyles.bodySmallStrong, color: colors.text },
    prompt: { ...textStyles.title, color: colors.text, fontStyle: 'italic', textAlign: 'center', marginTop: spacing.xl },
    helper: { ...textStyles.bodySmall, color: colors.textMuted, textAlign: 'center', marginTop: spacing.xs, marginBottom: spacing.sm },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
    centeredText: { ...textStyles.body, color: colors.textMuted, textAlign: 'center' },
    grid: {
      flex: 1,
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    tile: {
      width: '48.5%',
      aspectRatio: 3 / 4,
      borderRadius: radii.md,
      overflow: 'hidden',
      backgroundColor: colors.surface,
      borderWidth: 2,
      borderColor: 'transparent',
    },
    tileSelected: { borderColor: colors.primary },
    tileImage: { width: '100%', height: '100%' },
    tileSelectedOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0,0,0,0.35)',
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
