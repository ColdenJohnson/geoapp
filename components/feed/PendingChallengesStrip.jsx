import { memo, useMemo } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import Avatar from '@/components/friends/Avatar';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const CARD_WIDTH = 124;
const CARD_HEIGHT = Math.round((CARD_WIDTH * 4) / 3);

// Friend challenges waiting on you: cover photo tiles with the sender, the prompt and a round accent shutter
// (the one primary action of the tile). Text over the photo sits on a dark wash, so it is always the
// on-accent white, in both modes.
function PendingChallengesStrip({ challenges, onOpen, onCapture, onDecline, onOpenSender }) {
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  if (!challenges?.length) return null;

  return (
    <FlatList
      horizontal
      data={challenges}
      keyExtractor={(ch) => String(ch.id)}
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.list}
      renderItem={({ item: ch }) => {
        const cover = ch.cover_photo?.thumb_url || ch.cover_photo?.file_url;
        return (
          <PressableScale
            onPress={() => onOpen?.(ch)}
            haptic="tap"
            style={styles.card}
            accessibilityLabel={`Challenge: ${ch.prompt || ''}`}
            testID={`pending-challenge-${ch.id}`}
          >
            {cover ? (
              <Image
                source={{ uri: cover }}
                style={StyleSheet.absoluteFill}
                contentFit="cover"
                cachePolicy="memory-disk"
                recyclingKey={String(ch.id)}
                transition={120}
              />
            ) : null}
            <View style={styles.scrim} />
            <PressableScale
              onPress={() => onOpenSender?.(ch.sender?.uid)}
              hitSlop={8}
              style={styles.sender}
              accessibilityLabel={`Open ${ch.sender?.handle ? `@${ch.sender.handle}` : 'sender'}'s profile`}
              testID={`pending-challenge-sender-${ch.id}`}
            >
              <Avatar user={ch.sender} size={28} />
            </PressableScale>
            <PressableScale
              onPress={() => onDecline?.(ch)}
              hitSlop={10}
              style={styles.decline}
              accessibilityLabel="Decline challenge"
            >
              <IconSymbol name="xmark" size={11} color={colors.accentTextOn} weight="bold" />
            </PressableScale>
            <Text style={[type.label, styles.prompt, { color: colors.accentTextOn }]} numberOfLines={3}>{ch.prompt}</Text>
            <PressableScale
              onPress={() => onCapture?.(ch)}
              hitSlop={6}
              haptic="primary"
              style={styles.shutter}
              accessibilityLabel="Take photo for challenge"
              testID={`pending-challenge-capture-${ch.id}`}
            >
              <IconSymbol name="camera.fill" size={16} color={colors.accentTextOn} />
            </PressableScale>
          </PressableScale>
        );
      }}
    />
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    list: {
      paddingHorizontal: space.s4,
      gap: space.s2,
      paddingBottom: space.s3,
    },
    card: {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      borderRadius: radii.media,
      overflow: 'hidden',
      backgroundColor: colors.surface,
    },
    scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: colors.overlay },
    sender: { position: 'absolute', top: space.s2, left: space.s2 },
    decline: {
      position: 'absolute',
      top: space.s2,
      right: space.s2,
      width: 24,
      height: 24,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.overlay,
    },
    prompt: {
      position: 'absolute',
      left: space.s2,
      right: 48,
      bottom: space.s3,
    },
    shutter: {
      position: 'absolute',
      right: space.s2,
      bottom: space.s2,
      width: 34,
      height: 34,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
  });
}

export default memo(PendingChallengesStrip);
