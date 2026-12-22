import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  FlatList,
  Pressable,
  RefreshControl,
  SafeAreaView,
  Share,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Image } from 'expo-image';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import {
  fetchChallengeByPinId,
  fetchPhotosByPinId,
} from '@/lib/api';
import {
  readPinMetaCache,
  readPinPhotosCache,
  writePinMetaCache,
  writePinPhotosCache,
} from '@/lib/pinChallengeCache';
import { claimNavigation, goBackOrHome } from '@/lib/navigation';
import {
  subscribeUploadQueue,
  syncQueuedPhotosForPin,
} from '@/lib/uploadQueue';
import BottomBar from '@/components/ui/BottomBar';
import AppHeader from '@/components/ui/AppHeader';
import { CTAButton } from '@/components/ui/Buttons';
import { Toast, useToast } from '@/components/ui/Toast';
import FriendPickerSheet from '@/components/challenge/FriendPickerSheet';
import { usePalette } from '@/hooks/usePalette';
import { PUBLIC_WEB_URL } from '@/lib/apiClient';
import { radii, shadows, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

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

const GRID_GAP = spacing.md;
// Roughly one screenful of 2-column 3:4 tiles; the rest load as they scroll in.
const PREFETCH_TILE_COUNT = 6;

function gridImageUrl(photo) {
  return photo?.thumb_url || photo?.file_url || null;
}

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

function getOptimisticUploadState(photo) {
  if (photo?.optimistic !== true) return null;
  const state = typeof photo?.upload_state === 'string' ? photo.upload_state.trim() : '';
  return state || 'pending';
}

function formatOptimisticUploadStateLabel(state) {
  switch (state) {
    case 'uploading':
      return 'Uploading';
    case 'finalizing':
      return 'Finalizing';
    case 'failed':
      return 'Failed';
    case 'pending':
    default:
      return 'Pending';
  }
}

function normalizeParamText(value) {
  if (typeof value !== 'string') return null;
  const normalized = value.trim();
  return normalized || null;
}

export default function ViewPhotoChallengeScreen() {
  const {
    pinId,
    message: promptParam,
    created_by_handle: handleParam,
    justUploaded: justUploadedParam,
  } = useLocalSearchParams();
  const justUploaded = justUploadedParam === '1' || justUploadedParam === 'true';
  const [serverPhotos, setServerPhotos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [challengeMeta, setChallengeMeta] = useState(null);
  const [sortMode, setSortMode] = useState(SORT_MODE_ELO);
  const [friendPickerVisible, setFriendPickerVisible] = useState(false);
  const serverPhotosRef = useRef([]);
  const loadInFlightRef = useRef(null);
  const ctaAnim = useRef(new Animated.Value(0)).current;
  const router = useRouter();
  // This screen can mount beneath a photo (feed -> photo with quest underneath); only act on navigation when focused.
  const isFocused = useIsFocused();
  const isFocusedRef = useRef(isFocused);
  isFocusedRef.current = isFocused;
  const { width: windowWidth } = useWindowDimensions();
  const tileWidth = Math.floor((windowWidth - spacing.md * 2 - GRID_GAP) / 2);
  const tileHeight = Math.round(tileWidth * 4 / 3);
  const { message: toastMessage, show: showToast } = useToast(3500);
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);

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
  const uploadVisuallyLocked = Boolean(uploadBlockedMessage);
  const photos = serverPhotos;
  const hasPendingPhotos = useMemo(
    () => photos.some((photo) => photo?.optimistic === true),
    [photos]
  );
  const sortedPhotos = useMemo(
    () => sortPhotos(photos, sortMode),
    [photos, sortMode]
  );
  const sortChipLabel = sortMode === SORT_MODE_ELO ? 'Elo Sorted' : 'Upload Date';

  useEffect(() => {
    serverPhotosRef.current = serverPhotos;
  }, [serverPhotos]);

  const loadPhotos = useCallback(({ showSpinner = true } = {}) => {
    if (!pinId) return Promise.resolve(false);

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
      try {
        const challenge = await fetchChallengeByPinId(pinId);
        if (cancelled) return;
        if (!challenge) {
          // Never pop a screen stacked above us (e.g. the photo opened on top of this quest).
          if (isFocusedRef.current) {
            showToast('This quest is unavailable.', 2500);
            router.back();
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
  }, [pinId, router, showToast]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadPhotos({ showSpinner: false });
    setRefreshing(false);
  }, [loadPhotos]);

  const uploadPhotoChallenge = useCallback(async () => {
    if (uploading) return;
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
    promptText,
    router,
    showToast,
    uploadBlockedMessage,
    uploading,
  ]);

  const onToggleSortMode = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    setSortMode((current) => current === SORT_MODE_ELO ? SORT_MODE_DATE : SORT_MODE_ELO);
  }, []);

  const handleShareChallenge = useCallback(async () => {
    if (!pinId) return;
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
  }, [pinId, promptText, showToast]);

  const handleOpenFriendPicker = useCallback(() => {
    if (!pinId) return;
    Haptics.selectionAsync().catch(() => {});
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
    <Pressable onPress={() => openPhotoDetail(item)} style={{ width: tileWidth, height: tileHeight }}>
      <View style={styles.galleryTile}>
        {/* TODO: For optimistic local file:// uploads, this memory-disk cache can persist the full-size queued image in SDImageCache. */}
        <Image
          source={{ uri: gridImageUrl(item) }}
          style={styles.galleryImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          recyclingKey={item?._id ? String(item._id) : item?.file_url}
          transition={120}
        />
        <View style={styles.galleryOverlay} />
        <View style={styles.galleryTileMeta}>
          <View style={styles.galleryHandleWrap}>
            <Text style={styles.galleryHandle} numberOfLines={1}>
              {item?.created_by_handle ? `@${item.created_by_handle}` : 'anon'}
            </Text>
          </View>
          {item?.optimistic ? (
            <View
              style={[
                styles.galleryStatusChip,
                item?.upload_state === 'failed'
                  ? styles.galleryStatusChipFailed
                  : styles.galleryStatusChipPending,
              ]}
            >
              <Text style={styles.galleryStatusText}>
                {formatOptimisticUploadStateLabel(getOptimisticUploadState(item))}
              </Text>
            </View>
          ) : (
            <View style={styles.galleryEloChip}>
              <MaterialIcons name="emoji-events" size={13} color={colors.primary} />
              <Text style={styles.galleryEloText}>
                {Number.isFinite(item?.global_elo) ? item.global_elo : 1000}
              </Text>
            </View>
          )}
        </View>
      </View>
    </Pressable>
  ), [colors.primary, openPhotoDetail, styles, tileHeight, tileWidth]);

  // Tiles are fixed-size, so rows can be measured without layout passes.
  const getRowLayout = useCallback((_data, index) => ({
    length: tileHeight + GRID_GAP,
    offset: spacing.md + (tileHeight + GRID_GAP) * index,
    index,
  }), [tileHeight]);

  return (
    <>
    <SafeAreaView style={styles.safe}>
      <AppHeader
        onBack={() => goBackOrHome(router)}
        backText={router?.canGoBack?.() ? 'Back' : 'Home'}
        title={promptText}
        subtitle={handleText ? `@${handleText}` : 'anon'}
      />
      <View style={styles.headerIconRow}>
        {justUploaded ? (
          <Animated.View
            style={{
              opacity: ctaAnim,
              transform: [
                { translateY: ctaAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) },
                { scale: ctaAnim.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) },
              ],
            }}
          >
            <Pressable
              onPress={handleOpenFriendPicker}
              style={({ pressed }) => [styles.challengeCta, pressed && styles.headerIconBtnPressed]}
              accessibilityRole="button"
              accessibilityLabel="Challenge a friend"
              testID="challenge-friend-cta"
            >
              <MaterialIcons name="send" size={18} color={colors.primaryTextOn} />
              <Text style={styles.challengeCtaText}>Challenge a friend</Text>
            </Pressable>
          </Animated.View>
        ) : (
          <Pressable
            onPress={handleOpenFriendPicker}
            style={({ pressed }) => [styles.sendIconBtn, pressed && styles.headerIconBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel="Challenge a friend"
            testID="challenge-friend-icon"
            hitSlop={8}
          >
            <MaterialIcons name="send" size={20} color={colors.primary} />
          </Pressable>
        )}
        <Pressable
          onPress={handleShareChallenge}
          style={({ pressed }) => [styles.headerIconBtn, pressed && styles.headerIconBtnPressed]}
          accessibilityRole="button"
          accessibilityLabel="Share challenge"
          hitSlop={8}
        >
          <MaterialIcons name="share" size={20} color={colors.primary} />
        </Pressable>
        <View style={styles.headerSpacer} />
        <Pressable
          onPress={onToggleSortMode}
          style={({ pressed }) => [styles.sortChip, pressed && styles.headerIconBtnPressed]}
          accessibilityRole="button"
          accessibilityLabel={sortMode === SORT_MODE_ELO ? 'Sorted by Elo' : 'Sorted by upload date'}
          hitSlop={8}
        >
          <MaterialIcons
            name={sortMode === SORT_MODE_ELO ? 'emoji-events' : 'schedule'}
            size={18}
            color={colors.primary}
          />
          <Text style={styles.sortChipText}>{sortChipLabel}</Text>
        </Pressable>
      </View>
      <View style={styles.container}>
        {loading ? (
          <ActivityIndicator size="large" color={colors.primary} style={{ marginTop: 24 }} />
        ) : (
          <FlatList
            data={sortedPhotos}
            keyExtractor={photoKey}
            numColumns={2}
            columnWrapperStyle={styles.galleryRow}
            contentContainerStyle={styles.listContent}
            getItemLayout={getRowLayout}
            initialNumToRender={6}
            maxToRenderPerBatch={6}
            windowSize={7}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
            ListEmptyComponent={(
              <View style={styles.emptyState}>
                <MaterialIcons name="photo-library" size={40} color={colors.textMuted} />
                <Text style={styles.emptyTitle}>No photos yet</Text>
              </View>
            )}
            renderItem={renderPhotoTile}
          />
        )}
      </View>

      <BottomBar>
        <CTAButton
          title="Upload Photo"
          onPress={uploadPhotoChallenge}
          disabled={uploading || !pinId}
          style={uploadVisuallyLocked ? styles.uploadButtonLocked : null}
          textStyle={uploadVisuallyLocked ? styles.uploadButtonLockedText : null}
        />
      </BottomBar>

      <Toast message={toastMessage} bottomOffset={140} />
    </SafeAreaView>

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

function createStyles(colors) {
  return StyleSheet.create({
    safe: { flex: 1, backgroundColor: colors.bg },
    uploadButtonLocked: {
      backgroundColor: colors.border,
      borderColor: colors.border,
      shadowOpacity: 0,
      elevation: 0,
    },
    uploadButtonLockedText: {
      color: colors.textMuted,
    },
    container: { flex: 1, backgroundColor: colors.surface },
    listContent: {
      paddingHorizontal: spacing.md,
      paddingTop: spacing.md,
      paddingBottom: 120,
    },
    headerIconRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      backgroundColor: colors.surface,
    },
    headerSpacer: {
      flex: 1,
    },
    challengeCta: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingHorizontal: spacing.md,
      height: 38,
      borderRadius: radii.round,
      backgroundColor: colors.primary,
      ...shadows.chip,
    },
    challengeCtaText: {
      ...textStyles.buttonSmall,
      color: colors.primaryTextOn,
    },
    sendIconBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.primary,
    },
    sortChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    sortChipText: {
      ...textStyles.chip,
      color: colors.text,
    },
    headerIconBtn: {
      padding: spacing.xs,
    },
    headerIconBtnPressed: {
      opacity: 0.5,
    },
    headerIconBtnDisabled: {
      opacity: 0.35,
    },
    pressed: {
      opacity: 0.7,
    },
    galleryRow: {
      gap: GRID_GAP,
      marginBottom: GRID_GAP,
    },
    galleryTile: {
      flex: 1,
      position: 'relative',
      borderRadius: 28,
      overflow: 'hidden',
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bg,
      ...shadows.chip,
    },
    galleryImage: {
      width: '100%',
      height: '100%',
      backgroundColor: colors.border,
    },
    galleryOverlay: {
      ...StyleSheet.absoluteFillObject,
      backgroundColor: 'rgba(26, 26, 26, 0.12)',
    },
    galleryTileMeta: {
      position: 'absolute',
      left: spacing.sm,
      right: spacing.sm,
      bottom: spacing.sm,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: spacing.sm,
    },
    galleryHandleWrap: {
      flex: 1,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.pill,
      backgroundColor: 'rgba(26, 26, 26, 0.54)',
    },
    galleryHandle: {
      ...textStyles.body3xsBold,
      color: '#FFFFFF',
      letterSpacing: 0.5,
    },
    galleryEloChip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.pill,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
    },
    galleryEloText: {
      ...textStyles.chipSmall,
      color: colors.text,
    },
    galleryStatusChip: {
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: radii.pill,
      borderWidth: 1,
    },
    galleryStatusChipPending: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
    },
    galleryStatusChipFailed: {
      backgroundColor: colors.bg,
      borderColor: colors.danger,
    },
    galleryStatusText: {
      ...textStyles.chipSmall,
      color: colors.text,
    },
    emptyState: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing['2xl'],
      gap: spacing.sm,
    },
    emptyTitle: {
      ...textStyles.title,
      color: colors.text,
    },

  });
}
