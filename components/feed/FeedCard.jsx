import { memo, useCallback, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import Avatar, { userHandle } from '@/components/friends/Avatar';
import FeedPhoto from '@/components/feed/FeedPhoto';
import { CommentInput, InlineComments, ReactionPicker, ReactionPills } from '@/components/social';
import Card from '@/components/ui/Card';
import Chip from '@/components/ui/Chip';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { commentOnFeedItem, reactToFeedItem } from '@/lib/feedStore';
import { showActionSheet } from '@/lib/actionSheet';
import { shareQuest } from '@/lib/shareQuest';
import { DUCK } from '@/lib/social';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function formatShortTime(value, now = Date.now()) {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return '';
  const s = Math.max(0, Math.floor((now - ms) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  return `${Math.floor(s / 604800)}w`;
}

// Global items are labelled by a single muted word next to the time.
const SOURCE_LABELS = { trending: 'Trending', same_quest: 'Same quest' };

export const CARD_MARGIN = space.s2; // between the card and the screen edge
export const CARD_FRAME = 6; // light frame around the photo
// Photo width for a given card width (the card's own width minus the frame).
export const photoWidth = (cardWidth) => cardWidth - 2 * (CARD_MARGIN + CARD_FRAME);
const MAX_PHOTO_RATIO = 1.25; // 4:5 portrait
const MIN_PHOTO_RATIO = 1; // square
// Vertical space a card needs besides its photo: frame, header, two comments + "more", input, gaps.
const CARD_CHROME = 270;
const COMMENT_CONTEXT_HEIGHT = 56; // the "commented on" row of comment items, taken from the photo
// Photo height so one whole card (header, photo, comments, input) fits in `visibleHeight` (the screen minus
// safe areas and the floating tab bar): 4:5 on tall screens, down to square on short ones.
export function feedPhotoHeight(cardWidth, visibleHeight) {
  const w = photoWidth(cardWidth);
  const fit = visibleHeight - CARD_CHROME;
  return Math.round(Math.min(w * MAX_PHOTO_RATIO, Math.max(w * MIN_PHOTO_RATIO, fit)));
}

function FeedCard({ item, width, photoHeight, me, commentCallbacks, onOpen, onOpenQuest, onOpenProfile }) {
  const colors = usePalette();
  const [pickerOpen, setPickerOpen] = useState(false);
  const photo = item?.photo;
  const hasPhoto = Boolean(photo?.file_url || photo?.thumb_url);
  const canReact = hasPhoto && Boolean(photo?._id);
  const sourceLabel = SOURCE_LABELS[item?.source];
  const time = formatShortTime(item?.created_at);
  const meta = [sourceLabel, time].filter(Boolean).join(' · ');
  const w = photoWidth(width);
  // Comment items: the actor is the friend who commented; the photo belongs to its owner.
  const isComment = item?.type === 'comment' && Boolean(item?.comment_text);
  const owner = photo?.owner || (photo?.created_by ? { uid: photo.created_by } : null);
  const styles = useMemo(() => createStyles(colors), [colors]);

  const open = useCallback(() => onOpen?.(item), [item, onOpen]);
  const react = useCallback((emoji) => { reactToFeedItem(item.id, emoji); }, [item?.id]);
  const openMenu = useCallback(() => {
    showActionSheet([
      item?.pin_id ? { label: 'View quest', onPress: () => onOpenQuest?.(item) } : null,
      item?.actor?.uid ? { label: 'View profile', onPress: () => onOpenProfile?.(item.actor.uid) } : null,
      item?.pin_id ? { label: 'Share quest', onPress: () => shareQuest(item.pin_id, item.prompt) } : null,
    ]);
  }, [item, onOpenProfile, onOpenQuest]);
  const comment = useCallback((text) => { commentOnFeedItem(item.id, text, me, commentCallbacks); }, [item?.id, me, commentCallbacks]);

  return (
    <Card radius="card" style={styles.card} testID={`feed-card-${item?.id}`}>
      <View style={styles.header}>
        <PressableScale
          onPress={() => onOpenProfile?.(item?.actor?.uid)}
          style={styles.actor}
          hitSlop={6}
          accessibilityLabel={`Open ${userHandle(item?.actor)}'s profile`}
        >
          <Avatar user={item?.actor} size={28} />
          <Text style={[type.label, styles.name, { color: colors.text }]} numberOfLines={1}>
            {userHandle(item?.actor)}
          </Text>
        </PressableScale>
        {hasPhoto && item?.prompt ? (
          <Chip label={item.prompt} size="sm" onPress={() => onOpenQuest?.(item)} style={styles.chip} />
        ) : <View style={styles.spacer} />}
        <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{meta}</Text>
        {hasPhoto ? (
          <PressableScale onPress={openMenu} hitSlop={8} accessibilityLabel="More" style={styles.more}>
            <IconSymbol name="ellipsis" size={16} color={colors.textMuted} weight="bold" />
          </PressableScale>
        ) : null}
      </View>

      {hasPhoto ? (
        <>
          {isComment ? (
            <PressableScale
              onPress={() => onOpenProfile?.(owner?.uid)}
              disabled={!owner?.uid}
              style={styles.commentedOn}
              accessibilityLabel={`Commented on ${userHandle(owner)}'s photo`}
              testID="feed-comment-context"
            >
              <Text style={[type.body, { color: colors.text }]} numberOfLines={2}>{item.comment_text}</Text>
              <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>
                {owner?.handle || owner?.display_name ? `commented on ${userHandle(owner)}'s photo` : 'commented on a photo'}
              </Text>
            </PressableScale>
          ) : null}
          <FeedPhoto
            photo={photo}
            itemId={item.id}
            width={w}
            height={isComment ? photoHeight - COMMENT_CONTEXT_HEIGHT : photoHeight}
            disabled={!item?.pin_id}
            onOpen={open}
            onDoubleTap={canReact ? () => react(DUCK) : undefined}
            onLongPress={canReact ? () => setPickerOpen(true) : undefined}
          >
            {canReact ? (
              <ReactionPills
                reactions={item.reactions}
                myReaction={item.my_reaction}
                onPress={() => setPickerOpen(true)}
              />
            ) : null}
          </FeedPhoto>
          {canReact ? (
            <View style={styles.social}>
              <InlineComments comments={item.top_comments} total={item.comment_count} onOpenAll={open} />
              <CommentInput me={me} onSubmit={comment} />
            </View>
          ) : null}
          {pickerOpen ? (
            <ReactionPicker
              visible
              selected={item.my_reaction}
              onSelect={react}
              onClose={() => setPickerOpen(false)}
            />
          ) : null}
        </>
      ) : (
        <PressableScale onPress={() => onOpenQuest?.(item)} style={styles.questOnly} accessibilityLabel="Open quest">
          <Text style={[type.title, { color: colors.text }]} numberOfLines={3}>{item?.prompt}</Text>
        </PressableScale>
      )}
    </Card>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    card: {
      marginHorizontal: CARD_MARGIN,
      marginBottom: space.s3,
      padding: CARD_FRAME,
      paddingTop: space.s2,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s2,
      paddingHorizontal: space.s1,
      paddingBottom: space.s2,
      minHeight: 36,
    },
    actor: { flexDirection: 'row', alignItems: 'center', gap: space.s2, flexShrink: 1, maxWidth: '45%' },
    name: { flexShrink: 1 },
    chip: { flexShrink: 1, maxWidth: '100%' },
    spacer: { flex: 1 },
    more: { marginLeft: 'auto', paddingHorizontal: space.s1 },
    questOnly: { padding: space.s3, borderRadius: radii.media, backgroundColor: colors.surfaceRaised },
    commentedOn: {
      gap: 2,
      marginBottom: space.s2,
      marginHorizontal: space.s1,
      paddingVertical: space.s2,
      paddingHorizontal: space.s3,
      borderRadius: radii.media,
      backgroundColor: colors.surfaceRaised,
    },
    social: { gap: space.s2, paddingHorizontal: space.s1, paddingTop: space.s2, paddingBottom: space.s1 },
  });
}

export default memo(FeedCard);
