import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  RefreshControl,
  Share,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  fetchChallengeByPinId,
  fetchPhotosByPinId,
  saveQuest,
  unsaveQuest,
} from '@/lib/api';
import {
  readPinMetaCache,
  readPinPhotosCache,
  writePinMetaCache,
  writePinPhotosCache,
} from '@/lib/pinChallengeCache';
import { showGlobalToast } from '@/lib/globalToast';
import { claimNavigation, goBackOrHome } from '@/lib/navigation';
import { isPendingPinId, useResolvedPinId } from '@/lib/optimisticPins';
import {
  subscribeUploadQueue,
  syncQueuedPhotosForPin,
} from '@/lib/uploadQueue';
import Chip from '@/components/ui/Chip';
import IconButton from '@/components/ui/IconButton';
import ScreenHeader from '@/components/ui/ScreenHeader';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { Toast, useToast } from '@/components/ui/Toast';
import FriendPickerSheet from '@/components/challenge/FriendPickerSheet';
import PhotoTile, { gridImageUrl } from '@/components/quests/PhotoTile';
import QuestFab from '@/components/quests/QuestFab';
import QuestPageHeader from '@/components/quests/QuestPageHeader';
import FirstQuestHeader from '@/components/firstQuest/PageHeader';
import { AloneMosaic, EmptyTile, OwnTile } from '@/components/firstQuest/Tiles';
import { usePageGuide } from '@/components/firstQuest/usePageGuide';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { makeDailyWithToast } from '@/components/quests/makeDaily';
import { isAdminUid, isQuestSaved, setQuestSaved } from '@/components/quests/questModel';
import { PUBLIC_WEB_URL } from '@/lib/apiClient';
import { COPY } from '@/lib/firstQuest/guide';
import { firstQuestTiles, isFirstQuest } from '@/lib/firstQuest/quest';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

function parseDateMs(value) {
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

const SORT_MODE_ELO = 'elo';
const SORT_MODE_DATE = 'date';

function sortPhotos(rows, mode = SORT_MODE_ELO) {
  if (!Array.isArray(rows)) return [];
  return [...rows].sort((a, b) => {
    const aElo = Number.isFinite(a?.global_elo) ? a.global_elo : 1000;
    const bElo = Number.isFinite(b?.global_elo) ? b.global_elo : 1000;
    const aCreatedAtMs = parseDateMs(a?.createdAt);
    const bCreatedAtMs = parseDateMs(b?.createdAt);
    if (mode === SORT_MODE_DATE) {
      if (bCreatedAtMs !== aCreatedAtMs) return bCreatedAtMs - aCreatedAtMs;
      return bElo - aElo;
    }
    if (bElo !== aElo) return bElo - aElo;
    return bCreatedAtMs - aCreatedAtMs;
  });
}

function mergeServerPhotosWithPending(serverRows, localRows) {
  const normalizedServerRows = Array.isArray(serverRows) ? serverRows : [];
  const normalizedLocalRows = Array.isArray(localRows) ? localRows : [];
  const optimisticRows = normalizedLocalRows.filter((photo) => photo?.optimistic === true);

  if (optimisticRows.length === 0) {
    return normalizedServerRows;
  }

  const serverFileUrls = new Set(
    normalizedServerRows
      .map((photo) => (typeof photo?.file_url === 'string' ? photo.file_url : null))
      .filter(Boolean)
  );

  const pendingRows = optimisticRows.filter((photo) => {
    const remoteFileUrl = typeof photo?.remote_file_url === 'string' ? photo.remote_file_url : null;
    return !remoteFileUrl || !serverFileUrls.has(remoteFileUrl);
  });

  return [...pendingRows, ...normalizedServerRows];
}


const GRID_GAP = space.s3;
const GRID_PADDING = space.s5;
// Roughly one screenful of 2-column 3:4 tiles; the rest load as they scroll in.
const PREFETCH_TILE_COUNT = 6;

function photoKey(photo, index) {
  return photo?._id ? String(photo._id) : photo?.file_url || String(index);
}

function prefetchPhotoUrls(rows) {
  if (!Array.isArray(rows)) return;
  for (const row of rows.slice(0, PREFETCH_TILE_COUNT)) {
    const url = gridImageUrl(row);
    // Optimistic local file:// URLs are already on disk; prefetching would copy full-size images into SDImageCache.
    if (typeof url !== 'string' || !url || url.startsWith('file:')) continue;
    Image.prefetch(url).catch((error) => {
      console.warn('Failed to prefetch pin photo', error);
    });
  }
}

function normalizeParamText(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized || null;
}

export default function ViewPhotoChallengeScreen() {
  const {
    pinId: pinIdParam,
    message: promptParam,
    created_by_handle: handleParam,
    justUploaded: justUploadedParam,
  } = useLocalSearchParams();
  const justUploaded = justUploadedParam === '1' || justUploadedParam === 'true';
  // A quest you just created opens on a placeholder id; this becomes the real one once the upload lands.
  const pinId = useResolvedPinId(pinIdParam);
  const pinPending = isPendingPinId(pinId);
  const [serverPhotos, setServerPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [challengeMeta, setChallengeMeta] = useState(null);
  const [sortMode, setSortMode] = useState(SORT_MODE_ELO);
  const [friendPickerVisible, setFriendPickerVisible] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  // The header card (prompt + primary action) collapses into the floating button once it scrolls away.
  const [headerBottom, setHeaderBottom] = useState(0);
  const [showFab, setShowFab] = useState(false);
  const serverPhotosRef = useRef([]);
  const loadInFlightRef = useRef(null);
  const ctaAnim = useRef(new Animated.Value(0)).current;
  const router = useRouter();
  // This screen can mount beneath a photo (feed -> photo with quest underneath); only act on navigation when focused.
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const { width: windowWidth } = useWindowDimensions();
  const tileWidth = Math.floor((windowWidth - GRID_PADDING * 2 - GRID_GAP) / 2);
  const tileHeight = Math.round(tileWidth * 4 / 3);
  const { message: toastMessage, show: showToast } = useToast(3500);
  const colors = usePalette();
  const { user, friends } = useContext(AuthContext);

  const promptParamText = normalizeParamText(promptParam);
  const handleParamText = normalizeParamText(handleParam);
  const promptText = promptParamText || challengeMeta?.message || 'Prompt';
  const handleText = handleParamText || challengeMeta?.created_by_handle || null;

  const uploadBlockedMessage = useMemo(() => {
    if (!pinId) {
      return 'No valid challenge selected.';
    }
    if (!challengeMeta) {
      return 'Checking challenge access...';
    }
    return null;
  }, [challengeMeta, pinId]);
  const photos = serverPhotos;
  const hasPendingPhotos = useMemo(
    () => photos.some((photo) => photo?.optimistic === true),
    [photos]
  );
  const sortedPhotos = useMemo(
    () => sortPhotos(photos, sortMode),
    [photos, sortMode]
  );
  // Posted = the server says so, you just uploaded, or one of the photos (incl. queued ones) is yours.
  const hasPosted = justUploaded
    || challengeMeta?.viewer_has_uploaded === true
    || photos.some((photo) => photo?.optimistic === true || (user?.uid && photo?.created_by === user.uid));
  // A new user's first quest: no save, share or challenge, one photo each, and empty tiles while few have posted.
  const isFirst = isFirstQuest(pinId);
  const guide = usePageGuide({ isFirst, isFocused });
  const firstTiles = useMemo(
    () => (isFirst ? firstQuestTiles(sortedPhotos, user?.uid) : null),
    [isFirst, sortedPhotos, user?.uid]
  );
  const firstNote = !hasPosted || !firstTiles?.mine.length ? null : firstTiles.isAlone ? COPY.alone : COPY.others;
  const popIn = guide.isGuided ? guide.isShown : undefined;
  const meta = useMemo(() => {
    const friendUids = new Set((Array.isArray(friends) ? friends : []).map((friend) => friend?.uid));
    const friendPosters = new Set(photos.filter((photo) => friendUids.has(photo?.created_by)).map((photo) => photo.created_by));
    return [
      handleText ? `@${handleText}` : 'anon',
      photos.length === 1 ? '1 photo' : `${photos.length} photos`,
      friendPosters.size ? (friendPosters.size === 1 ? '1 friend' : `${friendPosters.size} friends`) : null,
    ].filter(Boolean).join(' · ');
  }, [friends, handleText, photos]);

  useEffect(() => {
    serverPhotosRef.current = serverPhotos;
  }, [serverPhotos]);

  const loadPhotos = useCallback(({ showSpinner = true } = {}) => {
    if (!pinId || isPendingPinId(pinId)) return Promise.resolve(false);

    async function fetchAndMergePhotos() {
      try {
        const [{ photos: cachedPhotos }, data] = await Promise.all([
          readPinPhotosCache(pinId, { ttlMs: Number.MAX_SAFE_INTEGER }),
          fetchPhotosByPinId(pinId),
        ]);
        const rows = Array.isArray(data) ? data : [];
        const localRows = Array.isArray(cachedPhotos) && cachedPhotos.length > 0
          ? cachedPhotos
          : serverPhotosRef.current;
        const mergedRows = mergeServerPhotosWithPending(rows, localRows);
        setServerPhotos(mergedRows);
        prefetchPhotoUrls(mergedRows);
        await writePinPhotosCache(pinId, mergedRows);
        return true;
      } catch (error) {
        console.error('Failed to fetch photos for pin', pinId, error);
        return false;
      }
    }

    // Mount, focus and pending-upload polling can all ask for a refresh at once; share one request.
    if (!loadInFlightRef.current) {
      loadInFlightRef.current = fetchAndMergePhotos().finally(() => {
        loadInFlightRef.current = null;
      });
    }
    if (!showSpinner) return loadInFlightRef.current;
    setLoading(true);
    return loadInFlightRef.current.finally(() => setLoading(false));
  }, [pinId]);

  useEffect(() => {
    let cancelled = false;

    async function hydrateAndLoad() {
      if (!pinId) {
        setServerPhotos([]);
        setLoading(false);
        return;
      }

      const { photos: cachedPhotos, hadCache, isFresh } = await readPinPhotosCache(pinId);
      if (hadCache && !cancelled) {
        setServerPhotos(Array.isArray(cachedPhotos) ? cachedPhotos : []);
        setLoading(false);
        prefetchPhotoUrls(cachedPhotos);
      }
      if (cancelled) return;

      if (!hadCache) {
        setLoading(true);
        await loadPhotos({ showSpinner: true });
        return;
      }

      if (!isFresh) {
        await loadPhotos({ showSpinner: false });
      }
    }

    hydrateAndLoad();

    return () => {
      cancelled = true;
    };
  }, [loadPhotos, pinId]);

  useEffect(() => {
    let cancelled = false;

    async function syncQueuedPhotos() {
      if (!pinId) return;
      const queuedPhotos = await syncQueuedPhotosForPin(pinId);
      if (cancelled || !Array.isArray(queuedPhotos)) return;
      setServerPhotos(queuedPhotos);
      prefetchPhotoUrls(queuedPhotos);
    }

    void syncQueuedPhotos();
    const unsubscribe = subscribeUploadQueue(() => {
      void syncQueuedPhotos();
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [pinId]);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      async function syncPhotosFromCache() {
        if (!pinId) return;
        const { photos: cachedPhotos, hadCache, isFresh } = await readPinPhotosCache(pinId);
        if (cancelled || !hadCache) return;
        setServerPhotos(Array.isArray(cachedPhotos) ? cachedPhotos : []);
        prefetchPhotoUrls(cachedPhotos);
        if (!isFresh) {
          await loadPhotos({ showSpinner: false });
        }
      }

      void syncPhotosFromCache();

      return () => {
        cancelled = true;
      };
    }, [loadPhotos, pinId])
  );

  useEffect(() => {
    if (!pinId || !hasPendingPhotos) return;
    const timeoutId = globalThis.setTimeout(() => {
      void loadPhotos({ showSpinner: false });
    }, 1500);

    return () => {
      globalThis.clearTimeout(timeoutId);
    };
  }, [hasPendingPhotos, loadPhotos, pinId]);

  useEffect(() => {
    let cancelled = false;

    async function loadChallengeMeta() {
      if (!pinId) {
        setChallengeMeta(null);
        return;
      }
      if (isPendingPinId(pinId)) return; // not on the server yet; the seeded cache is all there is
      try {
        const challenge = await fetchChallengeByPinId(pinId);
        if (cancelled) return;
        if (!challenge) {
          // Never pop a screen stacked above us (e.g. the photo opened on top of this quest).
          if (isFocusedRef.current) {
            showGlobalToast('This quest is unavailable.', 2500); // outlives this screen
            goBackOrHome(router);
          }
          return;
        }
        void writePinMetaCache(pinId, challenge);
        setChallengeMeta(challenge);
      } catch (error) {
        console.error('Failed to fetch challenge metadata for pin', pinId, error);
      }
    }

    async function hydrateAndLoadChallengeMeta() {
      if (!pinId) {
        setChallengeMeta(null);
        return;
      }

      const { meta: cachedMeta, hadCache, isFresh } = await readPinMetaCache(pinId);
      if (hadCache && cachedMeta && typeof cachedMeta === 'object' && !cancelled) {
        setChallengeMeta(cachedMeta);
      }
      if (cancelled) return;

      if (hadCache && isFresh) {
        return;
      }
      await loadChallengeMeta();
    }

    hydrateAndLoadChallengeMeta();

    return () => {
      cancelled = true;
    };
  }, [pinId, router]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadPhotos({ showSpinner: false });
    setRefreshing(false);
  }, [loadPhotos]);

  const uploadPhotoChallenge = useCallback(async () => {
    if (uploading) return;
    // A still-being-created quest has only a placeholder id; photos can't be queued against it yet.
    if (pinPending) {
      showToast('Still creating this quest...', 2000);
      return;
    }
    if (uploadBlockedMessage) {
      showToast(uploadBlockedMessage, 2500);
      return;
    }
    setUploading(true);
    router.push({
      pathname: '/upload',
      params: {
        prompt: promptText,
        pinId,
        created_by_handle: handleText || '',
      },
    });
    setUploading(false);
  }, [
    handleText,
    pinId,
    pinPending,
    promptText,
    router,
    showToast,
    uploadBlockedMessage,
    uploading,
  ]);

  const onToggleSortMode = useCallback(() => {
    setSortMode((current) => current === SORT_MODE_ELO ? SORT_MODE_DATE : SORT_MODE_ELO);
  }, []);

  const handleShareChallenge = useCallback(async () => {
    if (!pinId) return;
    if (pinPending) {
      showToast('Still creating this quest...', 2000);
      return;
    }
    const shareUrl = `${PUBLIC_WEB_URL}/view_photochallenge/${encodeURIComponent(pinId)}`;
    const message = promptText
      ? `Check out this SideQuest quest: "${promptText}"`
      : 'Check out this SideQuest quest.';

    try {
      await Share.share({
        title: 'View this quest on SideQuest',
        message,
        url: shareUrl,
      });
    } catch (error) {
      console.warn('Failed to share challenge', error);
      showToast('Unable to open share menu', 2500);
    }
  }, [pinId, pinPending, promptText, showToast]);

  const handleOpenFriendPicker = useCallback(() => {
    if (!pinId) return;
    setFriendPickerVisible(true);
  }, [pinId]);

  const handleChallengeSent = useCallback((friend) => {
    showToast(`Sent to ${friend.display_name || (friend.handle ? `@${friend.handle}` : 'friend')}`, 2000);
  }, [showToast]);

  // Entrance for the post-upload "Challenge a friend" CTA, played once the screen is visible.
  useEffect(() => {
    if (!justUploaded || !isFocused) return;
    Animated.spring(ctaAnim, {
      toValue: 1,
      delay: 250,
      friction: 6,
      tension: 80,
      useNativeDriver: true,
    }).start();
  }, [ctaAnim, isFocused, justUploaded]);

  useEffect(() => {
    if (!pinId) return undefined;
    let cancelled = false;
    isQuestSaved(String(pinId)).then((saved) => {
      if (!cancelled) setIsSaved(saved);
    });
    return () => {
      cancelled = true;
    };
  }, [pinId]);

  const handleToggleSave = useCallback(async () => {
    if (!pinId) return;
    if (pinPending) {
      showToast('Still creating this quest...', 2000);
      return;
    }
    const result = isSaved ? await unsaveQuest(pinId) : await saveQuest(pinId);
    if (!result?.success) {
      showToast(isSaved ? 'Unsave failed' : 'Save failed', 2500);
      return;
    }
    setIsSaved(!isSaved);
    setQuestSaved(String(pinId), !isSaved);
  }, [isSaved, pinId, pinPending, showToast]);

  const handleScroll = useCallback((event) => {
    const next = event.nativeEvent.contentOffset.y > headerBottom;
    setShowFab((current) => (current === next ? current : next));
  }, [headerBottom]);

  const handleHeaderLayout = useCallback((event) => {
    const { y, height } = event.nativeEvent.layout;
    setHeaderBottom(y + height);
  }, []);

  const openPhotoDetail = useCallback((photo) => {
    if (!photo?._id || !pinId || !claimNavigation()) return;
    router.push({
      pathname: '/view_photo',
      params: {
        pinId,
        photoId: String(photo._id),
        message: promptText || '',
        created_by_handle: handleText || '',
      },
    });
  }, [handleText, pinId, promptText, router]);

  const renderPhotoTile = useCallback(({ item }) => (
    <PhotoTile photo={item} width={tileWidth} height={tileHeight} onPress={openPhotoDetail} />
  ), [openPhotoDetail, tileHeight, tileWidth]);
  const renderFirstTile = ({ item, index }) => {
    const size = { width: tileWidth, height: tileHeight };
    if (item.empty) return <EmptyTile index={item.index} {...size} />;
    if (index === 0 && firstTiles.mine.length) return <OwnTile photo={item} {...size} onPress={openPhotoDetail} popIn={popIn} />;
    return renderPhotoTile({ item });
  };

  const ctaStyle = justUploaded ? {
    opacity: ctaAnim,
    transform: [
      { translateY: ctaAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
      { scale: ctaAnim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
    ],
  } : null;

  return (
    <>
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      {isFirst ? <FirstQuestHeader isPointing={guide.isPointing} /> : <ScreenHeader
        back
        safeArea
        right={(
          <>
            {isAdminUid(user?.uid) && !pinPending ? (
              <IconButton
                name="calendar.badge.plus"
                onPress={() => makeDailyWithToast(pinId, showToast)}
                accessibilityLabel="Make this a daily quest"
                testID="quest-daily-button"
              />
            ) : null}
            <IconButton
              name={isSaved ? 'bookmark.fill' : 'bookmark'}
              onPress={handleToggleSave}
              accessibilityLabel={isSaved ? 'Unsave quest' : 'Save quest'}
              testID="quest-save-button"
            />
            <IconButton
              name="square.and.arrow.up"
              onPress={handleShareChallenge}
              accessibilityLabel="Share challenge"
              testID="quest-share-button"
            />
          </>
        )}
      />}
      {loading ? (
        <ActivityIndicator size="large" color={colors.textMuted} style={{ marginTop: space.s6 }} />
      ) : (
        <FlatList
          data={isFirst ? (firstTiles.isAlone ? [] : firstTiles.tiles) : sortedPhotos}
          keyExtractor={photoKey}
          numColumns={2}
          columnWrapperStyle={{ gap: GRID_GAP, marginBottom: GRID_GAP }}
          contentContainerStyle={{ paddingHorizontal: GRID_PADDING, paddingBottom: space.s16 + space.s8 }}
          initialNumToRender={6}
          maxToRenderPerBatch={6}
          windowSize={7}
          onScroll={handleScroll}
          scrollEventThrottle={32}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.textMuted} />}
          ListHeaderComponent={(
            <View style={{ gap: space.s4, paddingBottom: space.s4 }}>
              <QuestPageHeader
                prompt={promptText}
                meta={meta}
                posted={hasPosted}
                onShoot={uploadPhotoChallenge}
                onChallenge={handleOpenFriendPicker}
                ctaStyle={ctaStyle}
                onLayout={handleHeaderLayout}
                isFirst={isFirst}
                note={firstNote}
              />
              {isFirst && !firstTiles.others.length ? null : <Chip
                label={sortMode === SORT_MODE_ELO ? 'Top' : 'New'}
                icon={sortMode === SORT_MODE_ELO ? 'trophy.fill' : 'clock'}
                onPress={onToggleSortMode}
                accessibilityLabel={sortMode === SORT_MODE_ELO ? 'Sorted by Elo' : 'Sorted by upload date'}
              />}
            </View>
          )}
          ListEmptyComponent={firstTiles?.isAlone ? (
            <AloneMosaic
              photo={firstTiles.mine[0]}
              width={windowWidth - GRID_PADDING * 2}
              gap={GRID_GAP}
              popIn={popIn}
              onPress={openPhotoDetail}
            />
          ) : (
            <View style={{ alignItems: 'center', gap: space.s3, paddingVertical: space.s8 }}>
              <IconSymbol name="photo.on.rectangle" size={36} color={colors.textMuted} />
              <Text style={[type.bodyStrong, { color: colors.textMuted }]}>No photos yet</Text>
            </View>
          )}
          renderItem={isFirst ? renderFirstTile : renderPhotoTile}
        />
      )}

      {isFirst ? null : <QuestFab
        visible={showFab}
        posted={hasPosted}
        onShoot={uploadPhotoChallenge}
        onChallenge={handleOpenFriendPicker}
      />}

      <Toast message={toastMessage} bottomOffset={96} />
    </View>

      <FriendPickerSheet
        visible={friendPickerVisible}
        pinId={pinId}
        prompt={promptText}
        onClose={() => setFriendPickerVisible(false)}
        onSent={handleChallengeSent}
      />
    </>
  );
}
