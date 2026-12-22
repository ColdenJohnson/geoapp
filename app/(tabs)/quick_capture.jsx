import * as Haptics from 'expo-haptics';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { FontAwesome6, MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useCameraPermission } from 'react-native-vision-camera';

import ChallengeCameraStage from '@/components/camera/ChallengeCameraStage';
import { CTAButton } from '@/components/ui/Buttons';
import { createFormStyles } from '@/components/ui/FormStyles';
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
import { buildViewPhotoChallengeRoute, goBackOrHome } from '@/lib/navigation';
import { prefetchPostUploadDuels } from '@/lib/postUploadDuels';
import { readRankedQuestCache } from '@/lib/questCache';
import { filterChallengesByPrompt, isQuestSearchReady, normalizeQuestSearchText } from '@/lib/questSearch';
import { enqueueAddPhotoUpload, enqueueNewChallengeUpload, waitForUploadQueueItem } from '@/lib/uploadQueue';
import { radii, spacing } from '@/theme/tokens';
import { textStyles } from '@/theme/typography';

const MAX_LEN = 50;
const JOIN_SUGGESTION_COUNT = 4;
const PHOTO_ASPECT_RATIO = 3 / 4;
const BACK_BUTTON_HEIGHT = 20 + spacing.xs * 2;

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
  const { hasPermission, requestPermission } = useCameraPermission();
  const { user, profile, applyUploadResult, celebrateChallengeCompletions } = useContext(AuthContext);
  const uid = user?.uid || null;
  const hasPhoto = !!uri;
  const colors = usePalette();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const formStyles = useMemo(() => createFormStyles(colors), [colors]);
  const { message: toastMessage } = useToast(3000);
  const isMounted = useRef(true);
  const inputRef = useRef(null);
  const scrollRef = useRef(null);
  const photoStageHeight = useRef(0);
  const backButtonClearance = insets.top + spacing.sm + BACK_BUTTON_HEIGHT + spacing.sm;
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
      scrollRef.current?.scrollTo({ y: photoStageHeight.current + spacing.md, animated: false });
    }
  }, []);

  const renderBackButton = () => (
    <Pressable
      onPress={() => goBackOrHome(router)}
      style={[styles.backButton, { top: insets.top + spacing.sm }]}
      hitSlop={10}
    >
      <MaterialIcons name="arrow-back" size={20} color={colors.text} />
      <Text style={styles.backText}>Back</Text>
    </Pressable>
  );

  // Every capture (or resumed draft) starts from a clean form: the tab stays mounted, so state from
  // the previous photo (notably the last joined quest) must never carry over as a pre-selection.
  const openPhoto = useCallback((photoUri, nextDraftId) => {
    setMode('existing');
    setSelectedQuestPinId('');
    setQuestSearchInput('');
    setForceQuestSearch(false);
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

    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
    setUploading(true);
    try {
      const queuedItem = await enqueueNewChallengeUpload({
        sourceUri: uri,
        message: trimmed,
      });

      void waitForUploadQueueItem(queuedItem.id)
        .then((result) => { void applyUploadResult?.(result); })
        .catch((queueError) => {
          console.warn('New challenge upload failed in background', queueError);
        });

      finishSubmittedPhoto();
      // The new quest's pinId only exists once the upload lands, so this goes to the Quests tab.
      router.navigate('/(tabs)/active_challenges');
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
  }, [applyUploadResult, ensurePhotoFile, finishSubmittedPhoto, message, router, uploading, uri]);

  const handleAddToQuest = useCallback(async () => {
    if (!uri || uploading || !selectedQuest) return;
    if (!(await ensurePhotoFile())) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid).catch(() => {});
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
    <View
      style={[
        styles.content,
        {
          paddingTop: backButtonClearance,
          paddingBottom: spacing.sm + insets.bottom,
        },
      ]}
    >
      <ChallengeCameraStage
        helperText=""
        onPhotoCaptured={handlePhotoCaptured}
        disabled={uploading}
      />
      {drafts.length > 0 ? (
        <View style={[styles.draftTray, { top: insets.top + spacing.sm }]} testID="capture-draft-tray">
          {drafts.slice(0, MAX_CAPTURE_DRAFTS).map((draft) => (
            <Pressable
              key={draft.id}
              onPress={() => openPhoto(draft.uri, draft.id)}
              style={styles.draftThumb}
              accessibilityLabel="Resume draft photo"
              testID={`capture-draft-${draft.id}`}
            >
              <Image source={{ uri: draft.uri }} style={styles.draftThumbImage} contentFit="cover" cachePolicy="none" />
              <Pressable
                onPress={() => handleDiscardDraft(draft.id)}
                style={styles.draftDiscard}
                hitSlop={8}
                accessibilityLabel="Discard draft photo"
                testID={`capture-draft-discard-${draft.id}`}
              >
                <FontAwesome6 name="xmark" size={9} color="#FFFFFF" />
              </Pressable>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  const renderPreview = () => (
    <View style={styles.stage} onLayout={(e) => { photoStageHeight.current = e.nativeEvent.layout.height; }}>
      <View style={styles.card}>
        {/* Full-size local capture: memory-only so it is never written into the disk image cache. */}
        <Image source={{ uri }} style={styles.photo} contentFit="cover" cachePolicy="memory" />
        <View style={[StyleSheet.absoluteFillObject, styles.cardOverlay]} pointerEvents="none" />
        <Pressable style={styles.closeButton} onPress={handleDiscardPhoto} hitSlop={12} testID="quick-capture-discard">
          <FontAwesome6 name="xmark" size={18} color="#FFFFFF" />
        </Pressable>
      </View>
    </View>
  );

  const renderModeToggle = () => (
    <View style={styles.modeToggle}>
      {[
        { id: 'create', label: 'Create' },
        { id: 'existing', label: 'Join' },
      ].map((option) => {
        const selected = mode === option.id;
        return (
          <Pressable
            key={option.id}
            onPress={() => setMode(option.id)}
            style={({ pressed }) => [
              styles.modeToggleOption,
              selected && styles.modeToggleOptionSelected,
              pressed && !selected ? styles.modeToggleOptionPressed : null,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            testID={`quick-capture-mode-${option.id}`}
          >
            <Text style={[
              styles.modeToggleText,
              selected && styles.modeToggleTextSelected,
            ]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );

  const renderQuestRow = (quest, onPress) => {
    const selected = selectedQuestPinId === quest.pinId;
    return (
      <Pressable
        key={quest.pinId}
        onPress={() => onPress(quest)}
        style={({ pressed }) => [
          styles.questRow,
          selected && styles.questRowSelected,
          pressed && !selected ? styles.questRowPressed : null,
        ]}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        testID={`quick-capture-quest-${quest.pinId}`}
      >
        <View style={styles.questThumb}>
          {quest.teaserPhoto ? (
            <Image source={{ uri: quest.teaserPhoto }} style={styles.questThumbImage} contentFit="cover" />
          ) : (
            <MaterialIcons name="photo-camera" size={20} color={colors.textMuted} />
          )}
        </View>
        <Text style={styles.questPrompt} numberOfLines={2}>{quest.prompt}</Text>
        {selected ? <MaterialIcons name="check-circle" size={22} color={colors.primary} /> : null}
      </Pressable>
    );
  };

  const renderCreateForm = () => (
    <View style={styles.formBlock}>
      <TextInput
        ref={inputRef}
        value={message}
        onChangeText={handleMessageChange}
        onFocus={scrollToForm}
        placeholder="Write a short challenge prompt…"
        placeholderTextColor={showEmptyMessageError ? colors.danger : colors.textMuted}
        maxLength={MAX_LEN}
        returnKeyType="done"
        blurOnSubmit
        onSubmitEditing={Keyboard.dismiss}
        style={[styles.promptInput, isAtMaxLength && styles.inputMaxed]}
        textAlignVertical="top"
        multiline
        testID="quick-capture-prompt-input"
      />
      <CTAButton
        title={uploading ? 'Uploading...' : 'Create'}
        onPress={handleCreateQuest}
        disabled={!hasMessage || uploading}
        loading={uploading}
        variant="filled"
        testID="quick-capture-create-submit"
      />
      {createSuggestionsQuests.length > 0 && (
        <View style={styles.createSuggestions}>
          <Text style={styles.createSuggestionsLabel}>Or join</Text>
          {createSuggestionsQuests.map((quest) =>
            renderQuestRow(quest, (q) => {
              setSelectedQuestPinId(q.pinId);
              setQuestSearchInput(message);
              setMode('existing');
            })
          )}
        </View>
      )}
    </View>
  );

  const renderQuestSearch = () => (
    <View style={styles.formBlock}>
      <CTAButton
        title={uploading ? 'Uploading...' : 'Join'}
        onPress={handleAddToQuest}
        disabled={!selectedQuest || uploading}
        loading={uploading}
        variant="filled"
      />
      <View style={styles.searchRow}>
        <Pressable
          style={({ pressed }) => [
            styles.searchButton,
            { opacity: pressed || !normalizedQuestSearchInput ? 0.55 : 1 },
          ]}
          onPress={handleQuestSearchSubmit}
          disabled={!normalizedQuestSearchInput}
          accessibilityLabel="Search quests"
          testID="quick-capture-search-button"
        >
          <MaterialIcons name="search" size={22} color={colors.text} />
        </Pressable>
        <TextInput
          style={[formStyles.input, styles.searchInput]}
          placeholder="Search quests"
          value={questSearchInput}
          onChangeText={handleQuestSearchInputChange}
          onFocus={scrollToForm}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={handleQuestSearchSubmit}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.primary}
          cursorColor={colors.text}
          testID="quick-capture-search-input"
        />
      </View>
      <View style={styles.questResults}>
        {visibleQuests.length > 0 ? (
          visibleQuests.slice(0, JOIN_SUGGESTION_COUNT).map((quest) =>
            renderQuestRow(quest, (q) => setSelectedQuestPinId(q.pinId))
          )
        ) : questsLoading ? (
          <View style={styles.centeredState}>
            <ActivityIndicator size="small" color={colors.primary} />
          </View>
        ) : (
          <View style={styles.centeredState}>
            <MaterialIcons name="explore-off" size={28} color={colors.textMuted} />
            <Text style={styles.stateText}>No quests found</Text>
          </View>
        )}
      </View>
    </View>
  );

  if (!hasPermission) {
    return (
      <View style={[styles.container, styles.permissionGate]}>
        {renderBackButton()}
        <Text style={styles.title}>Camera access needed</Text>
        <Text style={styles.helper}>We need permission to capture your quest photo.</Text>
        <CTAButton title="Continue" onPress={requestPermission} />
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.keyboardAvoid}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
        <SafeAreaView style={styles.container} edges={['left', 'right', 'bottom']}>
          {renderBackButton()}
          {uri ? (
            <ScrollView
              ref={scrollRef}
              style={[styles.scrollFrame, { paddingTop: backButtonClearance }]}
              contentContainerStyle={[
                styles.scrollContent,
                { paddingBottom: spacing.lg + insets.bottom },
              ]}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {renderPreview()}
              {renderModeToggle()}
              {mode === 'create' ? renderCreateForm() : renderQuestSearch()}
            </ScrollView>
          ) : renderCamera()}
          <Toast message={toastMessage} bottomOffset={spacing.lg + insets.bottom} />
        </SafeAreaView>
      </TouchableWithoutFeedback>
    </KeyboardAvoidingView>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    keyboardAvoid: { flex: 1 },
    container: { flex: 1, backgroundColor: colors.surface },
    permissionGate: { alignItems: 'center', justifyContent: 'center', padding: spacing.lg, gap: spacing.md },
    backButton: {
      position: 'absolute',
      left: spacing.md,
      zIndex: 10,
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
      paddingVertical: spacing.xs,
      paddingRight: spacing.sm,
      paddingLeft: spacing.xs,
    },
    backText: {
      ...textStyles.navLabel,
      color: colors.text,
    },
    content: {
      flex: 1,
      padding: spacing.sm,
      justifyContent: 'center',
      gap: spacing.lg,
    },
    scrollFrame: {
      flex: 1,
      padding: spacing.sm,
    },
    scrollContent: {
      flexGrow: 1,
      gap: spacing.md,
      justifyContent: 'flex-start',
    },
    stage: {
      alignItems: 'center',
      width: '100%',
    },
    card: {
      width: '100%',
      maxWidth: 520,
      aspectRatio: PHOTO_ASPECT_RATIO,
      borderRadius: radii.lg,
      overflow: 'hidden',
      backgroundColor: colors.bg,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 18 },
      shadowRadius: 30,
      shadowOpacity: 0.18,
      elevation: 14,
      borderWidth: 1,
      borderColor: colors.barBorder,
    },
    photo: { ...StyleSheet.absoluteFillObject },
    cardOverlay: { backgroundColor: 'rgba(12,7,3,0.1)' },
    closeButton: {
      position: 'absolute',
      top: spacing.md,
      right: spacing.md,
      width: 34,
      height: 34,
      borderRadius: 12,
      backgroundColor: 'rgba(12,7,3,0.48)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: {
      ...textStyles.accentTitle,
      color: colors.primary,
      textAlign: 'center',
    },
    helper: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: spacing.sm,
    },
    modeToggle: {
      flexDirection: 'row',
      borderRadius: radii.pill,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.bg,
      padding: 4,
      gap: 4,
    },
    modeToggleOption: {
      flex: 1,
      minHeight: 42,
      borderRadius: radii.pill,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: spacing.sm,
    },
    modeToggleOptionSelected: {
      backgroundColor: colors.primary,
    },
    modeToggleOptionPressed: {
      backgroundColor: colors.surface,
    },
    modeToggleText: {
      ...textStyles.buttonSmall,
      color: colors.text,
      textAlign: 'center',
    },
    modeToggleTextSelected: {
      color: colors.primaryTextOn,
    },
    formBlock: {
      gap: spacing.md,
    },
    promptInput: {
      width: '100%',
      minHeight: 76,
      ...textStyles.inputLarge,
      backgroundColor: colors.bg,
      borderRadius: radii.md,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.border,
      color: colors.text,
      shadowColor: '#000000',
      shadowOffset: { width: 0, height: 10 },
      shadowRadius: 20,
      shadowOpacity: 0.12,
      elevation: 8,
    },
    inputMaxed: { color: colors.danger },
    searchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.xs,
    },
    searchButton: {
      width: 44,
      height: 44,
      borderRadius: 16,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    searchInput: {
      flex: 1,
      height: 44,
      borderRadius: 16,
      paddingVertical: 0,
    },
    questResults: {
      gap: spacing.xs,
      minHeight: 120,
    },
    centeredState: {
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.lg,
    },
    stateText: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
      textAlign: 'center',
    },
    questRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingVertical: spacing.xs,
      paddingHorizontal: 0,
    },
    questRowSelected: {
      opacity: 1,
    },
    questRowPressed: {
      opacity: 0.7,
    },
    questThumb: {
      width: 52,
      height: 52,
      borderRadius: radii.sm,
      overflow: 'hidden',
      backgroundColor: colors.bg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    questThumbImage: {
      width: '100%',
      height: '100%',
    },
    questPrompt: {
      flex: 1,
      ...textStyles.bodyStrong,
      color: colors.text,
      lineHeight: 22,
    },
    createSuggestions: {
      gap: spacing.xs,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      paddingTop: spacing.md,
    },
    draftTray: {
      position: 'absolute',
      right: spacing.md,
      zIndex: 10,
      flexDirection: 'row',
      gap: spacing.xs,
    },
    draftThumb: {
      width: 40,
      height: 40,
      borderRadius: radii.sm,
      borderWidth: 1,
      borderColor: colors.barBorder,
      backgroundColor: colors.bg,
    },
    draftThumbImage: {
      width: '100%',
      height: '100%',
      borderRadius: radii.sm,
    },
    draftDiscard: {
      position: 'absolute',
      top: -6,
      right: -6,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: 'rgba(12,7,3,0.78)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    createSuggestionsLabel: {
      ...textStyles.bodySmallStrong,
      color: colors.textMuted,
      marginBottom: spacing.xs,
    },
  });
}
