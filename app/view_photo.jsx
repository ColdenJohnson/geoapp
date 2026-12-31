import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

import DailyPlaceBadge from '@/components/dailyPrompt/DailyPlaceBadge';
import CommentComposer from '@/components/photo/CommentComposer';
import CommentRow from '@/components/photo/CommentRow';
import MentionPicker from '@/components/photo/MentionPicker';
import PhotoHeader from '@/components/photo/PhotoHeader';
import UploadStatusCard from '@/components/photo/UploadStatusCard';
import ZoomableDetailImage from '@/components/photo/ZoomableDetailImage';
import {
  COMMENT_MAX_LINES,
  firstParamValue,
  formatOptimisticUploadStateLabel,
  formatTimeAgo,
  getOptimisticUploadState,
  getOptimisticUploadStateMessage,
  normalizeHandle,
  reactionsFromGroups,
} from '@/components/photo/photoUtils';
import useMentionComposer from '@/components/photo/useMentionComposer';
import usePhotoComments from '@/components/photo/usePhotoComments';
import usePinPhotos from '@/components/photo/usePinPhotos';
import useQuestPrompt from '@/components/photo/useQuestPrompt';
import { ReactionPicker, ReactionPills } from '@/components/social';
import { showGlobalToast } from '@/lib/globalToast';
import { Toast, useToast } from '@/components/ui/Toast';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { showActionSheet } from '@/lib/actionSheet';
import { blockUser } from '@/lib/blockUser';
import { deletePhoto, fetchPhotoReactions } from '@/lib/api';
import { removeFeedPhoto, setFeedPhotoReactions } from '@/lib/feedStore';
import { forgetPhoto, keptPhotoUri } from '@/lib/keptPhotos';
import { buildViewPhotoChallengeRoute, goBackOrHome, openDailyTab } from '@/lib/navigation';
import { writePinCommentsCache, writePinPhotosCache } from '@/lib/pinChallengeCache';
import { shareQuest } from '@/lib/shareQuest';
import { DUCK, applyReactionChange, reportWithReason, sendReaction } from '@/lib/social';
import {
  removeUploadQueueItem,
  retryUploadQueueItem,
  syncQueuedPhotosForPin,
} from '@/lib/uploadQueue';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Moved to lib/social (shared with the feed); re-exported so existing imports keep working.
export { REACTION_EMOJIS } from '@/lib/social';

export default function ViewPhotoScreen() {
  const { pinId: pinIdParam, photoId: photoIdParam, instant: instantParam, message: messageParam } = useLocalSearchParams();
  const pinId = firstParamValue(pinIdParam);
  const selectedPhotoId = firstParamValue(photoIdParam);
  const navigation = useNavigation();

  // Opened instantly (no slide) from the feed/gallery: once on screen, restore the default
  // animation so back and the swipe-back gesture slide to the quest like normal.
  // Wait for the native push to finish (transitionEnd = onAppear): restoring it on a timer raced the
  // push when the JS thread was busy, so the photo slid in over a briefly visible quest screen.
  useEffect(() => {
    if (firstParamValue(instantParam) !== '1') return undefined;
    return navigation.addListener('transitionEnd', (event) => {
      if (event?.data?.closing) return;
      navigation.setOptions({ animation: 'default' });
    });
  }, [instantParam, navigation]);

  const isInstant = firstParamValue(instantParam) === '1';
  const router = useRouter();
  const { message: toastMessage, show: showToast } = useToast(3500);
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { user, profile, friends, invalidateStats, applyUploadResult } = useContext(AuthContext);

  // The opener primes the cache with the photo it holds, so the first render can show it right away
  // instead of a spinner while the async cache read resolves.
  const { photos, setPhotos, photosRef, loading, photoSourceSettled } = usePinPhotos(pinId, selectedPhotoId);

  const [expandedCommentIds, setExpandedCommentIds] = useState(() => new Set());
  const [deletingPhotoId, setDeletingPhotoId] = useState(null);
  const [savingToLibrary, setSavingToLibrary] = useState(false);
  const [detailImageZoomLocked, setDetailImageZoomLocked] = useState(false);
  const [reactions, setReactions] = useState([]);
  const [myReaction, setMyReaction] = useState(null);
  const [reactionPickerVisible, setReactionPickerVisible] = useState(false);
  const [editingComment, setEditingComment] = useState(null);

  const isMountedRef = useRef(true);
  const missingParamsHandledRef = useRef(false);
  const safeRef = useRef(null);

  const selectedPhoto = useMemo(
    () => photos.find((photo) => String(photo?._id) === String(selectedPhotoId)) || null,
    [photos, selectedPhotoId]
  );
  const selectedPhotoUploadState = getOptimisticUploadState(selectedPhoto);
  const selectedPhotoUploadMessage = getOptimisticUploadStateMessage(selectedPhoto);
  const selectedPhotoQueueId = typeof selectedPhoto?.queue_id === 'string' ? selectedPhoto.queue_id : null;
  const selectedPhotoCanComment = Boolean(selectedPhoto && !selectedPhoto.optimistic);
  const isAdmin = Boolean(
    user?.uid &&
    String(process.env.EXPO_PUBLIC_ADMIN_UIDS || process.env.EXPO_PUBLIC_ADMIN_UID || '')
      .split(',').map((uid) => uid.trim()).filter(Boolean)
      .includes(user.uid)
  );
  const selectedPhotoCanDelete = Boolean(
    selectedPhoto &&
    !selectedPhoto.optimistic &&
    user?.uid &&
    (isAdmin || String(selectedPhoto?.created_by) === String(user.uid))
  );
  const selectedPhotoDeletePending = Boolean(
    selectedPhoto?._id &&
    deletingPhotoId &&
    String(selectedPhoto._id) === String(deletingPhotoId)
  );
  const currentUserHandle = typeof profile?.handle === 'string' && profile.handle ? profile.handle : null;
  const questPrompt = useQuestPrompt(pinId, firstParamValue(messageParam) || selectedPhoto?.prompt || null);

  const comments = usePhotoComments({
    photoId: selectedPhotoId,
    enabled: selectedPhotoCanComment,
    pinId,
    user,
    profile,
    applyUploadResult,
    showToast,
  });
  const composer = useMentionComposer({ friends, photoId: selectedPhotoId, safeRef });

  useEffect(() => () => {
    isMountedRef.current = false;
  }, []);

  const reactionRef = useRef({ reactions: [], my_reaction: null });
  const applyReaction = useCallback((state) => {
    reactionRef.current = state;
    setReactions(state.reactions);
    setMyReaction(state.my_reaction);
    setFeedPhotoReactions(selectedPhotoId, state);
  }, [selectedPhotoId]);

  // Reactions for the selected photo; reset while switching photos.
  useEffect(() => {
    let cancelled = false;
    reactionRef.current = { reactions: [], my_reaction: null };
    setReactions([]);
    setMyReaction(null);
    setReactionPickerVisible(false);

    if (!selectedPhotoId || !selectedPhotoCanComment) {
      return () => {};
    }

    fetchPhotoReactions(selectedPhotoId).then((data) => {
      if (cancelled) return;
      // Keep the viewer's own pending change if they reacted before this load finished.
      if (reactionRef.current.my_reaction) return;
      applyReaction({
        reactions: reactionsFromGroups(data?.groups),
        my_reaction: typeof data?.viewer_emoji === 'string' ? data.viewer_emoji : null,
      });
    }).catch((error) => {
      console.error('Failed to load reactions for photo', selectedPhotoId, error);
    });

    return () => { cancelled = true; };
  }, [applyReaction, selectedPhotoId, selectedPhotoCanComment]);

  useEffect(() => {
    if (pinId && selectedPhotoId) return;
    if (missingParamsHandledRef.current) return;
    missingParamsHandledRef.current = true;
    showToast('Missing photo details.', 2500);
    goBackOrHome(router);
  }, [pinId, router, selectedPhotoId, showToast]);

  useEffect(() => {
    if (!photoSourceSettled || loading || !selectedPhotoId || selectedPhoto) {
      return;
    }
    showGlobalToast('Photo unavailable.', 2500); // outlives this screen
    goBackOrHome(router);
  }, [loading, photoSourceSettled, router, selectedPhoto, selectedPhotoId]);

  // One reaction per photo: `emoji` replaces yours, null removes it. Optimistic; on failure it rolls back
  // only if nobody (a later tap) has changed the reaction since, like the feed does.
  const handleReact = useCallback(async (emoji) => {
    if (!selectedPhotoId) return;
    const prev = reactionRef.current;
    const target = emoji || null;
    if (prev.my_reaction === target) return;
    applyReaction(applyReactionChange(prev.reactions, prev.my_reaction, emoji));

    let ok = false;
    try {
      ok = await sendReaction(selectedPhotoId, emoji);
    } catch (error) {
      console.error('Failed to set reaction', error);
    }
    if (!ok && isMountedRef.current) {
      if (reactionRef.current.my_reaction === target) applyReaction(prev);
      if (ok === false) showToast('Failed to update reaction.', 2500);
    }
  }, [applyReaction, selectedPhotoId, showToast]);

  // Double tap always lands on the duck (it never removes a reaction, like a "like").
  const handleDoubleTap = useCallback(() => {
    if (selectedPhotoCanComment && myReaction !== DUCK) void handleReact(DUCK);
  }, [handleReact, myReaction, selectedPhotoCanComment]);

  const openReactionPicker = useCallback(() => {
    if (selectedPhotoCanComment) setReactionPickerVisible(true);
  }, [selectedPhotoCanComment]);

  const closePhotoDetail = useCallback(() => {
    setDetailImageZoomLocked(false);
    comments.reset();
    composer.clear();
    goBackOrHome(router);
  }, [comments, composer, router]);

  // The screen beneath is usually this quest (feed/gallery/quest page all stack it); when the photo was
  // opened another way (deep link, push) going back would land elsewhere, so open the quest itself.
  const dailyUnpublished = selectedPhoto?.daily_unpublished === true; // a daily quest without a page of its own yet
  const openQuest = useCallback(() => {
    if (dailyUnpublished) {
      openDailyTab(router);
      return;
    }
    const routes = navigation.getState?.()?.routes || [];
    const previous = routes[routes.length - 2];
    const previousPinId = firstParamValue(previous?.params?.pinId);
    if (previous?.name?.startsWith('view_photochallenge') && previousPinId === pinId) {
      closePhotoDetail();
      return;
    }
    router.push(buildViewPhotoChallengeRoute({ pinId, message: questPrompt || '' }));
  }, [closePhotoDetail, dailyUnpublished, navigation, pinId, questPrompt, router]);

  const navigateToUserProfile = useCallback((targetUid) => {
    if (!targetUid) return;
    if (targetUid === user?.uid) {
      router.push('/(tabs)/profile');
      return;
    }
    router.push({
      pathname: '/user_profile/[uid]',
      params: { uid: targetUid },
    });
  }, [router, user?.uid]);

  const executeDeleteSelectedPhoto = useCallback(async () => {
    const targetPhotoId = selectedPhoto?._id ? String(selectedPhoto._id) : null;
    if (!pinId || !targetPhotoId || !selectedPhotoCanDelete || selectedPhotoDeletePending) {
      return;
    }

    setDeletingPhotoId(targetPhotoId);
    try {
      const result = await deletePhoto(targetPhotoId);
      if (!result?.success) {
        showToast(result?.error || 'Failed to delete photo.', 2500);
        return;
      }

      void forgetPhoto(targetPhotoId);
      invalidateStats();
      await writePinCommentsCache(targetPhotoId, [], { isDirty: false });

      if (result?.pin_deleted === true) {
        setPhotos([]);
        await writePinPhotosCache(pinId, [], { isDirty: false });
        goBackOrHome(router);
        return;
      }

      const nextPhotos = photosRef.current.filter((photo) => String(photo?._id) !== targetPhotoId);
      setPhotos(nextPhotos);
      await writePinPhotosCache(pinId, nextPhotos, { isDirty: false });
      goBackOrHome(router);
    } catch (error) {
      console.error('Failed to delete selected photo', error);
      showToast('Failed to delete photo.', 2500);
    } finally {
      if (isMountedRef.current) {
        setDeletingPhotoId((current) => (current === targetPhotoId ? null : current));
      }
    }
  }, [
    invalidateStats,
    photosRef,
    pinId,
    router,
    selectedPhoto,
    selectedPhotoCanDelete,
    selectedPhotoDeletePending,
    setPhotos,
    showToast,
  ]);

  const confirmDeleteSelectedPhoto = useCallback(() => {
    if (!selectedPhotoCanDelete || selectedPhotoDeletePending) return;

    const persistedPhotoCount = photos.filter((photo) => photo?.optimistic !== true).length;
    const isLastPersistedPhoto = persistedPhotoCount <= 1 && !selectedPhoto?.daily_submission;
    Alert.alert(
      isLastPersistedPhoto ? 'Delete photo and quest?' : 'Delete photo?',
      isLastPersistedPhoto
        ? 'This will permanently delete this photo. Because it is the last photo in this quest, the quest will also be removed.'
        : 'This will permanently delete this photo.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            void executeDeleteSelectedPhoto();
          },
        },
      ]
    );
  }, [executeDeleteSelectedPhoto, photos, selectedPhoto?.daily_submission, selectedPhotoCanDelete, selectedPhotoDeletePending]);

  // Saves the full camera file if this phone still has it (lib/keptPhotos.js); otherwise downloads the original file
  // (no watermark) to the camera roll.
  const saveSelectedPhotoToLibrary = useCallback(async () => {
    const url = selectedPhoto?.file_url;
    if (!url || savingToLibrary) return;

    const { status } = await MediaLibrary.requestPermissionsAsync(true); // add-only: saving needs no more
    if (status !== 'granted') {
      showToast('Camera roll access is required to save photos.', 2500);
      return;
    }

    setSavingToLibrary(true);
    const localUri = `${FileSystem.cacheDirectory}geo_save_${Date.now()}.jpg`;
    try {
      const keptUri = await keptPhotoUri(selectedPhoto._id);
      const savedKept = keptUri && await MediaLibrary.saveToLibraryAsync(keptUri).then(() => true, () => false);
      if (!savedKept) {
        // TODO: Re-add a proper watermark; /photo/watermark is only kept for old app versions.
        const download = await FileSystem.downloadAsync(url, localUri);
        if (download?.status !== 200) {
          throw new Error(`Photo download failed with status ${download?.status}`);
        }
        await MediaLibrary.saveToLibraryAsync(download.uri);
      }
      showToast('Saved to camera roll.', 2000);
    } catch (error) {
      console.error('Failed to save photo to library', error);
      showToast('Failed to save photo.', 2500);
    } finally {
      setSavingToLibrary(false);
      FileSystem.deleteAsync(localUri, { idempotent: true }).catch(() => {});
    }
  }, [selectedPhoto?._id, selectedPhoto?.file_url, savingToLibrary, showToast]);

  const retrySelectedPhotoUpload = useCallback(async () => {
    if (!selectedPhotoQueueId) return;
    try {
      await retryUploadQueueItem(selectedPhotoQueueId);
      showToast('Retrying upload...', 2200);
    } catch (error) {
      console.error('Failed to retry queued photo upload', error);
      showToast('Unable to retry upload.', 2500);
    }
  }, [selectedPhotoQueueId, showToast]);

  const removeSelectedQueuedPhoto = useCallback(async () => {
    if (!selectedPhotoQueueId || !pinId) return;
    try {
      const removed = await removeUploadQueueItem(selectedPhotoQueueId);
      if (!removed) {
        showToast('Unable to remove upload.', 2500);
        return;
      }
      const queuedPhotos = await syncQueuedPhotosForPin(pinId);
      if (Array.isArray(queuedPhotos)) {
        setPhotos(queuedPhotos);
        await writePinPhotosCache(pinId, queuedPhotos, { isDirty: false });
      }
      goBackOrHome(router);
    } catch (error) {
      console.error('Failed to remove queued photo upload', error);
      showToast('Unable to remove upload.', 2500);
    }
  }, [pinId, router, selectedPhotoQueueId, setPhotos, showToast]);

  const submitDraft = useCallback(() => {
    const text = composer.draft.trim().split('\n').slice(0, COMMENT_MAX_LINES).join('\n');
    if (!text) return;
    if (editingComment) comments.edit(editingComment, text);
    else comments.submit(text);
    setEditingComment(null);
    composer.clear();
  }, [comments, composer, editingComment]);

  const cancelEdit = useCallback(() => {
    setEditingComment(null);
    composer.clear();
  }, [composer]);

  // Long-press a comment: Edit / Delete on yours; the photo's owner (or an admin) can delete any.
  const openCommentMenu = useCallback((comment) => {
    if (!comment?._id || comment.optimistic) return;
    const isMine = Boolean(user?.uid && String(comment.created_by) === String(user.uid));
    const canDelete = isMine || isAdmin || (user?.uid && String(selectedPhoto?.created_by) === String(user.uid));
    showActionSheet([
      isMine ? { label: 'Edit', onPress: () => { setEditingComment(comment); composer.setText(comment.text || ''); } } : null,
      canDelete ? { label: 'Delete', destructive: true, onPress: () => comments.remove(comment) } : null,
      !isMine ? {
        label: 'Report',
        onPress: () => reportWithReason('comment', comment._id, (ok) => {
          if (ok) comments.hide(comment);
          showToast(ok ? 'Reported' : 'Failed to report.', 2000);
        }),
      } : null,
      !isMine && comment.created_by ? {
        label: 'Block',
        destructive: !canDelete,
        onPress: () => blockUser(comment.created_by, (ok) => {
          if (ok) comments.hide(comment);
          showToast(ok ? 'Blocked' : 'Failed to block.', 2000);
        }),
      } : null,
    ]);
  }, [comments, composer, isAdmin, selectedPhoto?.created_by, showToast, user?.uid]);

  // Long comments are clamped; tapping the text expands/collapses it.
  const toggleCommentExpanded = useCallback((commentId) => {
    if (commentId == null) return;
    const key = String(commentId);
    setExpandedCommentIds((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const renderCommentItem = useCallback(({ item }) => {
    const handle = normalizeHandle(item?.created_by_handle);
    const isOwn = Boolean(
      (user?.uid && item?.created_by && String(item.created_by) === String(user.uid)) ||
      (currentUserHandle && handle && handle.toLowerCase() === currentUserHandle.toLowerCase())
    );
    return (
      <CommentRow
        comment={item}
        isOwn={isOwn}
        expanded={expandedCommentIds.has(String(item?._id))}
        onOpenProfile={navigateToUserProfile}
        onToggleExpanded={toggleCommentExpanded}
        onReply={composer.reply}
        onLike={comments.toggleLike}
        onLongPress={openCommentMenu}
      />
    );
  }, [
    comments.toggleLike,
    composer.reply,
    currentUserHandle,
    expandedCommentIds,
    navigateToUserProfile,
    openCommentMenu,
    toggleCommentExpanded,
    user?.uid,
  ]);

  // The ••• menu: View profile · View quest · Share · Report on others' photos; your own add save and delete.
  const openMenu = useCallback(() => {
    const uploader = selectedPhoto?.created_by;
    const isOthers = Boolean(uploader && uploader !== user?.uid);
    showActionSheet([
      selectedPhotoCanDelete ? { label: 'Save photo', onPress: () => { void saveSelectedPhotoToLibrary(); } } : null,
      isOthers ? { label: 'View profile', onPress: () => navigateToUserProfile(uploader) } : null,
      { label: 'View quest', onPress: openQuest },
      { label: 'Share', onPress: () => { void shareQuest(pinId, questPrompt, { daily: dailyUnpublished }); } },
      isOthers && selectedPhotoCanComment
        ? { label: 'Report', onPress: () => reportWithReason('photo', selectedPhoto._id, (ok) => {
          if (!ok) { showToast('Failed to report.', 2000); return; }
          removeFeedPhoto(selectedPhoto._id);
          showGlobalToast('Reported', 2000);
          closePhotoDetail();
        }) }
        : null,
      isOthers
        ? { label: 'Block', destructive: true, onPress: () => blockUser(uploader, (ok) => {
          if (!ok) { showToast('Failed to block.', 2000); return; }
          showGlobalToast('Blocked', 2000);
          closePhotoDetail();
        }) }
        : null,
      selectedPhotoCanDelete ? { label: 'Delete', destructive: true, onPress: confirmDeleteSelectedPhoto } : null,
    ]);
  }, [closePhotoDetail, confirmDeleteSelectedPhoto, dailyUnpublished, navigateToUserProfile, openQuest, pinId, questPrompt, saveSelectedPhotoToLibrary, selectedPhoto?._id, selectedPhoto?.created_by, selectedPhotoCanComment, selectedPhotoCanDelete, showToast, user?.uid]);

  const uploaderUid = selectedPhoto?.created_by || null;
  const uploader = uploaderUid && uploaderUid === user?.uid
    ? profile
    : (Array.isArray(friends) ? friends.find((friend) => friend?.uid === uploaderUid) : null);
  const headerUser = {
    uid: uploaderUid,
    handle: selectedPhoto?.created_by_handle,
    display_name: uploader?.display_name,
    photo_url: uploader?.photo_url || selectedPhoto?.created_by_photo_url || null,
  };
  const commentCount = comments.comments.length;

  return (
    <SafeAreaView ref={safeRef} collapsable={false} style={styles.safe}>
      <PhotoHeader
        user={headerUser}
        handle={selectedPhoto?.created_by_handle}
        time={formatTimeAgo(selectedPhoto?.createdAt)}
        questPrompt={questPrompt}
        onBack={closePhotoDetail}
        onOpenProfile={selectedPhoto?.created_by ? () => navigateToUserProfile(selectedPhoto.created_by) : null}
        onOpenQuest={openQuest}
        onMore={openMenu}
      />

      {loading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.textMuted} />
        </View>
      ) : (
        <FlatList
          data={comments.ordered}
          keyExtractor={(item) => String(item?._id)}
          style={styles.list}
          contentContainerStyle={styles.listContent}
          keyboardShouldPersistTaps="handled"
          scrollEnabled={!detailImageZoomLocked}
          removeClippedSubviews={false}
          refreshControl={
            selectedPhotoCanComment ? (
              <RefreshControl refreshing={comments.refreshing} onRefresh={comments.refresh} />
            ) : undefined
          }
          ListHeaderComponent={(
            <View style={styles.hero}>
              <ZoomableDetailImage
                key={selectedPhoto?._id ? String(selectedPhoto._id) : selectedPhoto?.file_url || 'detail-image'}
                uri={selectedPhoto?.file_url || null}
                placeholderUri={selectedPhoto?.thumb_url || null}
                instant={isInstant}
                onInteractionChange={setDetailImageZoomLocked}
                onDoubleTap={handleDoubleTap}
                onLongPress={openReactionPicker}
              >
                <DailyPlaceBadge place={selectedPhoto?.daily_place} size={32} style={styles.dailyPlace} />
                {selectedPhotoCanComment ? (
                  <ReactionPills reactions={reactions} myReaction={myReaction} onPress={openReactionPicker} />
                ) : null}
              </ZoomableDetailImage>
              {selectedPhoto?.optimistic ? (
                <UploadStatusCard
                  label={formatOptimisticUploadStateLabel(selectedPhotoUploadState)}
                  message={selectedPhotoUploadMessage}
                  failed={selectedPhotoUploadState === 'failed'}
                  onRetry={retrySelectedPhotoUpload}
                  onRemove={removeSelectedQueuedPhoto}
                />
              ) : null}
              {selectedPhotoCanComment && commentCount > 0 ? (
                <Text style={[type.title, styles.commentsTitle, { color: colors.text }]}>
                  {commentCount === 1 ? '1 comment' : `${commentCount} comments`}
                </Text>
              ) : null}
            </View>
          )}
          ListEmptyComponent={(
            !selectedPhotoCanComment || !comments.hydrated || detailImageZoomLocked ? null : (
              <Text style={[type.meta, styles.empty, { color: colors.textMuted }]}>No comments yet</Text>
            )
          )}
          renderItem={renderCommentItem}
        />
      )}

      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {editingComment ? (
          <View style={styles.editBar}>
            <Text style={[type.meta, { color: colors.textMuted }]}>Editing comment</Text>
            <Pressable onPress={cancelEdit} hitSlop={8} accessibilityLabel="Cancel edit" testID="cancel-edit-comment">
              <Text style={[type.meta, { color: colors.text, fontWeight: '600' }]}>Cancel</Text>
            </Pressable>
          </View>
        ) : null}
        <CommentComposer
          composer={composer}
          profile={profile}
          canComment={selectedPhotoCanComment}
          unavailableText={selectedPhotoUploadState === 'failed'
            ? 'Comments are unavailable until this failed upload is retried or removed.'
            : 'Comments are unavailable until the photo finishes uploading.'}
          onSend={submitDraft}
        />
      </KeyboardAvoidingView>

      <MentionPicker picker={composer.picker} />

      <ReactionPicker
        visible={reactionPickerVisible}
        selected={myReaction}
        onSelect={handleReact}
        onClose={() => setReactionPickerVisible(false)}
      />
      <Toast message={toastMessage} bottomOffset={100} />
    </SafeAreaView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    safe: {
      flex: 1,
      backgroundColor: colors.canvas,
    },
    loadingWrap: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    list: {
      flex: 1,
    },
    listContent: {
      paddingHorizontal: space.s4,
      paddingTop: space.s1,
      paddingBottom: space.s6,
    },
    dailyPlace: { position: 'absolute', top: space.s3, left: space.s3 },
    hero: {
      gap: space.s3,
      marginBottom: space.s2,
    },
    editBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      paddingHorizontal: space.s4,
      paddingVertical: space.s2,
    },
    commentsTitle: {
      marginTop: space.s2,
    },
    empty: {
      textAlign: 'center',
      paddingVertical: space.s6,
    },
  });
}
