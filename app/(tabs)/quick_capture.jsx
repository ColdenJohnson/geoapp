import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  useWindowDimensions,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCameraPermission } from 'react-native-vision-camera';

import CameraPermissionGate from '@/components/camera/CameraPermissionGate';
import CapturePreview from '@/components/camera/CapturePreview';
import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { useKeyboardInset } from '@/components/camera/useKeyboardInset';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import PressableScale from '@/components/ui/PressableScale';
import { Toast, useToast } from '@/components/ui/Toast';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { fetchRankedQuests } from '@/lib/api';
import {
  MAX_CAPTURE_DRAFTS,
  captureFileExists,
  listCaptureDrafts,
  markDraftClosed,
  markDraftOpen,
  removeCaptureDraft,
  saveCaptureDraft,
} from '@/lib/captureDrafts';
import { success as hapticSuccess } from '@/lib/haptics';
import { buildViewPhotoChallengeRoute, goBackOrHome } from '@/lib/navigation';
import { prefetchPostUploadDuels } from '@/lib/postUploadDuels';
import { readRankedQuestCache } from '@/lib/questCache';
import { filterChallengesByPrompt, isQuestSearchReady, normalizeQuestSearchText } from '@/lib/questSearch';
import { enqueueAddPhotoUpload, enqueueNewChallengeUpload, waitForUploadQueueItem } from '@/lib/uploadQueue';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const MAX_LEN = 50;
const JOIN_SUGGESTION_COUNT = 4;
const DRAFT_THUMB = 38;

function normalizeRankedQuest(pin, index) {
  const pinId = pin?._id ? String(pin._id) : `challenge-${index}`;
  const prompt = typeof pin?.message === 'string' && pin.message.trim()
    ? pin.message.trim()
    : 'Untitled challenge';
  const creatorHandleRaw = typeof pin?.created_by_handle === 'string' && pin.created_by_handle.trim()
    ? pin.created_by_handle.trim().replace(/^@/, '')
    : '';
  const topPhoto = pin?.top_global_photo;
  const teaserPhoto = [topPhoto?.thumb_url, topPhoto?.file_url, pin?.most_recent_photo_url]
    .find((url) => typeof url === 'string' && url) || null;

  return {
    pinId,
    prompt,
    creatorHandleRaw,
    teaserPhoto,
  };
}

// Quests tab cache entries are already normalized with the same field names.
function fromCachedQuest(challenge) {
  return {
    pinId: String(challenge.pinId),
    prompt: typeof challenge.prompt === 'string' && challenge.prompt ? challenge.prompt : 'Untitled challenge',
    creatorHandleRaw: typeof challenge.creatorHandleRaw === 'string' ? challenge.creatorHandleRaw : '',
    teaserPhoto: typeof challenge.teaserPhoto === 'string' ? challenge.teaserPhoto : null,
  };
}

export default function QuickCaptureScreen({ initialUri = null }) {
  const [uri, setUri] = useState(initialUri);
  const [draftId, setDraftId] = useState(null);
  const [drafts, setDrafts] = useState([]);
  const [mode, setMode] = useState('existing');
  const [message, setMessage] = useState('');
  const [showEmptyMessageError, setShowEmptyMessageError] = useState(false);
  const [questSearchInput, setQuestSearchInput] = useState('');
  const [forceQuestSearch, setForceQuestSearch] = useState(false);
  const [rankedQuests, setRankedQuests] = useState([]);
  const [questsLoading, setQuestsLoading] = useState(false);
  const [selectedQuestPinId, setSelectedQuestPinId] = useState('');
  const [uploading, setUploading] = useState(false);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { height: windowHeight } = useWindowDimensions();
  const { hasPermission, requestPermission } = useCameraPermission();
  const { user, profile, applyUploadResult, celebrateChallengeCompletions } = useContext(AuthContext);
  const uid = user?.uid || null;
  const hasPhoto = !!uri;
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { message: toastMessage } = useToast(3000);
  const isMounted = useRef(true);
  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const photoStageHeight = useRef(0);
  const keyboardInset = useKeyboardInset();
  const [inputFocused, setInputFocused] = useState(false);
  // The photo shrinks to a compact card so the quest list stays within reach on small phones.
  const previewHeight = Math.min(300, Math.max(200, Math.round(windowHeight * 0.3)));
  const hasMessage = message.trim().length > 0;
  const isAtMaxLength = message.length >= MAX_LEN;

  const normalizedQuestSearchInput = useMemo(
    () => normalizeQuestSearchText(questSearchInput),
    [questSearchInput]
  );
  const liveQuestSearchEnabled = useMemo(
    () => isQuestSearchReady(questSearchInput),
    [questSearchInput]
  );
  const questSearchEnabled = normalizedQuestSearchInput.length > 0 && (forceQuestSearch || liveQuestSearchEnabled);
  const visibleQuests = useMemo(() => (
    questSearchEnabled
      ? filterChallengesByPrompt(rankedQuests, questSearchInput)
      : rankedQuests
  ), [questSearchEnabled, questSearchInput, rankedQuests]);
  const selectedQuest = useMemo(
    () => rankedQuests.find((quest) => quest.pinId === selectedQuestPinId) || null,
    [selectedQuestPinId, rankedQuests]
  );

  // Warm the post-upload vote pair for this quest so /vote_now opens instantly.
  useEffect(() => {
    if (selectedQuestPinId) prefetchPostUploadDuels(selectedQuestPinId).catch(() => {});
  }, [selectedQuestPinId]);
  const createSuggestionsQuests = useMemo(() => {
    const base = isQuestSearchReady(message)
      ? filterChallengesByPrompt(rankedQuests, message)
      : rankedQuests;
    return base.slice(0, JOIN_SUGGESTION_COUNT);
  }, [message, rankedQuests]);

  useEffect(() => () => {
    isMounted.current = false;
  }, []);

  // The open draft must not be evicted by a capture elsewhere while it's on screen.
  useEffect(() => {
    if (!draftId) return undefined;
    markDraftOpen(draftId);
    return () => markDraftClosed(draftId);
  }, [draftId]);

  // Cache-first: show the Quests tab's cached list instantly (works offline), then refresh in the
  // background. A failed or empty refresh keeps whatever is already on screen.
  useEffect(() => {
    if (!hasPhoto) return undefined;
    let cancelled = false;
    setQuestsLoading(true);
    (async () => {
      const cached = await readRankedQuestCache(uid);
      if (!cancelled && cached?.challenges?.length) {
        setRankedQuests((current) => (current.length ? current : cached.challenges.map(fromCachedQuest)));
      }
      const rows = await fetchRankedQuests({ includeRankingDebug: true }).catch(() => []);
      if (cancelled) return;
      const fresh = Array.isArray(rows) ? rows.map(normalizeRankedQuest).filter((quest) => quest.pinId) : [];
      if (fresh.length) {
        setRankedQuests(fresh);
      }
    })()
      .catch((error) => console.warn('Failed to load quick capture quests', error))
      .finally(() => {
        if (!cancelled) setQuestsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hasPhoto, uid]);

  const refreshDrafts = useCallback(() => {
    listCaptureDrafts()
      .then((items) => { if (isMounted.current) setDrafts(items); })
      .catch((error) => console.warn('Failed to list capture drafts', error));
  }, []);

  useEffect(() => {
    if (!hasPhoto) refreshDrafts();
  }, [hasPhoto, refreshDrafts, uid]);

  const scrollToForm = useCallback(() => {
    if (photoStageHeight.current > 0) {
      scrollRef.current?.scrollTo({ y: photoStageHeight.current + space.s3, animated: false });
    }
  }, []);

  const handleInputFocus = useCallback(() => {
    setInputFocused(true);
    scrollToForm();
  }, [scrollToForm]);
  const handleInputBlur = useCallback(() => setInputFocused(false), []);

  // Scroll once the keyboard has actually arrived (its inset is then part of the content), so the
  // field is lifted above it every time, not only when the keyboard happened to be up already.
  useEffect(() => {
    if (inputFocused && keyboardInset > 0) scrollToForm();
  }, [inputFocused, keyboardInset, scrollToForm]);

  // Keyboard gone (dismissed, or the Create/Join switch blurred the field): don't leave the preview
  // scrolled up under the status bar.
  const keyboardWasUp = useRef(false);
  useEffect(() => {
    if (keyboardInset > 0) {
      keyboardWasUp.current = true;
    } else if (keyboardWasUp.current) {
      keyboardWasUp.current = false;
      scrollRef.current?.scrollTo({ y: 0, animated: true });
    }
  }, [keyboardInset]);

  // Every capture (or resumed draft) starts from a clean form: the tab stays mounted, so state from
  // the previous photo (notably the last joined quest) must never carry over as a pre-selection.
  const openPhoto = useCallback((photoUri, nextDraftId) => {
    setMode('existing');
    setSelectedQuestPinId('');
    setQuestSearchInput('');
    setForceQuestSearch(false);
    setInputFocused(false);
    setMessage('');
    setShowEmptyMessageError(false);
    setDraftId(nextDraftId);
    setUri(photoUri);
  }, []);

  const handlePhotoCaptured = useCallback(async (photoUri) => {
    // Persist right away so the photo survives an app kill before it is submitted.
    const draft = await saveCaptureDraft(photoUri).catch((error) => {
      console.warn('Failed to save capture draft', error);
      return null;
    });
    if (!isMounted.current) return;
    openPhoto(draft?.uri || photoUri, draft?.id || null);
  }, [openPhoto]);

  const handleDiscardPhoto = useCallback(() => {
    if (draftId) void removeCaptureDraft(draftId);
    setDraftId(null);
    setUri(null);
  }, [draftId]);

  const handleDiscardDraft = useCallback((id) => {
    setDrafts((current) => current.filter((draft) => draft.id !== id));
    void removeCaptureDraft(id);
  }, []);

  // The photo file can disappear before submit (OS cleanup); say so instead of a vague queue error.
  const ensurePhotoFile = useCallback(async () => {
    if (await captureFileExists(uri)) return true;
    Alert.alert('Photo missing', 'This photo is no longer available. Please take it again.');
    handleDiscardPhoto();
    return false;
  }, [handleDiscardPhoto, uri]);

  // The queue holds its own copy once enqueued, so the draft can go.
  const finishSubmittedPhoto = useCallback(() => {
    if (draftId) void removeCaptureDraft(draftId);
    setDraftId(null);
    setSelectedQuestPinId('');
    setUri(null);
  }, [draftId]);

  const handleMessageChange = useCallback((value) => {
    setMessage(value);
    if (showEmptyMessageError) {
      setShowEmptyMessageError(false);
    }
  }, [showEmptyMessageError]);

  const handleQuestSearchInputChange = useCallback((value) => {
    setQuestSearchInput(value);
    if (!normalizeQuestSearchText(value)) {
      setForceQuestSearch(false);
    }
  }, []);

  const handleQuestSearchSubmit = useCallback(() => {
    if (!normalizedQuestSearchInput) return;
    setForceQuestSearch(true);
  }, [normalizedQuestSearchInput]);

  const handleCreateQuest = useCallback(async () => {
    if (!uri || uploading) return;
    const trimmed = message.trim();
    if (!trimmed) {
      setShowEmptyMessageError(true);
      setMessage('');
      inputRef.current?.focus();
      return;
    }
    if (!(await ensurePhotoFile())) return;

    setUploading(true);
    try {
      const createdByHandle = typeof profile?.handle === 'string' && profile.handle ? profile.handle : '';
      const queuedItem = await enqueueNewChallengeUpload({
        sourceUri: uri,
        message: trimmed,
        createdByHandle: createdByHandle || null,
      });
      hapticSuccess();

      void waitForUploadQueueItem(queuedItem.id)
        .then((result) => { void applyUploadResult?.(result); })
        .catch((queueError) => {
          console.warn('New challenge upload failed in background', queueError);
        });

      finishSubmittedPhoto();
      // Land on the new quest right away: its real pinId only exists once the upload lands, so the
      // page opens on the queue item's placeholder id and switches over by itself (lib/optimisticPins).
      router.navigate('/(tabs)/active_challenges');
      router.push(buildViewPhotoChallengeRoute({
        pinId: queuedItem.pendingPinId,
        message: trimmed,
        createdByHandle,
        justUploaded: true,
      }));
      // New quest: no photos to compare yet, so the vote uses a generic pair.
      router.push('/vote_now');
    } catch (error) {
      console.error('Failed to queue new challenge', error);
      Alert.alert('Upload failed', 'Unable to queue this challenge right now. Please try again.');
    } finally {
      if (isMounted.current) {
        setUploading(false);
      }
    }
  }, [applyUploadResult, ensurePhotoFile, finishSubmittedPhoto, message, profile?.handle, router, uploading, uri]);

  const handleAddToQuest = useCallback(async () => {
    if (!uri || uploading || !selectedQuest) return;
    if (!(await ensurePhotoFile())) return;
    setUploading(true);
    try {
      const queuedItem = await enqueueAddPhotoUpload({
        sourceUri: uri,
        pinId: selectedQuest.pinId,
        createdByHandle:
          typeof profile?.handle === 'string' && profile.handle
            ? profile.handle
            : 'you',
        queueId: `quick-upload-${selectedQuest.pinId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
      hapticSuccess();
      celebrateChallengeCompletions?.(queuedItem.completedChallengeIds?.length);

      void waitForUploadQueueItem(queuedItem.id)
        .then((result) => {
          void applyUploadResult?.(result);
        })
        .catch((queueError) => {
          console.warn('Failed waiting for quick capture upload completion', queueError);
        });

      finishSubmittedPhoto();
      router.navigate('/(tabs)/active_challenges');
      router.push(buildViewPhotoChallengeRoute({
        pinId: selectedQuest.pinId,
        message: selectedQuest.prompt,
        createdByHandle: selectedQuest.creatorHandleRaw || '',
        justUploaded: true,
      }));
      router.push({ pathname: '/vote_now', params: { pinId: selectedQuest.pinId } });
    } catch (error) {
      console.error('Failed to queue quick capture photo', error);
      Alert.alert('Upload failed', 'Unable to queue this photo right now. Please try again.');
    } finally {
      if (isMounted.current) {
        setUploading(false);
      }
    }
  }, [applyUploadResult, celebrateChallengeCompletions, ensurePhotoFile, finishSubmittedPhoto, profile?.handle, router, selectedQuest, uploading, uri]);

  const renderCamera = () => (
    <ChallengeCameraStage
      onPhotoCaptured={handlePhotoCaptured}
      disabled={uploading}
      onClose={() => goBackOrHome(router)}
      bottomLeft={drafts.length > 0 ? (
        <View style={styles.draftTray} testID="capture-draft-tray">
          {drafts.slice(0, MAX_CAPTURE_DRAFTS).map((draft) => (
            <PressableScale
              key={draft.id}
              onPress={() => openPhoto(draft.uri, draft.id)}
              style={styles.draftThumb}
              accessibilityLabel="Resume draft photo"
              testID={`capture-draft-${draft.id}`}
            >
              <Image source={{ uri: draft.uri }} style={styles.draftThumbImage} contentFit="cover" cachePolicy="none" />
              <PressableScale
                onPress={() => handleDiscardDraft(draft.id)}
                style={styles.draftDiscard}
                hitSlop={8}
                accessibilityLabel="Discard draft photo"
                testID={`capture-draft-discard-${draft.id}`}
              >
                <IconSymbol name="xmark" size={8} color="#FFFFFF" weight="bold" />
              </PressableScale>
            </PressableScale>
          ))}
        </View>
      ) : null}
    />
  );

  const renderModeToggle = () => (
    <View style={styles.modeToggle}>
      {[
        { id: 'create', label: 'Create' },
        { id: 'existing', label: 'Join' },
      ].map((option) => {
        const selected = mode === option.id;
        return (
          <PressableScale
            key={option.id}
            onPress={() => setMode(option.id)}
            style={[styles.modeToggleOption, selected && styles.modeToggleOptionSelected]}
            accessibilityState={{ selected }}
            testID={`quick-capture-mode-${option.id}`}
          >
            <Text style={[styles.modeToggleText, { color: selected ? colors.text : colors.textMuted }]}>
              {option.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );

  const renderQuestRow = (quest, onPress) => {
    const selected = selectedQuestPinId === quest.pinId;
    return (
      <PressableScale
        key={quest.pinId}
        onPress={() => onPress(quest)}
        scaleTo={0.98}
        style={[styles.questRow, selected && styles.questRowSelected]}
        accessibilityState={{ selected }}
        testID={`quick-capture-quest-${quest.pinId}`}
      >
        <View style={styles.questThumb}>
          {quest.teaserPhoto ? (
            <Image source={{ uri: quest.teaserPhoto }} style={styles.questThumbImage} contentFit="cover" />
          ) : (
            <IconSymbol name="camera.fill" size={18} color={colors.textMuted} />
          )}
        </View>
        <Text style={styles.questPrompt} numberOfLines={2}>{quest.prompt}</Text>
        <IconSymbol
          name={selected ? 'checkmark.circle.fill' : 'circle'}
          size={24}
          color={selected ? colors.accent : colors.divider}
        />
      </PressableScale>
    );
  };

  const renderQuestList = (quests, onPress) => (
    <View style={styles.questList}>
      {quests.map((quest, index) => (
        <React.Fragment key={quest.pinId}>
          {index > 0 ? <View style={styles.questDivider} /> : null}
          {renderQuestRow(quest, onPress)}
        </React.Fragment>
      ))}
    </View>
  );

  const renderCreateForm = () => (
    <View style={styles.formBlock}>
      <TextInput
        ref={inputRef}
        value={message}
        onChangeText={handleMessageChange}
        onFocus={handleInputFocus}
        onBlur={handleInputBlur}
        placeholder="Name your quest"
        placeholderTextColor={showEmptyMessageError ? colors.danger : colors.textMuted}
        selectionColor={colors.accent}
        maxLength={MAX_LEN}
        returnKeyType="done"
        blurOnSubmit
        onSubmitEditing={Keyboard.dismiss}
        style={[styles.promptInput, isAtMaxLength && styles.inputMaxed]}
        textAlignVertical="top"
        multiline
        testID="quick-capture-prompt-input"
      />
      <PillButton
        label="Create"
        onPress={handleCreateQuest}
        disabled={!hasMessage || uploading}
        loading={uploading}
        haptic={null}
        testID="quick-capture-create-submit"
      />
      {createSuggestionsQuests.length > 0 && (
        <View style={styles.createSuggestions}>
          <Text style={styles.sectionLabel}>Or join</Text>
          {renderQuestList(createSuggestionsQuests, (q) => {
            setSelectedQuestPinId(q.pinId);
            setQuestSearchInput(message);
            setMode('existing');
          })}
        </View>
      )}
    </View>
  );

  const renderQuestSearch = () => (
    <View style={styles.formBlock}>
      <PillButton
        label="Join"
        onPress={handleAddToQuest}
        disabled={!selectedQuest || uploading}
        loading={uploading}
        haptic={null}
        testID="quick-capture-join-submit"
      />
      <View style={styles.searchRow}>
        <IconSymbol name="magnifyingglass" size={18} color={colors.textMuted} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search quests"
          value={questSearchInput}
          onChangeText={handleQuestSearchInputChange}
          onFocus={handleInputFocus}
          onBlur={handleInputBlur}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={handleQuestSearchSubmit}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          cursorColor={colors.text}
          testID="quick-capture-search-input"
        />
      </View>
      {visibleQuests.length > 0 ? (
        renderQuestList(visibleQuests.slice(0, JOIN_SUGGESTION_COUNT), (q) => setSelectedQuestPinId(q.pinId))
      ) : questsLoading ? (
        <View style={styles.centeredState}>
          <ActivityIndicator size="small" color={colors.textMuted} />
        </View>
      ) : (
        <View style={styles.centeredState}>
          <Text style={styles.stateText}>No quests found</Text>
        </View>
      )}
    </View>
  );

  if (!hasPermission) {
    return <CameraPermissionGate onRequest={requestPermission} />;
  }

  if (!uri) return renderCamera();

  return (
    <View style={styles.root}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <View style={styles.container}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingTop: insets.top + space.s2, paddingBottom: space.s4 + (keyboardInset > 0 ? keyboardInset : insets.bottom) },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View onLayout={(e) => { photoStageHeight.current = e.nativeEvent.layout.height; }}>
              <CapturePreview
                uri={uri}
                onDiscard={handleDiscardPhoto}
                discardTestID="quick-capture-discard"
                style={{ height: previewHeight, alignSelf: 'center' }}
              />
            </View>
            {renderModeToggle()}
            {mode === 'create' ? renderCreateForm() : renderQuestSearch()}
          </ScrollView>
          <Toast message={toastMessage} bottomOffset={space.s4 + insets.bottom} />
        </View>
      </TouchableWithoutFeedback>
    </View>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.canvas },
    container: { flex: 1, backgroundColor: colors.canvas },
    scrollContent: { flexGrow: 1, gap: space.s4, paddingHorizontal: space.s5 },
    modeToggle: {
      flexDirection: 'row',
      borderRadius: radii.full,
      backgroundColor: colors.surface,
      padding: space.s1,
    },
    modeToggleOption: {
      flex: 1,
      height: 40,
      borderRadius: radii.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    modeToggleOptionSelected: { backgroundColor: colors.chip },
    modeToggleText: { ...type.label },
    formBlock: { gap: space.s3 },
    promptInput: {
      width: '100%',
      minHeight: 76,
      ...type.bodyStrong,
      fontSize: 18,
      backgroundColor: colors.surface,
      borderRadius: radii.group,
      paddingHorizontal: space.s4,
      paddingTop: space.s4,
      paddingBottom: space.s4,
      color: colors.text,
    },
    inputMaxed: { color: colors.danger },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s2,
      height: 44,
      paddingHorizontal: space.s4,
      borderRadius: radii.full,
      backgroundColor: colors.surface,
    },
    searchInput: { flex: 1, height: 44, ...type.body, color: colors.text, paddingVertical: 0 },
    questList: { borderRadius: radii.group, backgroundColor: colors.surface, overflow: 'hidden' },
    questDivider: { height: StyleSheet.hairlineWidth, marginLeft: 72, backgroundColor: colors.divider },
    centeredState: { alignItems: 'center', justifyContent: 'center', paddingVertical: space.s6 },
    stateText: { ...type.meta, color: colors.textMuted, textAlign: 'center' },
    questRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: space.s3,
      paddingVertical: space.s3,
      paddingHorizontal: space.s3,
    },
    questRowSelected: { backgroundColor: colors.surfaceRaised },
    questThumb: {
      width: 48,
      height: 48,
      borderRadius: radii.media / 1.5,
      overflow: 'hidden',
      backgroundColor: colors.chip,
      alignItems: 'center',
      justifyContent: 'center',
    },
    questThumbImage: { width: '100%', height: '100%' },
    questPrompt: { flex: 1, ...type.bodyStrong, color: colors.text },
    createSuggestions: { gap: space.s2, marginTop: space.s2 },
    sectionLabel: { ...type.meta, color: colors.textMuted, paddingHorizontal: space.s2 },
    // Drafts sit beside the shutter on the black camera backdrop (no themed colors there).
    draftTray: { flexDirection: 'row', gap: space.s1 + 1 },
    draftThumb: { width: DRAFT_THUMB, height: DRAFT_THUMB, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255,255,255,0.28)' },
    draftThumbImage: { width: '100%', height: '100%', borderRadius: 12 },
    draftDiscard: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: 'rgba(40,40,43,0.95)',
      alignItems: 'center',
      justifyContent: 'center',
    },
  });
}
