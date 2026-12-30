import { memo, useCallback, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import DailyPlaceBadge from '@/components/dailyPrompt/DailyPlaceBadge';
import Avatar, { userHandle } from '@/components/friends/Avatar';
import ExpandIn from '@/components/feed/ExpandIn';
import FeedCommentRow from '@/components/feed/FeedCommentRow';
import FeedDailyRow from '@/components/feed/FeedDailyRow';
import FeedPhoto from '@/components/feed/FeedPhoto';
import { CommentInput, InlineComments, ReactionPicker, ReactionPills } from '@/components/social';
import Card from '@/components/ui/Card';
import PressableScale from '@/components/ui/PressableScale';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { commentOnFeedItem, reactToFeedItem, removeFeedPhoto } from '@/lib/feedStore';
import { showActionSheet } from '@/lib/actionSheet';
import { blockUser } from '@/lib/blockUser';
import { shareQuest } from '@/lib/shareQuest';
import { DUCK, reportWithReason } from '@/lib/social';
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

// Global items carry a small quiet badge on the right of the header.
const SOURCE_LABELS = { trending: 'Trending', same_quest: 'Same quest' };
const PLACE_LABELS = { 1: 'won the daily quest', 2: 'placed 2nd in the daily quest', 3: 'placed 3rd in the daily quest' };
const EXTRA_LABELS = { friend_of_friend: 'Friend of a friend', top_photo: 'Top photo of the day' }; // item.label or item.highlight, more specific than the source

export const CARD_MARGIN = space.s2; // between the card and the screen edge
export const CARD_FRAME = space.s2; // frame around the photo
// Photo width for a given card width (the card's own width minus the frame).
export const photoWidth = (cardWidth) => cardWidth - 2 * (CARD_MARGIN + CARD_FRAME);
export const PHOTO_RATIO = 1.25; // 4:5 portrait. A card may be taller than the screen: the full prompt wins.
export const photoHeight = (cardWidth) => Math.round(photoWidth(cardWidth) * PHOTO_RATIO);

function FeedCard({ item, width, me, friends, commentCallbacks, onOpen, onOpenQuest, onOpenDaily, onOpenProfile, onToast }) {
  const colors = usePalette();
  const [pickerOpen, setPickerOpen] = useState(false);
  const wasLocked = useRef(item?.type === 'daily_locked').current; // this very card unlocked: expand into the photo
  const photo = item?.photo;
  const hasPhoto = Boolean(photo?.file_url || photo?.thumb_url);
  const canReact = hasPhoto && Boolean(photo?._id);
  // Daily quest photos (a friend's submission, or anyone's 1st, 2nd or 3rd place) are cards like any other, plus the
  // "Daily Quest" label and, once there are results, the place.
  const isDaily = ['daily', 'daily_winner', 'daily_place'].includes(item?.type);
  const placeLabel = isDaily ? PLACE_LABELS[item.daily?.place] : null;
  const sourceLabel = isDaily ? null : EXTRA_LABELS[item?.highlight || item?.label] || SOURCE_LABELS[item?.source];
  const time = formatShortTime(item?.created_at);
  const w = photoWidth(width);
  const h = photoHeight(width);
  // Comment items: the actor is the friend who commented; the photo belongs to its owner.
  const isComment = item?.type === 'comment' && Boolean(item?.comment_text);
  const ownerUid = photo?.owner?.uid || photo?.created_by || item?.actor?.uid;
  const styles = useMemo(() => createStyles(colors), [colors]);

  const open = useCallback(() => onOpen?.(item), [item, onOpen]);
  const react = useCallback((emoji) => { reactToFeedItem(item.id, emoji); }, [item?.id]);
  const openMenu = useCallback(() => {
    const mine = Boolean(me?.uid && ownerUid === me.uid);
    showActionSheet([
      ownerUid && !mine ? { label: 'View profile', onPress: () => onOpenProfile?.(ownerUid) } : null,
      item?.pin_id ? { label: 'View quest', onPress: () => onOpenQuest?.(item) } : null,
      item?.pin_id ? { label: 'Share', onPress: () => shareQuest(item.pin_id, item.prompt, { daily: photo?.daily_unpublished === true }) } : null,
      canReact && !mine
        ? { label: 'Report', onPress: () => reportWithReason('photo', photo._id, (ok) => { if (ok) removeFeedPhoto(photo._id); onToast?.(ok ? 'Reported' : 'Failed to report.'); }) }
        : null,
      ownerUid && !mine
        ? { label: 'Block', destructive: true, onPress: () => blockUser(ownerUid, (ok) => onToast?.(ok ? 'Blocked' : 'Failed to block.')) }
        : null,
    ]);
  }, [canReact, item, me?.uid, onOpenProfile, onOpenQuest, onToast, ownerUid, photo?._id, photo?.daily_unpublished]);
  const comment = useCallback((text) => { commentOnFeedItem(item.id, text, me, commentCallbacks); }, [item?.id, me, commentCallbacks]);

  if (isComment && hasPhoto) {
    return <FeedCommentRow item={item} time={formatShortTime(item?.created_at)} onOpen={onOpen} onOpenProfile={onOpenProfile} />;
  }

  if (item?.type === 'daily_locked') {
    return <FeedDailyRow item={item} onOpenDaily={onOpenDaily} onOpenProfile={onOpenProfile} />;
  }

  const photoView = hasPhoto ? (
    <FeedPhoto
      photo={photo}
      itemId={item.id}
      width={w}
      height={h}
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
          style={styles.reactions}
        />
      ) : null}
    </FeedPhoto>
  ) : null;

  return (
    <Card radius="card" style={styles.card} testID={`feed-card-${item?.id}`}>
      <View style={styles.header}>
        <PressableScale
          onPress={() => onOpenProfile?.(item?.actor?.uid)}
          style={styles.actor}
          hitSlop={6}
          accessibilityLabel={`Open ${userHandle(item?.actor)}'s profile`}
        >
          <Avatar user={item?.actor} size={32} />
          <View style={styles.name}>
            <Text style={[type.label, { color: colors.text }]} numberOfLines={1}>
              {userHandle(item?.actor)}
            </Text>
            {placeLabel ? <Text style={[type.meta, { color: colors.textMuted }]} numberOfLines={1}>{placeLabel}</Text> : null}
          </View>
          {time ? <Text style={[type.meta, { color: colors.textMuted }]}>{time}</Text> : null}
        </PressableScale>
        {isDaily ? <DailyPlaceBadge place={item.daily?.place} style={styles.place} /> : null}
        {sourceLabel ? (
          <View style={[styles.badge, { backgroundColor: colors.chip }]}>
            <Text style={[type.meta, styles.badgeText, { color: colors.textMuted }]}>{sourceLabel}</Text>
          </View>
        ) : null}
        {hasPhoto ? (
          <PressableScale onPress={openMenu} hitSlop={8} accessibilityLabel="More" style={styles.more}>
            <IconSymbol name="ellipsis" size={16} color={colors.textMuted} weight="bold" />
          </PressableScale>
        ) : null}
      </View>

      {hasPhoto ? (
        <>
          {wasLocked ? <ExpandIn height={h}>{photoView}</ExpandIn> : photoView}
          {item?.prompt ? (
            <PressableScale onPress={() => onOpenQuest?.(item)} disabled={!item.pin_id} haptic="tap" scaleTo={0.98} style={styles.prompt} accessibilityLabel={item.pin_id ? 'Open quest' : undefined} testID="feed-prompt">
              <Text style={[type.displayM, { color: colors.text }]}>
                {isDaily ? <Text style={{ color: colors.accent }}>{'Daily Quest  '}</Text> : null}
                {item.prompt}
              </Text>
            </PressableScale>
          ) : null}
          {canReact ? (
            <View style={styles.social}>
              <InlineComments comments={item.top_comments} total={item.comment_count} onOpenAll={open} />
              <CommentInput me={me} friends={friends} onSubmit={comment} />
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
          <Text style={[type.displayM, { color: colors.text }]}>{item?.prompt}</Text>
        </PressableScale>
      )}
    </Card>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    card: {
      marginHorizontal: CARD_MARGIN,
      marginBottom: space.s4,
      padding: CARD_FRAME,
      paddingTop: space.s3,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s2,
      paddingHorizontal: space.s1,
      paddingBottom: space.s3,
      minHeight: 44,
    },
    actor: { flexDirection: 'row', alignItems: 'center', gap: space.s2, flexShrink: 1, marginRight: 'auto' },
    name: { flexShrink: 1 },
    badge: { paddingHorizontal: space.s2, paddingVertical: 3, borderRadius: radii.full },
    badgeText: { fontSize: 12 },
    more: { paddingHorizontal: space.s1 },
    place: { alignSelf: 'center' },
    // Mostly invisible padding: tapping anywhere near the pills in the corner opens the picker.
    reactions: { paddingRight: space.s2, paddingBottom: space.s2, paddingLeft: space.s10, paddingTop: space.s10 },
    prompt: { paddingHorizontal: space.s1, paddingTop: space.s3 },
    questOnly: { padding: space.s3, borderRadius: radii.media, backgroundColor: colors.surfaceRaised },
    social: { gap: space.s2, paddingHorizontal: space.s1, paddingTop: space.s3, paddingBottom: space.s1 },
  });
}

export default memo(FeedCard);
