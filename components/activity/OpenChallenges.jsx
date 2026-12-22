// components/activity/OpenChallenges.jsx
// Your open friend challenges on the profile (a call to action): newest first, max 5, hidden when none.
// Reads the feed store's pending challenges (the same list as the Friends tab strip), so finishing or
// declining one anywhere removes it here too. Rows: avatar -> sender, middle -> camera, thumb -> quest, x -> decline.
import React, { useCallback } from 'react';
import { Text, View } from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import { SectionLabel } from '@/components/profile/ProfilePhotos';
import Card from '@/components/ui/Card';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { declineQuestChallenge } from '@/lib/api';
import { removePendingChallenge, useFeed } from '@/lib/feedStore';
import { buildViewPhotoChallengeRoute, claimNavigation } from '@/lib/navigation';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export const OPEN_CHALLENGES_MAX = 5;
const THUMB = 52;

export default function OpenChallenges() {
  const router = useRouter();
  const colors = usePalette();
  const { pendingChallenges } = useFeed();
  const challenges = pendingChallenges.slice(0, OPEN_CHALLENGES_MAX);

  const participate = useCallback((challenge) => {
    if (!claimNavigation()) return;
    // Same params as the quest page's Join; the server completes the challenge by pin + recipient.
    router.push({
      pathname: '/upload',
      params: {
        pinId: challenge.pin_id,
        prompt: challenge.prompt || '',
        created_by_handle: '',
        uploadRequestId: `challenge-upload-${challenge.pin_id}-${Date.now()}`,
      },
    });
  }, [router]);

  const decline = useCallback((challenge) => {
    removePendingChallenge(challenge.id);
    declineQuestChallenge(challenge.id).catch((error) => console.warn('Failed to decline challenge', error));
  }, []);

  if (!challenges.length) return null;

  return (
    <View testID="open-challenges">
      <SectionLabel>Challenges</SectionLabel>
      <Card radius="group">
        {challenges.map((ch, index) => {
          const cover = ch.cover_photo?.thumb_url || ch.cover_photo?.file_url;
          return (
            <View key={ch.id}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s3, paddingVertical: space.s3, paddingLeft: space.s4, paddingRight: space.s2 }}>
                <PressableScale
                  onPress={() => router.push(`/user_profile/${ch.sender?.uid}`)}
                  hitSlop={6}
                  accessibilityLabel={`Open ${userHandle(ch.sender)}'s profile`}
                  testID={`open-challenge-sender-${ch.id}`}
                >
                  <Avatar user={ch.sender} size={40} />
                </PressableScale>
                <PressableScale
                  onPress={() => participate(ch)}
                  scaleTo={0.985}
                  style={{ flex: 1, minWidth: 0 }}
                  accessibilityLabel={`Take a photo for: ${ch.prompt || ''}`}
                  testID={`open-challenge-${ch.id}`}
                >
                  <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{userHandle(ch.sender)} challenged you</Text>
                  <Text style={[type.bodyStrong, { color: colors.text }]} numberOfLines={2}>{ch.prompt}</Text>
                </PressableScale>
                <PressableScale
                  onPress={() => router.push(buildViewPhotoChallengeRoute({ pinId: ch.pin_id, message: ch.prompt || '' }))}
                  accessibilityLabel="Open quest"
                  testID={`open-challenge-quest-${ch.id}`}
                >
                  <View style={{ width: THUMB, height: THUMB, borderRadius: radii.media / 2, backgroundColor: colors.chip, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                    {cover ? (
                      <Image source={{ uri: cover }} style={{ width: THUMB, height: THUMB }} contentFit="cover" cachePolicy="memory-disk" recyclingKey={String(ch.id)} />
                    ) : (
                      <IconSymbol name="camera.fill" size={18} color={colors.textMuted} />
                    )}
                  </View>
                </PressableScale>
                <PressableScale
                  onPress={() => decline(ch)}
                  hitSlop={8}
                  style={{ width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }}
                  accessibilityLabel="Decline challenge"
                  testID={`open-challenge-decline-${ch.id}`}
                >
                  <IconSymbol name="xmark" size={12} color={colors.textMuted} weight="bold" />
                </PressableScale>
              </View>
              {index < challenges.length - 1 ? (
                <View style={{ height: 1, backgroundColor: colors.divider, marginLeft: space.s4 + 40 + space.s3 }} />
              ) : null}
            </View>
          );
        })}
      </Card>
    </View>
  );
}
