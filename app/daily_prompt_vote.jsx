import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';

import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { usePalette } from '@/hooks/usePalette';
import { loadDailyVoteOptions, peekDailyVoteOptions } from '@/lib/dailyVoteCache';
import { goBackOrHome } from '@/lib/navigation';
import { enqueueDailyVote, waitForUploadQueueItem } from '@/lib/uploadQueue';
import { success as hapticSuccess } from '@/lib/haptics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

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
    hapticSuccess();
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
    <View style={styles.safe}>
      <ScreenHeader back safeArea />

      <View style={styles.body}>
        <Text style={styles.prompt} numberOfLines={3}>{prompt}</Text>

        {loading ? (
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={colors.textMuted} />
          </View>
        ) : alreadyVoted ? (
          <View style={styles.centered}>
            <IconSymbol name="checkmark.circle.fill" size={40} color={colors.success} />
            <Text style={styles.centeredText}>You already voted on this one.</Text>
            <PillButton label="Back" variant="secondary" onPress={() => goBackOrHome(router)} />
          </View>
        ) : options.length === 0 ? (
          <View style={styles.centered}>
            <Text style={styles.centeredText}>No submissions to vote on yet.</Text>
            <PillButton label="Back" variant="secondary" onPress={() => goBackOrHome(router)} />
          </View>
        ) : (
          <>
            <Text style={styles.helper}>Double-tap your favorite</Text>
            <View style={styles.grid}>
              {options.map((option) => (
                <PressableScale
                  key={option._id}
                  haptic={null}
                  scaleTo={0.98}
                  style={[styles.tile, selectedId === option._id && styles.tileSelected]}
                  onPress={() => handlePress(option._id)}
                  disabled={!!selectedId}
                >
                  <Image source={{ uri: option.file_url }} style={styles.tileImage} contentFit="cover" />
                  {selectedId === option._id ? (
                    <View style={styles.tileSelectedOverlay}>
                      <IconSymbol name="heart.fill" size={40} color="#FFFFFF" />
                    </View>
                  ) : null}
                </PressableScale>
              ))}
            </View>
          </>
        )}
      </View>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.canvas },
    body: { flex: 1, paddingHorizontal: space.s5, gap: space.s2 },
    prompt: { ...type.displayM, color: colors.text, textAlign: 'center', marginBottom: space.s1 },
    helper: { ...type.meta, color: colors.textMuted, textAlign: 'center', marginBottom: space.s2 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s3, paddingBottom: space.s16 },
    centeredText: { ...type.body, color: colors.textMuted, textAlign: 'center' },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 },
    tile: {
      width: '48.5%',
      aspectRatio: 3 / 4,
      borderRadius: radii.media,
      overflow: 'hidden',
      backgroundColor: colors.surface,
      borderWidth: 3,
      borderColor: 'transparent',
    },
    tileSelected: { borderColor: colors.accent },
    tileImage: { width: '100%', height: '100%' },
    tileSelectedOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: colors.overlay,
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
