import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  SafeAreaView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as FileSystem from 'expo-file-system';
import * as MediaLibrary from 'expo-media-library';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';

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
import { PressHoldActionMenu } from '@/components/ui/PressHoldActionMenu';
import { Toast, useToast } from '@/components/ui/Toast';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { deletePhoto, fetchPhotoReactions } from '@/lib/api';
import { goBackOrHome } from '@/lib/navigation';
import { writePinCommentsCache, writePinPhotosCache } from '@/lib/pinChallengeCache';
import { DUCK, applyReactionChange, sendReaction } from '@/lib/social';
import {
  removeUploadQueueItem,
  retryUploadQueueItem,
  syncQueuedPhotosForPin,
} from '@/lib/uploadQueue';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Moved to lib/social (shared with the feed); re-exported so existing imports keep working.
export { REACTION_EMOJIS } from '@/lib/social';

const MENU_WIDTH = 236;
const MENU_OPTION_HEIGHT = 56;
const MENU_CHROME_HEIGHT = 86; // header + section padding
const HEADER_HEIGHT = 60; // PhotoHeader: 44pt buttons + vertical padding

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
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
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
  const [menuPosition, setMenuPosition] = useState(null);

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

  // Reactions for the selected photo; reset while switching photos.
  useEffect(() => {
    let cancelled = false;
    setReactions([]);
    setMyReaction(null);
    setReactionPickerVisible(false);

    if (!selectedPhotoId || !selectedPhotoCanComment) {
      return () => {};
    }

    fetchPhotoReactions(selectedPhotoId).then((data) => {
      if (cancelled) return;
      setReactions(reactionsFromGroups(data?.groups));
      setMyReaction(typeof data?.viewer_emoji === 'string' ? data.viewer_emoji : null);
    }).catch((error) => {
      console.error('Failed to load reactions for photo', selectedPhotoId, error);
    });

    return () => { cancelled = true; };
  }, [selectedPhotoId, selectedPhotoCanComment]);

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
    showToast('Photo unavailable.', 2500);
    goBackOrHome(router);
  }, [loading, photoSourceSettled, router, selectedPhoto, selectedPhotoId, showToast]);

  // One reaction per photo: `emoji` replaces yours, null removes it. Optimistic, rolled back on failure.
  const handleReact = useCallback(async (emoji) => {
    if (!selectedPhotoId) return;
    const prev = { reactions, my_reaction: myReaction };
    const next = applyReactionChange(reactions, myReaction, emoji);
    setReactions(next.reactions);
    setMyReaction(next.my_reaction);

    let ok = false;
    try {
      ok = await sendReaction(selectedPhotoId, emoji);
    } catch (error) {
      console.error('Failed to set reaction', error);
    }
    if (!ok && isMountedRef.current) {
      setReactions(prev.reactions);
      setMyReaction(prev.my_reaction);
      showToast('Failed to update reaction.', 2500);
    }
  }, [myReaction, reactions, selectedPhotoId, showToast]);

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
    const isLastPersistedPhoto = persistedPhotoCount <= 1;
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
  }, [executeDeleteSelectedPhoto, photos, selectedPhotoCanDelete, selectedPhotoDeletePending]);

  // Downloads the original file (no watermark) to the camera roll.
  const saveSelectedPhotoToLibrary = useCallback(async () => {
    const url = selectedPhoto?.file_url;
    if (!url || savingToLibrary) return;

    const { status } = await MediaLibrary.requestPermissionsAsync();
    if (status !== 'granted') {
      showToast('Camera roll access is required to save photos.', 2500);
      return;
    }

    setSavingToLibrary(true);
    const localUri = `${FileSystem.cacheDirectory}geo_save_${Date.now()}.jpg`;
    try {
      // TODO: Re-add a proper watermark; /photo/watermark is only kept for old app versions.
      const download = await FileSystem.downloadAsync(url, localUri);
      if (download?.status !== 200) {
        throw new Error(`Photo download failed with status ${download?.status}`);
      }
      await MediaLibrary.saveToLibraryAsync(download.uri);
      showToast('Saved to camera roll.', 2000);
    } catch (error) {
      console.error('Failed to save photo to library', error);
      showToast('Failed to save photo.', 2500);
    } finally {
      setSavingToLibrary(false);
      FileSystem.deleteAsync(localUri, { idempotent: true }).catch(() => {});
    }
  }, [selectedPhoto?.file_url, savingToLibrary, showToast]);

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
    comments.submit(text);
    composer.clear();
  }, [comments, composer]);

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
      />
    );
  }, [
    comments.toggleLike,
    composer.reply,
    currentUserHandle,
    expandedCommentIds,
    navigateToUserProfile,
    toggleCommentExpanded,
    user?.uid,
  ]);

  // The ••• menu: raw download and delete (only what applies to this photo).
  const menuOptions = useMemo(() => (selectedPhotoCanDelete ? [
    {
      id: 'save',
      label: 'Save photo',
      accessibilityLabel: 'Save photo to camera roll',
      iconName: 'file-download',
    },
    {
      id: 'delete',
      label: 'Delete',
      accessibilityLabel: 'Delete your photo',
      iconName: 'delete-outline',
      iconColor: colors.danger,
      textColor: colors.danger,
    },
  ] : []), [colors.danger, selectedPhotoCanDelete]);
  const menuSize = { width: MENU_WIDTH, height: MENU_CHROME_HEIGHT + menuOptions.length * MENU_OPTION_HEIGHT };

  // The menu drops from the ••• button at the top right.
  const openMenu = useCallback(() => {
    setMenuPosition({ left: windowWidth - MENU_WIDTH - space.s4, top: insets.top + HEADER_HEIGHT });
  }, [insets.top, windowWidth]);

  const handleMenuOption = useCallback((option) => {
    setMenuPosition(null);
    if (option?.id === 'save') void saveSelectedPhotoToLibrary();
    if (option?.id === 'delete') confirmDeleteSelectedPhoto();
  }, [confirmDeleteSelectedPhoto, saveSelectedPhotoToLibrary]);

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
        onOpenQuest={closePhotoDetail}
        onMore={menuOptions.length > 0 ? openMenu : null}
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
      <PressHoldActionMenu
        visible={Boolean(menuPosition)}
        position={menuPosition}
        menuSize={menuSize}
        titleLabel="Photo"
        title={selectedPhoto?.created_by_handle ? `@${selectedPhoto.created_by_handle}` : 'Photo'}
        sections={[{ id: 'actions', options: menuOptions }]}
        onOptionPress={handleMenuOption}
        onRequestClose={() => setMenuPosition(null)}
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
    hero: {
      gap: space.s3,
      marginBottom: space.s2,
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
