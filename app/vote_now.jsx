import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';

import DuelDeck from '@/components/vote/DuelDeck';
import { usePalette } from '@/hooks/usePalette';
import { consumePostUploadPair, peekPostUploadPair } from '@/lib/postUploadDuels';
import { enqueuePostUploadVote } from '@/lib/uploadQueue';
import { holdRewardPopups } from '@/lib/voteWallet';
import { textStyles } from '@/theme/typography';

// Matches DuelDeck's winner overlay so the pick registers before the modal fades out.
const CLOSE_DELAY_MS = 380;

function questPrompt(photo) {
  const text = photo?.message || photo?.challenge_prompt || '';
  return typeof text === 'string' ? text.trim() : '';
}

// Post-upload vote: one pair, shown instantly, no way out but to pick.
export default function VoteNowScreen() {
  const router = useRouter();
  const { pinId } = useLocalSearchParams();
  const [pair] = useState(() => peekPostUploadPair(pinId));
  const votedRef = useRef(false);
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Reward pop-ups (achievements too) wait until this modal is gone.
  useEffect(() => holdRewardPopups(), []);

  useEffect(() => {
    if (!pair) router.back();
  }, [pair, router]);

  const handleVote = useCallback(
    (winnerIndex, photos) => {
      if (votedRef.current || !pair) return;
      const winner = photos?.[winnerIndex];
      const loser = photos?.[winnerIndex === 0 ? 1 : 0];
      if (!winner?._id || !loser?._id) return;
      votedRef.current = true;
      consumePostUploadPair(pair);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      Promise.resolve(
        enqueuePostUploadVote({
          token: pair.voteToken,
          winnerPhotoId: String(winner._id),
          loserPhotoId: String(loser._id),
        })
      ).catch((error) => console.warn('Failed to enqueue post-upload vote', error));
      globalThis.setTimeout(() => router.back(), CLOSE_DELAY_MS);
    },
    [pair, router]
  );

  if (!pair) return <View style={styles.root} />;

  // Quest prompts help judge the shots: one line, each under its own side ("Plant vs Skyline").
  const leftPrompt = questPrompt(pair.photos?.[0]);
  const rightPrompt = questPrompt(pair.photos?.[1]);
  const samePrompt = leftPrompt && leftPrompt === rightPrompt;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Text style={styles.header}>Pick the better shot</Text>
      <DuelDeck pair={pair.photos} renderId={pair.pairKey} voteToken={pair.voteToken} onVote={handleVote} />
      {samePrompt ? (
        <Text style={styles.prompt} numberOfLines={1} testID="vote-now-prompt">{leftPrompt}</Text>
      ) : leftPrompt || rightPrompt ? (
        <View style={styles.promptRow} testID="vote-now-prompts">
          <Text style={[styles.prompt, styles.promptLeft]} numberOfLines={1}>{leftPrompt}</Text>
          <Text style={styles.promptVs}>vs</Text>
          <Text style={[styles.prompt, styles.promptRight]} numberOfLines={1}>{rightPrompt}</Text>
        </View>
      ) : null}
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.surface },
    header: {
      ...textStyles.eyebrow,
      color: colors.textMuted,
      textAlign: 'center',
      paddingVertical: 14,
    },
    promptRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
    prompt: {
      ...textStyles.bodySmall,
      color: colors.text,
      fontWeight: '600',
      textAlign: 'center',
      paddingVertical: 14,
      paddingHorizontal: 16,
    },
    promptLeft: { flex: 1, textAlign: 'right', paddingVertical: 0, paddingHorizontal: 0 },
    promptRight: { flex: 1, textAlign: 'left', paddingVertical: 0, paddingHorizontal: 0 },
    promptVs: { ...textStyles.bodySmall, color: colors.primary, marginHorizontal: 10 },
  });
}
