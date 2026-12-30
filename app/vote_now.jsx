import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import DuelDeck from '@/components/vote/DuelDeck';
import { useOnboarding } from '@/hooks/useOnboarding';
import { usePalette } from '@/hooks/usePalette';
import { COPY, trackGuide } from '@/lib/firstQuest/guide';
import { consumePostUploadPair, peekPostUploadPair } from '@/lib/postUploadDuels';
import { enqueuePostUploadVote } from '@/lib/uploadQueue';
import { holdRewardPopups } from '@/lib/voteWallet';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Lets the deck's commit animation finish before the modal closes.
const CLOSE_DELAY_MS = 300;

// Post-upload vote: one pair, shown instantly, no way out but to pick.
export default function VoteNowScreen() {
  const router = useRouter();
  const { pinId } = useLocalSearchParams();
  const [pair] = useState(() => peekPostUploadPair(pinId));
  const votedRef = useRef(false);
  const { phase, guideStep, setGuideStep } = useOnboarding();
  const isGuided = phase === 'guide' && guideStep === 'vote'; // a new user's first vote ever: say what it does
  const insets = useSafeAreaInsets();
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

  // Reward pop-ups (achievements too) wait until this modal is gone.
  useEffect(() => holdRewardPopups(), []);

  useEffect(() => {
    if (!pair) router.back();
  }, [pair, router]);

  useEffect(() => {
    if (!isGuided) return;
    if (pair) trackGuide('vote_viewed');
    else setGuideStep('page');
  }, [isGuided, pair, setGuideStep]);

  const handleVote = useCallback(
    (winnerIndex, photos) => {
      if (votedRef.current || !pair) return;
      const winner = photos?.[winnerIndex];
      const loser = photos?.[winnerIndex === 0 ? 1 : 0];
      if (!winner?._id || !loser?._id) return;
      votedRef.current = true;
      consumePostUploadPair(pair);
      Promise.resolve(
        enqueuePostUploadVote({
          token: pair.voteToken,
          winnerPhotoId: String(winner._id),
          loserPhotoId: String(loser._id),
        })
      ).catch((error) => console.warn('Failed to enqueue post-upload vote', error));
      if (isGuided) trackGuide('voted');
      globalThis.setTimeout(() => {
        if (isGuided) setGuideStep('page');
        router.back();
      }, CLOSE_DELAY_MS);
    },
    [isGuided, pair, router, setGuideStep]
  );

  if (!pair) return <View style={styles.root} />;

  return (
    <View style={[styles.root, { paddingTop: insets.top, paddingBottom: insets.bottom + space.s4 }]}>
      {isGuided ? (
        <View style={styles.guide} testID="first-quest-vote-hint">
          <Text accessibilityRole="header" style={[type.displayM, styles.centered, styles.guideTitle]}>{COPY.vote}</Text>
          <Text style={[type.body, styles.centered, { color: colors.textMuted }]}>{COPY.voteHint}</Text>
        </View>
      ) : <Text style={[type.title, styles.header]}>Pick the better shot</Text>}
      <DuelDeck pair={pair.photos} onVote={handleVote} holdResult />
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.canvas },
    guide: { gap: space.s2, paddingHorizontal: space.s6, paddingVertical: space.s4 },
    guideTitle: { maxWidth: 280, alignSelf: 'center' }, // two even lines
    centered: { color: colors.text, textAlign: 'center' },
    header: { color: colors.text, textAlign: 'center', paddingVertical: space.s4 },
  });
}
