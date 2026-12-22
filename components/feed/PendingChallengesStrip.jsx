import { memo, useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';

import Avatar from '@/components/friends/Avatar';
import { usePalette } from '@/hooks/usePalette';
import { spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const CARD_WIDTH = 124;
const CARD_HEIGHT = Math.round((CARD_WIDTH * 4) / 3);

// Friend challenges waiting on you: cover photo cards with the sender, the prompt and a shutter.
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
          <Pressable
            onPress={() => onOpen?.(ch)}
            style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            accessibilityRole="button"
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
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.noCover]}>
                <MaterialIcons name="flag" size={40} color={colors.primary} style={styles.noCoverIcon} />
              </View>
            )}
            <View style={styles.scrim} />
            <Pressable
              onPress={() => onOpenSender?.(ch.sender?.uid)}
              hitSlop={8}
              style={styles.sender}
              accessibilityRole="button"
              accessibilityLabel={`Open ${ch.sender?.handle ? `@${ch.sender.handle}` : 'sender'}'s profile`}
              testID={`pending-challenge-sender-${ch.id}`}
            >
              <Avatar user={ch.sender} size={26} style={styles.senderAvatar} />
            </Pressable>
            <Pressable
              onPress={() => onDecline?.(ch)}
              hitSlop={10}
              style={styles.decline}
              accessibilityLabel="Decline challenge"
            >
              <MaterialIcons name="close" size={14} color="#fff" />
            </Pressable>
            <Text style={styles.prompt} numberOfLines={3}>{ch.prompt}</Text>
            <Pressable
              onPress={() => onCapture?.(ch)}
              hitSlop={6}
              style={({ pressed }) => [styles.shutter, pressed && styles.pressed]}
              accessibilityLabel="Take photo for challenge"
              testID={`pending-challenge-capture-${ch.id}`}
            >
              <MaterialIcons name="photo-camera" size={18} color={colors.primaryTextOn} />
            </Pressable>
          </Pressable>
        );
      }}
    />
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    list: {
      paddingHorizontal: spacing.md,
      gap: spacing.sm,
      paddingBottom: spacing.lg,
    },
    card: {
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      borderRadius: 16,
      overflow: 'hidden',
      backgroundColor: colors.bg,
      borderWidth: 2,
      borderColor: colors.primary,
    },
    pressed: { opacity: 0.85 },
    noCover: {
      alignItems: 'center',
      justifyContent: 'center',
    },
    noCoverIcon: { opacity: 0.35 },
    scrim: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(0,0,0,0.32)',
    },
    sender: {
      position: 'absolute',
      top: 8,
      left: 8,
    },
    senderAvatar: {
      borderWidth: 1.5,
      borderColor: '#fff',
    },
    decline: {
      position: 'absolute',
      top: 8,
      right: 8,
      width: 22,
      height: 22,
      borderRadius: 11,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: 'rgba(0,0,0,0.45)',
    },
    prompt: {
      ...textStyles.bodyXsBold,
      position: 'absolute',
      left: 8,
      right: 44,
      bottom: 9,
      color: '#fff',
      textShadowColor: 'rgba(0,0,0,0.6)',
      textShadowRadius: 4,
    },
    shutter: {
      position: 'absolute',
      right: 7,
      bottom: 7,
      width: 32,
      height: 32,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.primary,
    },
  });
}

export default memo(PendingChallengesStrip);
