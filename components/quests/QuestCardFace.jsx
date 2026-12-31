// components/quests/QuestCardFace.jsx
// The inside of a deck card: teaser photo (or a plain surface), tags + small round blurred actions on top,
// the prompt in the display font, and the obvious primary action (a round camera button: shoot this quest).
// Pure presentation. The screen owns the animated shell, gestures and all handlers; every control here
// stops touch propagation so it isn't swallowed by the deck's pan responder.
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import SwipeHint from '@/components/firstQuest/SwipeHint';
import { MediaIconButton, MediaPill, useMediaForeground } from '@/components/quests/MediaChrome';
import { formatFriendParticipationLabel, getQuestDisplayTagIds, QUEST_TAG_LABEL_BY_ID } from '@/components/quests/questModel';
import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { COPY, FIRST_QUEST_COVER } from '@/lib/firstQuest/guide';
import { countPhotoLoad } from '@/lib/photoLoads';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const stop = (event) => event?.stopPropagation?.();

export default function QuestCardFace({
  challenge,
  active,
  onShare,
  onToggleSave,
  onSend,
  onDecline,
  onJoin,
  onViewPhotos,
  guide = null, // { hint, onSkip } while the tour points at this card
}) {
  const colors = usePalette();
  const isFirst = challenge.firstQuest === true; // new users only: our own cover, and no share, save or challenge
  const hasPhoto = isFirst || Boolean(challenge.teaserPhoto);
  const fg = useMediaForeground(hasPhoto);
  const tags = getQuestDisplayTagIds(challenge);
  const friendsLabel = formatFriendParticipationLabel(challenge.friendParticipantCount);
  const comment = challenge.teaserTopComment;
  const banner = challenge.challengeBanner;
  const pinId = challenge.pinId;
  // Controls on non-top cards do nothing (the deck only acts on the top card). They are never drawn
  // disabled: the next card must already look ready while it slides into place.
  const action = (handler) => (event) => {
    stop(event);
    if (active) handler(challenge);
  };

  const joinButton = (
    <IconButton
      name="camera.fill"
      variant="accent"
      size="lg"
      haptic="primary"
      onPress={action(onJoin)}
      onPressIn={stop}
      accessibilityLabel="Join quest"
      testID={`quest-card-join-button-${pinId}`}
    />
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.surface }}>
      {hasPhoto ? (
        <>
          <Image
            source={isFirst ? FIRST_QUEST_COVER : { uri: challenge.teaserPhoto }}
            placeholder={!isFirst && challenge.teaserThumb ? { uri: challenge.teaserThumb } : undefined}
            placeholderContentFit="cover"
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            cachePolicy="memory-disk"
            onLoad={countPhotoLoad}
            recyclingKey={pinId}
            transition={120}
          />
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]} />
        </>
      ) : (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.surfaceRaised }]} />
      )}

      <View style={{ position: 'absolute', top: space.s4, left: space.s4, right: space.s4, flexDirection: 'row', alignItems: 'center', gap: space.s2 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
          contentContainerStyle={{ gap: space.s2, alignItems: 'center' }}
        >
          {isFirst ? (
            <View style={[styles.startHere, { backgroundColor: colors.accent }]} testID="first-quest-pill">
              <Text style={[type.label, { color: colors.accentTextOn }]}>{COPY.pill}</Text>
            </View>
          ) : tags.map((tag) => (
            <MediaPill
              key={tag}
              onMedia={hasPhoto}
              style={{ height: 28, paddingHorizontal: space.s3, justifyContent: 'center' }}
              testID={`quest-card-tag-${pinId}-${tag}`}
            >
              <Text style={[type.meta, { color: fg, fontWeight: '600' }]}>{QUEST_TAG_LABEL_BY_ID[tag] || tag}</Text>
            </MediaPill>
          ))}
        </ScrollView>
        {guide ? (
          <PressableScale onPress={guide.onSkip} onPressIn={stop} hitSlop={8} testID="first-quest-skip">
            <MediaPill style={styles.skip}>
              <Text style={[type.meta, { color: fg, fontWeight: '600' }]}>{COPY.skip}</Text>
            </MediaPill>
          </PressableScale>
        ) : null}
        {isFirst ? null : <View style={{ flexDirection: 'row', gap: space.s2 }}>
          <MediaIconButton
            name="square.and.arrow.up"
            onMedia={hasPhoto}
            onPress={action(onShare)}
            onPressIn={stop}
            accessibilityLabel="Share quest"
            testID={`quest-card-share-button-${pinId}`}
          />
          <MediaIconButton
            name={challenge.isSaved ? 'bookmark.fill' : 'bookmark'}
            onMedia={hasPhoto}
            onPress={action(onToggleSave)}
            onPressIn={stop}
            accessibilityLabel="Save quest"
            testID={`quest-card-save-button-${pinId}`}
          />
          <MediaIconButton
            name="paperplane.fill"
            size={52}
            hitSlop={12}
            onMedia={hasPhoto}
            onPress={action(onSend)}
            onPressIn={stop}
            accessibilityLabel="Challenge a friend"
            testID={`quest-card-send-button-${pinId}`}
          />
        </View>}
      </View>

      <View style={{ position: 'absolute', left: space.s5, right: space.s5, bottom: space.s5, gap: space.s3 }}>
        {banner ? (
          <View
            style={{
              alignSelf: 'flex-start',
              flexDirection: 'row',
              alignItems: 'center',
              maxWidth: '100%',
              borderRadius: radii.full,
              backgroundColor: colors.accent,
              paddingLeft: space.s3,
            }}
            testID={`quest-card-challenge-label-${pinId}`}
          >
            <IconSymbol name="paperplane.fill" size={13} color={colors.accentTextOn} weight="semibold" />
            <Text
              style={[type.label, { color: colors.accentTextOn, flexShrink: 1, marginLeft: space.s2 }]}
              numberOfLines={1}
            >
              {`@${banner.senderHandle || 'friend'} challenged you`}
            </Text>
            <Pressable
              onPress={action(onDecline)}
              onPressIn={stop}
              hitSlop={8}
              accessibilityLabel="Decline challenge"
              testID={`quest-card-decline-button-${pinId}`}
              style={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
            >
              <IconSymbol name="xmark" size={13} color={colors.accentTextOn} weight="bold" />
            </Pressable>
          </View>
        ) : null}

        <Text style={[type.displayL, { color: fg }]} numberOfLines={4}>
          {challenge.prompt}
        </Text>

        {friendsLabel || comment?.text ? (
          <View style={{ gap: 2, opacity: 0.85 }}>
            {friendsLabel ? <Text style={[type.meta, { color: fg, fontWeight: '600' }]} numberOfLines={1}>{friendsLabel}</Text> : null}
            {comment?.text ? (
              <Text style={[type.meta, { color: fg }]} numberOfLines={2}>
                {comment.creatorHandle ? <Text style={{ fontWeight: '700' }}>{comment.creatorHandle} </Text> : null}
                {comment.text}
              </Text>
            ) : null}
          </View>
        ) : null}

        {guide ? <SwipeHint hint={guide.hint}>{joinButton}</SwipeHint> : <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          {joinButton}
          {isFirst && !challenge.uploadsCount ? null : <Pressable
            onPress={action(onViewPhotos)}
            onPressIn={stop}
            hitSlop={8}
            accessibilityLabel="View quest photos"
            testID={`quest-card-view-photos-button-${pinId}`}
          >
            <MediaPill
              onMedia={hasPhoto}
              style={{ height: 40, paddingHorizontal: space.s4, flexDirection: 'row', alignItems: 'center', gap: space.s2 }}
            >
              <IconSymbol name="photo.on.rectangle" size={15} color={fg} weight="semibold" />
              <Text style={[type.label, { color: fg }]}>{challenge.uploadsCount}</Text>
            </MediaPill>
          </Pressable>}
        </View>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  startHere: { height: 32, paddingHorizontal: space.s4, borderRadius: radii.full, justifyContent: 'center' },
  skip: { height: 36, paddingHorizontal: space.s4, justifyContent: 'center' },
});
