import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { MaterialIcons } from '@expo/vector-icons';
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
import * as haptics from '@/lib/haptics';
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
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export { showVoteReward };

const WARM_DELAY_MS = 3000;
const AUTO_DISMISS_MS = 2800;
const FEATURED_DISMISS_MS = 5000; // a sentence and the prompt, not just "+1"

export function describeVoteReward(reward) {
  // Several rewards from one photo (see showVoteReward): one line each.
  if (reward?.parts) return [...new Set(reward.parts.map(describeVoteReward).filter(Boolean))].join('\n');
  const handle = reward?.friend?.handle ? `@${reward.friend.handle}` : null;
  if (reward?.source === 'challenge_sender') {
    return handle ? `${handle} completed your challenge` : 'Challenge completed';
  }
  if (reward?.source === 'challenge_completed') {
    return handle ? `Challenge from ${handle} done` : 'Challenge done';
  }
  if (reward?.source === 'daily_prompt') return 'Daily prompt';
  if (reward?.source === 'first_upload') return 'First photo in this quest';
  if (reward?.source === 'daily_featured') return reward.prompt || null;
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
  // The user's suggested daily quest went live (lib/dailyPrompt.js): no votes involved.
  const featured = reward.source === 'daily_featured';

  useEffect(() => {
    haptics.success();
    opacity.value = withTiming(1, { duration: 160 });
    scale.value = withSpring(1, { damping: 12, stiffness: 180 });
    plusY.value = withDelay(120, withSpring(0, { damping: 10, stiffness: 160 }));
    plusScale.value = withDelay(
      120,
      featured
        ? withTiming(1, { duration: 180 }) // the bounce would push a whole sentence past the card
        : withSequence(withSpring(1.25, { damping: 6, stiffness: 220 }), withTiming(1, { duration: 180, easing: Easing.out(Easing.quad) }))
    );
    const timer = globalThis.setTimeout(dismissActiveVoteReward, featured ? FEATURED_DISMISS_MS : AUTO_DISMISS_MS);
    return () => globalThis.clearTimeout(timer);
  }, [featured, opacity, plusScale, plusY, scale]);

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
            <MaterialIcons name={featured ? 'star' : 'how-to-vote'} size={30} color={colors.accentTextOn} />
          )}
        </View>
        <Animated.Text style={[styles.plus, featured && styles.headline, plusStyle]}>
          {featured ? 'Your daily quest was featured' : `+${amount} vote${amount === 1 ? '' : 's'}`}
        </Animated.Text>
        {label ? (
          <Text style={styles.label} numberOfLines={3}>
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
      backgroundColor: colors.scrim,
      zIndex: 1000,
    },
    card: {
      minWidth: 220,
      maxWidth: 300,
      alignItems: 'center',
      paddingVertical: space.s6,
      paddingHorizontal: space.s6,
      borderRadius: radii.card,
      backgroundColor: colors.surface,
      gap: space.s2,
    },
    iconWrap: {
      width: 64,
      height: 64,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
      overflow: 'hidden',
      marginBottom: space.s1,
    },
    avatar: { width: 64, height: 64 },
    plus: { ...type.displayL, color: colors.text },
    headline: { ...type.displayM, textAlign: 'center' },
    label: { ...type.meta, color: colors.textMuted, textAlign: 'center' },
  });
}
