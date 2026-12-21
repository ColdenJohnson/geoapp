import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { usePalette } from '@/hooks/usePalette';
import { ensurePreloadedGlobalDuels, hydrateGlobalDuelPool } from '@/lib/globalDuelQueue';
import { ensurePostUploadStash, hydratePostUploadStash } from '@/lib/postUploadDuels';
import {
  dismissActiveVoteReward,
  getActiveVoteReward,
  hydrateVoteWallet,
  refreshVoteWallet,
  showVoteReward,
  subscribeVoteRewards,
} from '@/lib/voteWallet';
import { textStyles } from '@/theme/typography';

export { showVoteReward };

const WARM_DELAY_MS = 3000;
const AUTO_DISMISS_MS = 2800;

export function describeVoteReward(reward) {
  const handle = reward?.friend?.handle ? `@${reward.friend.handle}` : null;
  if (reward?.source === 'challenge_sender') {
    return handle ? `${handle} completed your challenge` : 'Challenge completed';
  }
  if (reward?.source === 'challenge_completed') {
    return handle ? `Challenge from ${handle} done` : 'Challenge done';
  }
  if (reward?.source === 'daily_prompt') return 'Daily prompt';
  return null;
}

function fetchUnseenRewards() {
  refreshVoteWallet().then((rewards) => showVoteReward(rewards, { markSeen: true }));
}

/**
 * Mounted once in the signed-in tree. Hydrates the vote pool, post-upload stash + wallet caches, warms them shortly
 * after startup, pulls unseen rewards on start/foreground, and shows the "+1 vote" celebration.
 */
export default function VoteRewardPopup({ uid }) {
  const reward = useSyncExternalStore(subscribeVoteRewards, getActiveVoteReward);

  useEffect(() => {
    if (!uid) return undefined;
    // Each hydrate also drops the previous account's in-memory state when the uid changes.
    hydrateGlobalDuelPool(uid);
    hydrateVoteWallet(uid);
    hydratePostUploadStash(uid);
    const warmTimer = globalThis.setTimeout(() => {
      ensurePreloadedGlobalDuels();
      ensurePostUploadStash().catch(() => {});
      fetchUnseenRewards();
    }, WARM_DELAY_MS);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchUnseenRewards();
    });
    return () => {
      globalThis.clearTimeout(warmTimer);
      sub.remove();
    };
  }, [uid]);

  if (!reward) return null;
  // Keyed so each reward replays the entrance animation.
  return <RewardCard key={reward.id || JSON.stringify(reward)} reward={reward} />;
}

function RewardCard({ reward }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const scale = useSharedValue(0.6);
  const opacity = useSharedValue(0);
  const plusY = useSharedValue(18);
  const plusScale = useSharedValue(0.4);

  useEffect(() => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    opacity.value = withTiming(1, { duration: 160 });
    scale.value = withSpring(1, { damping: 12, stiffness: 180 });
    plusY.value = withDelay(120, withSpring(0, { damping: 10, stiffness: 160 }));
    plusScale.value = withDelay(
      120,
      withSequence(withSpring(1.25, { damping: 6, stiffness: 220 }), withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) }))
    );
    const timer = globalThis.setTimeout(dismissActiveVoteReward, AUTO_DISMISS_MS);
    return () => globalThis.clearTimeout(timer);
  }, [opacity, plusScale, plusY, scale]);

  const cardStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  const plusStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: plusY.value }, { scale: plusScale.value }],
  }));

  const amount = Number(reward.amount) || 1;
  const label = describeVoteReward(reward);
  const avatar = reward.friend?.photo_url;

  return (
    <Pressable style={styles.backdrop} onPress={dismissActiveVoteReward} testID="vote-reward-popup">
      <Animated.View style={[styles.card, cardStyle]}>
        <View style={styles.iconWrap}>
          {avatar ? (
            <Image source={{ uri: avatar }} style={styles.avatar} cachePolicy="memory-disk" transition={120} />
          ) : (
            <MaterialIcons name="how-to-vote" size={34} color={colors.primaryTextOn} />
          )}
        </View>
        <Animated.Text style={[styles.plus, plusStyle]}>
          {`+${amount} vote${amount === 1 ? '' : 's'}`}
        </Animated.Text>
        {label ? (
          <Text style={styles.label} numberOfLines={2}>
            {label}
          </Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    backdrop: {
      ...StyleSheet.absoluteFillObject,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0, 0, 0, 0.45)',
      zIndex: 1000,
    },
    card: {
      minWidth: 220,
      maxWidth: 300,
      alignItems: 'center',
      paddingVertical: 26,
      paddingHorizontal: 24,
      borderRadius: 28,
      backgroundColor: colors.bg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: colors.border,
      gap: 10,
      shadowColor: '#000',
      shadowOpacity: 0.3,
      shadowRadius: 24,
      shadowOffset: { width: 0, height: 12 },
      elevation: 16,
    },
    iconWrap: {
      width: 68,
      height: 68,
      borderRadius: 34,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
      overflow: 'hidden',
    },
    avatar: { width: 68, height: 68 },
    plus: {
      ...textStyles.accentTitle,
      color: colors.primary,
    },
    label: {
      ...textStyles.bodySmallStrong,
      color: colors.text,
      textAlign: 'center',
    },
  });
}
