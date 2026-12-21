import { useCallback, useMemo, useSyncExternalStore } from 'react';
import { ActivityIndicator, Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { useRouter } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { voteGlobalDuel } from '@/lib/api';
import { usePalette } from '@/hooks/usePalette';
import DuelDeck from '@/components/vote/DuelDeck';
import { useBottomTabOverflow } from '@/components/ui/TabBarBackground';
import { textStyles } from '@/theme/typography';
import {
  advanceGlobalDuelQueue,
  ensurePreloadedGlobalDuels,
  getCurrentGlobalDuelPair,
  isGlobalDuelPoolRefilling,
  restoreGlobalDuelPair,
  subscribeGlobalDuelPool,
} from '@/lib/globalDuelQueue';
import { getVoteBalance, refreshVoteWallet, setVoteBalance, subscribeVoteWallet } from '@/lib/voteWallet';

function pickFirstNonEmpty(...values) {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

function getVoteSessionTitle(photos) {
  const prompts = Array.from(
    new Set(
      (Array.isArray(photos) ? photos : [])
        .map((photo) => pickFirstNonEmpty(photo?.message, photo?.challenge_prompt, photo?.prompt))
        .filter(Boolean)
    )
  );
  return { top: prompts[0] || null, bottom: prompts[1] || null };
}

export default function GlobalVoteScreen() {
  const router = useRouter();
  const duel = useSyncExternalStore(subscribeGlobalDuelPool, getCurrentGlobalDuelPair);
  const refilling = useSyncExternalStore(subscribeGlobalDuelPool, isGlobalDuelPoolRefilling);
  const balance = useSyncExternalStore(subscribeVoteWallet, getVoteBalance);
  const isScreenFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const bottomTabOverflow = useBottomTabOverflow();
  const voteBottomPadding = Math.max(0, insets.bottom + bottomTabOverflow);

  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const photos = useMemo(() => (Array.isArray(duel?.photos) ? duel.photos : []), [duel]);
  const sessionTitle = useMemo(() => getVoteSessionTitle(photos), [photos]);

  // Top up on focus only (the queue backs off after empty/failed refills); an empty pool shows a
  // manual retry. Advancing past a pair also triggers a refill when the pool runs low.
  useFocusEffect(
    useCallback(() => {
      ensurePreloadedGlobalDuels();
      refreshVoteWallet();
    }, [])
  );

  const chooseByIndex = useCallback(
    async (winnerIndex, pairOverride) => {
      const active = duel;
      const pair = Array.isArray(pairOverride) ? pairOverride : photos;
      const winner = pair?.[winnerIndex];
      const loser = pair?.[winnerIndex === 0 ? 1 : 0];
      if (!active || !winner?._id || !loser?._id) return;

      advanceGlobalDuelQueue();
      if (Number.isFinite(balance)) setVoteBalance(balance - 1);
      // The next pair is already on screen; the vote submits in the background.
      const result = await voteGlobalDuel({
        winnerPhotoId: winner._id,
        loserPhotoId: loser._id,
        voteToken: active.voteToken,
        expiresAt: active.expiresAt,
      });
      if (Number.isFinite(result?.balance)) setVoteBalance(result.balance);
      if (result?.error === 'no_votes') {
        // Not counted: keep the pair for later and show the locked state.
        restoreGlobalDuelPair(active);
      } else if (!result?.success) {
        if (!result?.invalidVoteToken && result?.error !== 'photo_gone') {
          console.warn('Global vote failed', result?.status, result?.error);
        }
        // Not counted: resync the optimistic balance with the server.
        if (!Number.isFinite(result?.balance)) refreshVoteWallet();
      }
    },
    [balance, duel, photos]
  );

  const balanceChip = Number.isFinite(balance) ? (
    <View style={styles.balanceChip} accessibilityLabel={`${balance} votes`}>
      <MaterialIcons name="how-to-vote" size={16} color={colors.primary} />
      <Text style={styles.balanceText}>{balance}</Text>
    </View>
  ) : null;

  let body;
  if (balance === 0) {
    body = (
      <View style={styles.centered} testID="vote-locked">
        <View style={styles.lockBadge}>
          <MaterialIcons name="lock" size={34} color={colors.primary} />
        </View>
        <Text style={styles.lockedText}>Unlock votes by completing quests or challenging friends</Text>
        <View style={styles.lockedActions}>
          <Pressable
            accessibilityLabel="Go to quests"
            style={styles.lockedAction}
            onPress={() => router.navigate('/(tabs)/active_challenges')}
          >
            <MaterialIcons name="local-fire-department" size={26} color={colors.primaryTextOn} />
          </Pressable>
          <Pressable
            accessibilityLabel="Challenge a friend"
            style={styles.lockedAction}
            onPress={() => router.navigate('/(tabs)/friends_tab')}
          >
            <MaterialIcons name="group-add" size={26} color={colors.primaryTextOn} />
          </Pressable>
        </View>
      </View>
    );
  } else if (photos.length < 2) {
    body = (
      <View style={styles.centered}>
        {refilling ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : (
          <Pressable accessibilityLabel="Retry" onPress={() => ensurePreloadedGlobalDuels({ force: true })}>
            <MaterialIcons name="refresh" size={36} color={colors.textMuted} />
          </Pressable>
        )}
      </View>
    );
  } else if (!isScreenFocused) {
    // Keep this DuelDeck unmount guard in place; removing it causes jitter in other parts of the app.
    // Do not remove this code.
    body = null;
  } else {
    body = (
      <View style={styles.voteStage}>
        <View style={styles.deckStage}>
          <DuelDeck
            pair={photos}
            renderId={duel?.pairKey}
            voteToken={duel?.voteToken}
            onVote={chooseByIndex}
            deckStyle={styles.deckArea}
            renderMeta={(photo, photoIndex) => (
              <View style={[styles.meta, photoIndex === 1 && styles.metaRight]}>
                <MaterialIcons name="emoji-events" size={14} color="#FFFFFF" />
                <Text style={styles.metaElo}>
                  {Number.isFinite(photo?.global_elo) ? Math.round(photo.global_elo) : 1000}
                </Text>
              </View>
            )}
          />
        </View>

        <View style={[styles.bottomChrome, { paddingBottom: voteBottomPadding + 16 }]}>
          {sessionTitle.top ? (
            <Text style={styles.sessionTitle} numberOfLines={1}>
              {sessionTitle.top}
            </Text>
          ) : null}
          {sessionTitle.bottom ? (
            <>
              <Text style={styles.sessionVs}>vs</Text>
              <Text style={styles.sessionTitle} numberOfLines={1}>
                {sessionTitle.bottom}
              </Text>
            </>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.topChrome}>{balanceChip}</View>
        {body}
      </View>
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.surface },
    container: {
      flex: 1,
      backgroundColor: colors.surface,
    },
    voteStage: { flex: 1, backgroundColor: colors.surface },
    topChrome: {
      height: 44,
      paddingHorizontal: 16,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'flex-end',
    },
    balanceChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 14,
      backgroundColor: colors.bg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    balanceText: {
      ...textStyles.bodySmallBold,
      color: colors.text,
    },
    deckStage: {
      flex: 1,
      width: '100%',
      backgroundColor: colors.surface,
      justifyContent: 'center',
    },
    centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 32 },
    lockBadge: {
      width: 76,
      height: 76,
      borderRadius: 38,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
    },
    lockedText: {
      ...textStyles.bodyStrong,
      color: colors.text,
      textAlign: 'center',
      lineHeight: 22,
      maxWidth: 260,
    },
    lockedActions: { flexDirection: 'row', gap: 20, marginTop: 4 },
    lockedAction: {
      width: 58,
      height: 58,
      borderRadius: 29,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
    deckArea: {
      flex: 1,
      width: '100%',
      backgroundColor: colors.surface,
    },
    meta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      alignSelf: 'flex-start',
    },
    metaRight: {
      alignSelf: 'flex-end',
    },
    metaElo: {
      ...textStyles.bodySmallBold,
      color: '#FFFFFF',
    },
    sessionTitle: {
      ...textStyles.title,
      color: colors.text,
      textAlign: 'center',
      width: '100%',
      paddingHorizontal: 28,
      letterSpacing: 0.2,
    },
    sessionVs: {
      ...textStyles.bodySmall,
      color: colors.primary,
      textAlign: 'center',
      textTransform: 'lowercase',
      fontWeight: '400',
      letterSpacing: 0.2,
    },
    bottomChrome: {
      alignItems: 'center',
      paddingTop: 12,
      paddingHorizontal: 16,
      gap: 2,
    },
  });
}
