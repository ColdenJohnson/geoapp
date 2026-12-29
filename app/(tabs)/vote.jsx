import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { ActivityIndicator, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';

import { voteGlobalDuel } from '@/lib/api';
import { usePalette } from '@/hooks/usePalette';
import DuelDeck from '@/components/vote/DuelDeck';
import VoteCountdown from '@/components/vote/VoteCountdown';
import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import { useTabBarInset } from '@/components/ui/tabBarMetrics';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';
import {
  advanceGlobalDuelQueue,
  ensurePreloadedGlobalDuels,
  getCurrentGlobalDuelPair,
  isGlobalDuelPoolRefilling,
  restoreGlobalDuelPair,
  subscribeGlobalDuelPool,
} from '@/lib/globalDuelQueue';
import {
  finishVote,
  getVoteBalance,
  getVoteRefillAt,
  hasNewDailyVotes,
  markDailyVotesSeen,
  refreshVoteWallet,
  startVote,
  subscribeVoteWallet,
} from '@/lib/voteWallet';

const REFILL_RETRY_MS = 15 * 1000;

export default function GlobalVoteScreen() {
  const router = useRouter();
  const duel = useSyncExternalStore(subscribeGlobalDuelPool, getCurrentGlobalDuelPair);
  const refilling = useSyncExternalStore(subscribeGlobalDuelPool, isGlobalDuelPoolRefilling);
  const balance = useSyncExternalStore(subscribeVoteWallet, getVoteBalance);
  const refillAt = useSyncExternalStore(subscribeVoteWallet, getVoteRefillAt);
  const newDailyVotes = useSyncExternalStore(subscribeVoteWallet, hasNewDailyVotes);
  const isScreenFocused = useIsFocused();
  const tabBarInset = useTabBarInset();

  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const photos = useMemo(() => (Array.isArray(duel?.photos) ? duel.photos : []), [duel]);

  // Top up on focus only (the queue backs off after empty/failed refills); an empty pool shows a
  // manual retry. Advancing past a pair also triggers a refill when the pool runs low.
  useFocusEffect(
    useCallback(() => {
      ensurePreloadedGlobalDuels();
      refreshVoteWallet();
    }, [])
  );

  // Opening the tab (or a daily reset while it's open) clears its dot.
  useEffect(() => {
    if (isScreenFocused && newDailyVotes) markDailyVotesSeen();
  }, [isScreenFocused, newDailyVotes]);

  // Pick up new free votes the moment they land; retries while offline.
  useEffect(() => {
    if (!isScreenFocused || !refillAt) return undefined;
    let timer;
    const refresh = () => {
      refreshVoteWallet();
      timer = globalThis.setTimeout(refresh, REFILL_RETRY_MS);
    };
    timer = globalThis.setTimeout(refresh, Math.max(0, refillAt - Date.now()));
    return () => globalThis.clearTimeout(timer);
  }, [isScreenFocused, refillAt]);

  const chooseByIndex = useCallback(
    async (winnerIndex, pairOverride) => {
      const active = duel;
      const pair = Array.isArray(pairOverride) ? pairOverride : photos;
      const winner = pair?.[winnerIndex];
      const loser = pair?.[winnerIndex === 0 ? 1 : 0];
      if (!active || !winner?._id || !loser?._id) return;

      advanceGlobalDuelQueue();
      // The next pair is already on screen; the vote submits in the background.
      startVote();
      const result = await voteGlobalDuel({
        winnerPhotoId: winner._id,
        loserPhotoId: loser._id,
        voteToken: active.voteToken,
        expiresAt: active.expiresAt,
      });
      finishVote(result);
      if (result?.error === 'no_votes') {
        // Not counted: keep the pair for later and show the locked state.
        restoreGlobalDuelPair(active);
      } else if (!result?.success) {
        if (!result?.invalidVoteToken && result?.error !== 'photo_gone') {
          console.warn('Global vote failed', result?.status, result?.error);
        }
      }
    },
    [duel, photos]
  );

  // Top left: the votes left (free + earned), or the countdown once there are none. While the refill time
  // isn't known yet (e.g. the last vote is still being counted) it stays on "0 votes left".
  let votesLeft = null;
  if (balance === 0 && refillAt) {
    votesLeft = <VoteCountdown refillAt={refillAt} />;
  } else if (Number.isFinite(balance)) {
    votesLeft = (
      <View style={styles.chip} testID="votes-left">
        <MaterialIcons name="how-to-vote" size={16} color={colors.text} />
        <Text style={styles.chipText}>{`${balance} vote${balance === 1 ? '' : 's'} left`}</Text>
      </View>
    );
  }

  let body;
  if (balance === 0) {
    body = (
      <View style={[styles.centered, { paddingBottom: tabBarInset }]} testID="vote-locked">
        <View style={styles.lockedCopy}>
          <Text style={[type.displayL, styles.lockedText]}>We don’t do doomscrolling here.</Text>
          <Text style={[type.body, styles.lockedHint]}>Touch some grass. Challenge a friend. Create!</Text>
        </View>
        <PillButton label="Invite a friend" onPress={() => router.push('/friends')} />
      </View>
    );
  } else if (photos.length < 2) {
    body = (
      <View style={styles.centered}>
        {refilling ? (
          <ActivityIndicator size="large" color={colors.textMuted} />
        ) : (
          <IconButton size="lg" accessibilityLabel="Retry" onPress={() => ensurePreloadedGlobalDuels({ force: true })}>
            <MaterialIcons name="refresh" size={26} color={colors.text} />
          </IconButton>
        )}
      </View>
    );
  } else if (!isScreenFocused) {
    // Keep this DuelDeck unmount guard in place; removing it causes jitter in other parts of the app.
    // Do not remove this code.
    body = null;
  } else {
    body = (
      <DuelDeck
        pair={photos}
        onVote={chooseByIndex}
        style={[styles.deck, { paddingBottom: tabBarInset + space.s2 }]}
      />
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          {votesLeft}
        </View>
        {body}
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.canvas },
    container: { flex: 1, backgroundColor: colors.canvas },
    topBar: {
      minHeight: 52,
      paddingHorizontal: space.s4,
      flexDirection: 'row',
      alignItems: 'center',
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      height: 36,
      paddingHorizontal: space.s3,
      borderRadius: radii.full,
      backgroundColor: colors.chip,
    },
    chipText: { ...type.label, color: colors.text },
    deck: { flex: 1 },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s5, paddingHorizontal: space.s8 },
    lockedCopy: { gap: space.s2 },
    lockedText: { color: colors.text, textAlign: 'center' },
    // Wider than the headline, so it stays on one line on a 375pt screen.
    lockedHint: { color: colors.textMuted, textAlign: 'center', marginHorizontal: -space.s4 },
  });
}
