import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Keyboard,
  PanResponder,
  Share,
  StyleSheet,
  Text,
  TouchableWithoutFeedback,
  useWindowDimensions,
  View,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useFocusEffect } from '@react-navigation/native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  declineQuestChallenge,
  fetchRankedQuests,
  fetchSavedQuests,
  saveQuest,
  unsaveQuest
} from '@/lib/api';
import { press, tap } from '@/lib/haptics';
import { buildViewPhotoChallengeRoute } from '@/lib/navigation';
import { useLocationPrompt } from '@/lib/locationConsent';
import { setUploadSubmitResolver } from '@/lib/promiseStore';
import { subscribeUploadQueue } from '@/lib/uploadQueue';
import { useTabBarInset } from '@/components/ui/tabBarMetrics';
import { DailyPromptTab } from '@/components/dailyPrompt/DailyPromptTab';
import {
  PressHoldActionMenu,
  PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE,
  getPressHoldActionMenuOptionAtPoint,
  getPressHoldActionMenuPosition,
} from '@/components/ui/PressHoldActionMenu';
import { Toast, useToast } from '@/components/ui/Toast';
import FriendPickerSheet from '@/components/challenge/FriendPickerSheet';
import QuestCardFace from '@/components/quests/QuestCardFace';
import QuestHeader from '@/components/quests/QuestHeader';
import SwipeBadges from '@/components/quests/SwipeBadges';
import {
  QUEST_FILTERS,
  QUEST_SCOPES,
  SESSION_CHALLENGE_CACHE,
  SESSION_CHALLENGE_CANONICAL_CACHE,
  SESSION_DEFERRED_CHALLENGE_PIN_IDS,
  SESSION_SAVED_PIN_IDS,
  subscribeQuestSaved,
  STACK_DEPTH,
  clearChallengeBanners,
  isAdminUid,
  isNewQuest,
  isOfflineState,
  mergeRefreshedChallengesWithSessionQueue,
  moveDeferredChallengeToBack,
  normalizeChallengePin,
  overlayCachedTeaserComments,
  prefetchChallengeTeaserPhotos,
  readRankedQuestCache,
  resetSessionChallengeCache,
  writeRankedQuestCache,
} from '@/components/quests/questModel';
import Card from '@/components/ui/Card';
import Chip from '@/components/ui/Chip';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { TutorialCallout } from '@/components/ui/TutorialCallout';
import { APP_TUTORIAL_STEPS, AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { PUBLIC_WEB_URL } from '@/lib/apiClient';
import { filterChallengesByPrompt, isQuestSearchReady, normalizeQuestSearchText } from '@/lib/questSearch';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

// Re-exported for tests (the merge rules live with the rest of the deck data in questModel).
export { mergeRefreshedChallengesWithSessionQueue };

const FOCUS_REFRESH_MS = 2 * 60 * 1000;

const CARD_ASPECT_RATIO = 3 / 4;
const SWIPE_THRESHOLD = 110;
const SWIPE_UP_THRESHOLD = 110;
const LONG_PRESS_DELAY_MS = 380;
const LONG_PRESS_CANCEL_DISTANCE = 8;
const TAP_OPEN_MAX_DISTANCE = 8;

export default function ActiveChallengesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const { user, profile, stats, achievementCelebration, isAppTutorialStepVisible, advanceAppTutorial } = useContext(AuthContext);
  const colors = usePalette();
  const { message: toastMessage, show: showToast } = useToast(3000);

  const [challenges, setChallenges] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [uploadingPinId, setUploadingPinId] = useState(null);
  const [queueMode, setQueueMode] = useState('all');
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [challengeOptions, setChallengeOptions] = useState(null);
  const [challengeMenuSize, setChallengeMenuSize] = useState(PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE);
  const [activeChallengeOptionId, setActiveChallengeOptionId] = useState(null);
  const [questSearchInput, setQuestSearchInput] = useState('');
  const [forceQuestSearch, setForceQuestSearch] = useState(false);
  const [selectedQuestFilter, setSelectedQuestFilter] = useState('all');
  const [selectedQuestScope, setSelectedQuestScope] = useState('explore');
  // `?scope=daily` (e.g. Back from daily results) opens a specific scope tab.
  const { scope: scopeParam } = useLocalSearchParams();
  useEffect(() => {
    if (QUEST_SCOPES.some((scope) => scope.id === scopeParam)) setSelectedQuestScope(scopeParam);
  }, [scopeParam]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [showSavedQueueHint, setShowSavedQueueHint] = useState(false);
  const [friendSelectorQuest, setFriendSelectorQuest] = useState(null);
  const cardPan = useRef(new Animated.ValueXY()).current;
  const scopeContentAnim = useRef(new Animated.Value(1)).current;
  const swipeAnimatingPinId = useRef(null);
  const longPressTimerRef = useRef(null);
  const longPressTriggeredRef = useRef(false);
  const challengeOptionLayoutsRef = useRef({});
  const lastMenuTouchPointRef = useRef(null);

  const stageWidth = stageSize.width || Math.max(windowWidth - space.s4 * 2, 0);
  const stageHeight = stageSize.height || Math.max(windowHeight - 200, 0);
  const cardWidth = Math.max(
    180,
    Math.min(
      stageWidth * 0.99,
      stageHeight * CARD_ASPECT_RATIO * 0.99,
      430,
    ),
  );
  const cardHeight = cardWidth / CARD_ASPECT_RATIO;
  const cardRotate = cardPan.x.interpolate({
    inputRange: [-cardWidth, 0, cardWidth],
    outputRange: ['-12deg', '0deg', '12deg'],
    extrapolate: 'clamp',
  });
  const horizontalPromoteProgress = cardPan.x.interpolate({
    inputRange: [-cardWidth, 0, cardWidth],
    outputRange: [1, 0, 1],
    extrapolate: 'clamp',
  });
  const verticalPromoteProgress = cardPan.y.interpolate({
    inputRange: [-cardHeight, 0, cardHeight],
    outputRange: [1, 0, 0],
    extrapolate: 'clamp',
  });
  const nextCardPromoteProgress = Animated.add(horizontalPromoteProgress, verticalPromoteProgress).interpolate({
    inputRange: [0, 1, 2],
    outputRange: [0, 1, 1],
    extrapolate: 'clamp',
  });
  const nextCardScale = nextCardPromoteProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [0.95, 1],
    extrapolate: 'clamp',
  });
  const nextCardTranslateY = nextCardPromoteProgress.interpolate({
    inputRange: [0, 1],
    outputRange: [12, 0],
    extrapolate: 'clamp',
  });
  const nextCardRotate = nextCardPromoteProgress.interpolate({
    inputRange: [0, 1],
    outputRange: ['1.5deg', '0deg'],
    extrapolate: 'clamp',
  });
  const selectOpacity = cardPan.x.interpolate({
    inputRange: [30, SWIPE_THRESHOLD],
    outputRange: [0, 1],
    extrapolate: 'clamp',
  });
  const skipOpacity = cardPan.x.interpolate({
    inputRange: [-SWIPE_THRESHOLD, -30],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const saveOpacity = cardPan.y.interpolate({
    inputRange: [-SWIPE_UP_THRESHOLD, -30],
    outputRange: [1, 0],
    extrapolate: 'clamp',
  });
  const footerSafePadding = tabBarInset;
  const toastBottomOffset = footerSafePadding + 22;
  const swipeLocked = loading || isAnimating || uploadingPinId !== null;
  const interactionLocked = swipeLocked || challengeOptions !== null;
  const normalizedQuestSearchInput = useMemo(
    () => normalizeQuestSearchText(questSearchInput),
    [questSearchInput]
  );
  const liveQuestSearchEnabled = useMemo(
    () => isQuestSearchReady(questSearchInput),
    [questSearchInput]
  );
  const questSearchEnabled = normalizedQuestSearchInput.length > 0 && (forceQuestSearch || liveQuestSearchEnabled);
  const selectedQuestFilterOption = useMemo(
    () => QUEST_FILTERS.find((filter) => filter.id === selectedQuestFilter) || QUEST_FILTERS[0],
    [selectedQuestFilter]
  );
  const scopedChallenges = useMemo(() => {
    if (selectedQuestScope === 'friends') {
      return challenges.filter((challenge) => (
        challenge?.isFriendPin || (Number.isFinite(challenge?.friendParticipantCount) && challenge.friendParticipantCount > 0)
      ));
    }
    return challenges;
  }, [challenges, selectedQuestScope]);

  const filteredChallenges = useMemo(() => {
    const searchedChallenges = questSearchEnabled
      ? filterChallengesByPrompt(scopedChallenges, questSearchInput)
      : scopedChallenges;

    if (selectedQuestScope === 'friends') {
      return searchedChallenges;
    }

    if (selectedQuestFilterOption.type === 'new') {
      return searchedChallenges.filter((challenge) => isNewQuest(challenge));
    }

    if (selectedQuestFilterOption.type === 'tag') {
      return searchedChallenges.filter((challenge) => (
        Array.isArray(challenge?.tags) && challenge.tags.includes(selectedQuestFilterOption.id)
      ));
    }

    return searchedChallenges;
  }, [scopedChallenges, questSearchEnabled, questSearchInput, selectedQuestFilterOption, selectedQuestScope]);
  const hasActiveQuestFilter = selectedQuestScope !== 'friends' && selectedQuestFilterOption.type !== 'all';
  const showOfflineBanner = queueMode === 'all' && isOffline && challenges.length > 0 && !loading;
  const showRefreshingBanner = queueMode === 'all' && refreshing && challenges.length > 0 && !loading && !isOffline;
  const stack = filteredChallenges.slice(0, STACK_DEPTH);
  const activeChallenge = stack[0] ?? null;
  const showQuestTutorial = isAppTutorialStepVisible(APP_TUTORIAL_STEPS.QUESTS_TAB);
  // Quiet one-time location prompt (no map UI; see lib/locationConsent.js). Held while anything is open.
  useLocationPrompt({
    uid: user?.uid,
    createdAt: profile?.createdAt,
    photoCount: stats?.photo_count ?? profile?.photo_count,
    blocked: showQuestTutorial || !!achievementCelebration || challengeOptions !== null || !!friendSelectorQuest,
  });
  const showAdminQuestTools = isAdminUid(user?.uid);
  const panTargetPinId = swipeAnimatingPinId.current ?? activeChallenge?.pinId ?? null;
  const questTutorialWidth = Math.min(360, Math.max(300, windowWidth - 40));
  const challengeOptionsPosition = useMemo(() => {
    if (!challengeOptions) return null;

    return getPressHoldActionMenuPosition({
      anchorX: challengeOptions.x,
      anchorY: challengeOptions.y,
      menuSize: challengeMenuSize,
      windowWidth,
      windowHeight,
      topInset: insets.top,
      bottomInset: footerSafePadding,
    });
  }, [challengeMenuSize, challengeOptions, footerSafePadding, insets.top, windowHeight, windowWidth]);

  const challengeOptionSections = useMemo(() => ([
    {
      id: 'primary',
      layout: 'row',
      options: [
        {
          id: 'share',
          label: 'Share',
          iconName: 'share',
        },
        {
          id: 'save',
          label: 'Save',
          iconName: queueMode === 'saved' ? 'bookmark' : 'bookmark-border',
        },
        {
          id: 'join',
          label: 'Join',
          iconName: 'photo-camera',
        },
      ],
    },
    {
      id: 'secondary',
      layout: 'list',
      options: [
        {
          id: 'view_photos',
          label: 'View Photos',
          iconName: 'photo-library',
        },
        {
          id: 'report',
          label: 'Report',
          iconName: 'outlined-flag',
          iconColor: colors.danger,
          iconBackgroundColor: 'rgba(220,38,38,0.09)',
          textColor: colors.danger,
        },
      ],
    },
  ]), [colors.danger, queueMode]);
  const challengeMenuOptionsById = useMemo(
    () => new Map(
      challengeOptionSections.flatMap((section) =>
        (Array.isArray(section?.options) ? section.options : []).map((option) => [option.id, option])
      )
    ),
    [challengeOptionSections]
  );

  const clearLongPressTimer = useCallback(() => {
    if (longPressTimerRef.current) {
      globalThis.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }, []);

  const dismissQuestTutorial = useCallback(() => {
    if (!showQuestTutorial) return;
    advanceAppTutorial(APP_TUTORIAL_STEPS.QUESTS_TAB);
  }, [advanceAppTutorial, showQuestTutorial]);

  const setHighlightedChallengeOption = useCallback((optionId) => {
    setActiveChallengeOptionId((prev) => (prev === optionId ? prev : optionId));
  }, []);

  const resolveChallengeOptionAtPoint = useCallback((pointX, pointY) => (
    getPressHoldActionMenuOptionAtPoint({
      optionLayouts: challengeOptionLayoutsRef.current,
      pointX,
      pointY,
    })
  ), []);

  const syncChallengeOptionHighlight = useCallback((pointX, pointY) => {
    lastMenuTouchPointRef.current = { x: pointX, y: pointY };
    const nextOptionId = resolveChallengeOptionAtPoint(pointX, pointY);
    setHighlightedChallengeOption(nextOptionId);
    return nextOptionId;
  }, [resolveChallengeOptionAtPoint, setHighlightedChallengeOption]);

  const triggerMenuOpenHaptic = useCallback(() => {
    press();
  }, []);

  const triggerMenuSelectionHaptic = useCallback(() => {
    tap();
  }, []);

  const closeChallengeOptions = useCallback(() => {
    clearLongPressTimer();
    longPressTriggeredRef.current = false;
    challengeOptionLayoutsRef.current = {};
    lastMenuTouchPointRef.current = null;
    setActiveChallengeOptionId(null);
    setChallengeMenuSize(PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE);
    setChallengeOptions(null);
  }, [clearLongPressTimer]);

  const resetCardPosition = useCallback(() => {
    Animated.spring(cardPan, {
      toValue: { x: 0, y: 0 },
      useNativeDriver: true,
      damping: 17,
      stiffness: 170,
    }).start();
  }, [cardPan]);

  useEffect(() => {
    return () => {
      clearLongPressTimer();
    };
  }, [clearLongPressTimer]);

  useEffect(() => {
    resetSessionChallengeCache(user?.uid);
    setChallenges([]);
    setLoading(true);
    setRefreshing(false);
  }, [user?.uid]);

  useEffect(() => {
    let cancelled = false;

    const syncNetworkState = (state) => {
      if (cancelled) return;
      setIsOffline(isOfflineState(state));
    };

    NetInfo.fetch()
      .then(syncNetworkState)
      .catch((error) => {
        console.warn('Failed to inspect quest network state', error);
      });

    const unsubscribe = NetInfo.addEventListener(syncNetworkState);
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  const loadChallenges = useCallback(async ({ showSpinner = true, mode = 'all', force = false } = {}) => {
    const cachedRows = force ? null : SESSION_CHALLENGE_CACHE[mode];
    if (Array.isArray(cachedRows)) {
      setChallenges(cachedRows);
      setLoading(false);
      setRefreshing(false);
      return true;
    }

    let hydratedFromDiskCache = false;
    if (!force && mode === 'all') {
      const { challenges: cachedChallenges, hadCache } = await readRankedQuestCache(user?.uid);
      if (hadCache) {
        SESSION_CHALLENGE_CANONICAL_CACHE.all = cachedChallenges;
        SESSION_CHALLENGE_CACHE.all = cachedChallenges;
        setChallenges(cachedChallenges);
        setLoading(false);
        hydratedFromDiskCache = true;
      }
    }

    if (showSpinner && !hydratedFromDiskCache) {
      setLoading(true);
    }

    setRefreshing(true);
    try {
      const rows = mode === 'saved'
        ? await fetchSavedQuests()
        : await fetchRankedQuests({ includeRankingDebug: true });
      const sorted = Array.isArray(rows) ? rows : [];
      const normalizedChallenges = sorted.map((pin, index) => {
        const pinId = pin?._id ? String(pin._id) : `challenge-${index}`;
        return normalizeChallengePin(pin, index, {
          isSaved: mode === 'saved' || SESSION_SAVED_PIN_IDS.has(pinId),
        });
      });
      const hydratedChallenges = await overlayCachedTeaserComments(normalizedChallenges);
      if (
        mode === 'all' &&
        hydratedChallenges.length === 0 &&
        Array.isArray(SESSION_CHALLENGE_CACHE.all) &&
        SESSION_CHALLENGE_CACHE.all.length > 0
      ) {
        setChallenges(SESSION_CHALLENGE_CACHE.all);
        return false;
      }
      if (mode === 'saved') {
        SESSION_SAVED_PIN_IDS.clear();
        hydratedChallenges.forEach((challenge) => {
          if (challenge?.pinId) {
            SESSION_SAVED_PIN_IDS.add(challenge.pinId);
          }
        });
        if (Array.isArray(SESSION_CHALLENGE_CACHE.all)) {
          SESSION_CHALLENGE_CACHE.all = SESSION_CHALLENGE_CACHE.all.map((challenge) => ({
            ...challenge,
            isSaved: SESSION_SAVED_PIN_IDS.has(challenge?.pinId),
          }));
          if (Array.isArray(SESSION_CHALLENGE_CANONICAL_CACHE.all)) {
            SESSION_CHALLENGE_CANONICAL_CACHE.all = SESSION_CHALLENGE_CANONICAL_CACHE.all.map((challenge) => ({
              ...challenge,
              isSaved: SESSION_SAVED_PIN_IDS.has(challenge?.pinId),
            }));
          }
          if (user?.uid && Array.isArray(SESSION_CHALLENGE_CANONICAL_CACHE.all)) {
            await writeRankedQuestCache(user.uid, SESSION_CHALLENGE_CANONICAL_CACHE.all);
          }
        }
      }
      if (mode === 'all') {
        SESSION_CHALLENGE_CANONICAL_CACHE.all = hydratedChallenges;
        const { challenges: mergedChallenges, deferredPinIds } = mergeRefreshedChallengesWithSessionQueue(
          SESSION_CHALLENGE_CACHE.all,
          hydratedChallenges,
          SESSION_DEFERRED_CHALLENGE_PIN_IDS
        );
        SESSION_DEFERRED_CHALLENGE_PIN_IDS.length = 0;
        SESSION_DEFERRED_CHALLENGE_PIN_IDS.push(...deferredPinIds);
        SESSION_CHALLENGE_CACHE.all = mergedChallenges;
        prefetchChallengeTeaserPhotos(mergedChallenges);
        if (user?.uid) {
          await writeRankedQuestCache(user.uid, hydratedChallenges);
        }
        setChallenges(mergedChallenges);
        return true;
      }
      SESSION_CHALLENGE_CACHE[mode] = hydratedChallenges;
      setChallenges(hydratedChallenges);
      return true;
    } catch (error) {
      console.error('Failed to fetch active challenges', error);
      return false;
    } finally {
      setRefreshing(false);
      if (showSpinner && !hydratedFromDiskCache) {
        setLoading(false);
      }
    }
  }, [user?.uid]);

  useEffect(() => {
    loadChallenges({ showSpinner: true, mode: queueMode });
  }, [loadChallenges, queueMode]);

  // No refresh button: quietly refetch when the tab regains focus, at most every couple of minutes,
  // so new daily quests and incoming challenges show up.
  const lastFocusRefreshRef = useRef(Date.now());
  useFocusEffect(useCallback(() => {
    if (Date.now() - lastFocusRefreshRef.current < FOCUS_REFRESH_MS) return;
    lastFocusRefreshRef.current = Date.now();
    void loadChallenges({ showSpinner: false, mode: queueMode, force: true });
  }, [loadChallenges, queueMode]));

  useEffect(() => {
    const prevStateById = new Map();

    const unsubscribe = subscribeUploadQueue((items) => {
      const uploadPinIds = new Set(items.filter((item) => item?.type === 'add_photo').map((item) => item.pinId));
      if (uploadPinIds.size) {
        setChallenges((prev) => clearChallengeBanners(prev, uploadPinIds));
        SESSION_CHALLENGE_CACHE.all = clearChallengeBanners(SESSION_CHALLENGE_CACHE.all, uploadPinIds);
        SESSION_CHALLENGE_CACHE.saved = clearChallengeBanners(SESSION_CHALLENGE_CACHE.saved, uploadPinIds);
        SESSION_CHALLENGE_CANONICAL_CACHE.all = clearChallengeBanners(SESSION_CHALLENGE_CANONICAL_CACHE.all, uploadPinIds);
      }

      const newChallengeItems = items.filter((item) => item?.type === 'new_challenge');
      const currentIds = new Set(newChallengeItems.map((item) => item.id));

      let anyCompleted = false;
      for (const [id, prevState] of prevStateById) {
        if (!currentIds.has(id) && prevState !== 'failed') {
          anyCompleted = true;
          break;
        }
      }

      for (const item of newChallengeItems) {
        const prevState = prevStateById.get(item.id);
        if (item.state === 'failed' && prevState !== undefined && prevState !== 'failed') {
          showToast('Quest upload failed', 2500);
        }
      }

      prevStateById.clear();
      for (const item of newChallengeItems) {
        prevStateById.set(item.id, item.state);
      }

      if (anyCompleted) {
        showToast('Quest created!', 2200);
        void loadChallenges({ showSpinner: false, force: true });
      }
    });

    return unsubscribe;
  }, [loadChallenges, showToast]);

  useEffect(() => {
    closeChallengeOptions();
  }, [closeChallengeOptions, queueMode, selectedQuestScope]);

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

  const handleQuestFilterPress = useCallback((filterId) => {
    if (!filterId) return;
    setSelectedQuestFilter(filterId);
  }, []);

  const handleQuestScopePress = useCallback((scopeId) => {
    if (!scopeId || scopeId === selectedQuestScope) return;
    tap();
    Animated.timing(scopeContentAnim, {
      toValue: 0,
      duration: 120,
      useNativeDriver: true,
    }).start(() => {
      setSelectedQuestScope(scopeId);
      Animated.timing(scopeContentAnim, {
        toValue: 1,
        duration: 220,
        useNativeDriver: true,
      }).start();
    });
  }, [scopeContentAnim, selectedQuestScope]);

  const handleToggleSearch = useCallback(() => {
    if (searchOpen) {
      setQuestSearchInput('');
      setForceQuestSearch(false);
    }
    setSearchOpen(!searchOpen);
  }, [searchOpen]);

  const handleQueueModeToggle = useCallback(() => {
    setShowSavedQueueHint(false);
    setQueueMode((prev) => (prev === 'saved' ? 'all' : 'saved'));
  }, []);

  const syncChallengeSavedState = useCallback((challenge, nextIsSaved) => {
    const pinId = challenge?.pinId;
    if (!pinId) return;

    if (nextIsSaved) {
      SESSION_SAVED_PIN_IDS.add(pinId);
    } else {
      SESSION_SAVED_PIN_IDS.delete(pinId);
    }

    const applySavedState = (items, { removeIfUnsaved = false, upsertIfSaved = false } = {}) => {
      if (!Array.isArray(items)) return items;

      let found = false;
      const nextItems = items.reduce((acc, item) => {
        if (item?.pinId !== pinId) {
          acc.push(item);
          return acc;
        }

        found = true;
        if (!nextIsSaved && removeIfUnsaved) {
          return acc;
        }

        acc.push({ ...item, isSaved: nextIsSaved });
        return acc;
      }, []);

      if (nextIsSaved && upsertIfSaved && !found) {
        nextItems.unshift({ ...challenge, isSaved: true });
      }

      return nextItems;
    };

    setChallenges((prev) => applySavedState(prev, {
      removeIfUnsaved: queueMode === 'saved',
    }));
    SESSION_CHALLENGE_CACHE.all = applySavedState(SESSION_CHALLENGE_CACHE.all);
    SESSION_CHALLENGE_CACHE.saved = applySavedState(SESSION_CHALLENGE_CACHE.saved, {
      removeIfUnsaved: true,
      upsertIfSaved: true,
    });
    SESSION_CHALLENGE_CANONICAL_CACHE.all = applySavedState(SESSION_CHALLENGE_CANONICAL_CACHE.all);
    if (user?.uid && Array.isArray(SESSION_CHALLENGE_CANONICAL_CACHE.all)) {
      Promise.resolve(writeRankedQuestCache(user.uid, SESSION_CHALLENGE_CANONICAL_CACHE.all)).catch(() => {});
    }
  }, [queueMode, user?.uid]);

  // The quest page saved/unsaved a quest: mirror it into the cards on screen.
  useEffect(() => subscribeQuestSaved((pinId, saved) => {
    setChallenges((prev) => (Array.isArray(prev)
      ? prev.map((item) => (item?.pinId === pinId ? { ...item, isSaved: saved } : item))
      : prev));
  }), []);

  const advanceChallengeQueue = useCallback((direction, challengePinId) => {
    setChallenges((prev) => {
      if (!Array.isArray(prev) || prev.length === 0 || !challengePinId) return prev;
      const challengeIndex = prev.findIndex((challenge) => challenge?.pinId === challengePinId);
      if (challengeIndex === -1) return prev;
      let next = prev;
      if (direction === 'save' && queueMode === 'saved') {
        next = prev.filter((challenge) => challenge?.pinId !== challengePinId);
        SESSION_CHALLENGE_CACHE[queueMode] = next;
        return next;
      }
      if (prev.length < 2) return prev;
      next = prev.slice();
      const [selectedChallenge] = next.splice(challengeIndex, 1);
      next.push(selectedChallenge);
      SESSION_CHALLENGE_CACHE[queueMode] = next;
      if (queueMode === 'all') {
        moveDeferredChallengeToBack(challengePinId);
      }
      return next;
    });
  }, [queueMode]);

  const beginUploadForChallenge = useCallback((challenge) => {
    if (!challenge?.pinId) return;
    dismissQuestTutorial();
    const uploadRequestId = `quest-upload-${challenge.pinId}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setUploadingPinId(challenge.pinId);
    setUploadSubmitResolver((submitResult) => {
      if (submitResult?.submitted) {
        advanceChallengeQueue('upload', challenge.pinId);
      }
    }, uploadRequestId);
    router.push({
      pathname: '/upload',
      params: {
        next: '/view_photochallenge',
        pinId: challenge.pinId,
        prompt: challenge.prompt,
        created_by_handle: challenge.creatorHandleRaw || '',
        uploadRequestId,
      },
    });

    // Only lock while handing off into the upload flow. Once the user is back on quests,
    // let the upload finish in the background without freezing the deck.
    setUploadingPinId(null);
  }, [advanceChallengeQueue, dismissQuestTutorial, router]);

  const handleUpSwipeAction = useCallback(async (challenge) => {
    if (!challenge?.pinId) return;
    if (queueMode === 'saved') {
      const result = await unsaveQuest(challenge.pinId);
      if (!result?.success) {
        showToast('Unsave failed', 2500);
        return;
      }
      syncChallengeSavedState(challenge, false);
      showToast('Removed from saved', 2200);
      return;
    }
    const result = await saveQuest(challenge.pinId);
    if (!result?.success) {
      showToast('Save failed', 2500);
      return;
    }
    syncChallengeSavedState(challenge, true);
    setShowSavedQueueHint(true);
    if (!result?.alreadySaved) {
      showToast('Saved for later', 2200);
    }
  }, [queueMode, showToast, syncChallengeSavedState]);

  const handleShareChallenge = useCallback(async (challenge) => {
    if (!challenge?.pinId) return;
    dismissQuestTutorial();
    const shareUrl = `${PUBLIC_WEB_URL}/view_photochallenge/${encodeURIComponent(challenge.pinId)}`;
    const message = challenge?.prompt
      ? `Check out this SideQuest quest: "${challenge.prompt}"`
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
  }, [dismissQuestTutorial, showToast]);

  const handleOpenFriendSelector = useCallback((challenge) => {
    if (!challenge?.pinId) return;
    dismissQuestTutorial();
    setFriendSelectorQuest(challenge);
  }, [dismissQuestTutorial]);

  const handleChallengeSent = useCallback((friend) => {
    showToast(`Sent to ${friend.display_name || (friend.handle ? `@${friend.handle}` : 'friend')}`, 2000);
  }, [showToast]);

  const handleDeclineChallenge = useCallback(async (challenge) => {
    const challengeId = challenge?.challengeBanner?.challengeId;
    if (!challengeId || !challenge?.pinId) return;
    const result = await declineQuestChallenge(challengeId);
    if (!result?.success) {
      showToast('Failed to decline challenge', 2500);
      return;
    }
    const pinId = challenge.pinId;
    const stripBanner = (items) => {
      if (!Array.isArray(items) || items.length === 0) return items;
      const idx = items.findIndex((c) => c?.pinId === pinId);
      if (idx === -1) return items;
      const next = items.slice();
      const [item] = next.splice(idx, 1);
      next.push({ ...item, challengeBanner: null });
      return next;
    };
    setChallenges(stripBanner);
    SESSION_CHALLENGE_CACHE.all = stripBanner(SESSION_CHALLENGE_CACHE.all);
    moveDeferredChallengeToBack(pinId);
    showToast('Challenge declined', 2200);
  }, [showToast]);

  const handleSaveChallenge = useCallback(async (challenge) => {
    if (!challenge?.pinId) return;
    dismissQuestTutorial();
    const result = await saveQuest(challenge.pinId);
    if (!result?.success) {
      showToast('Save failed', 2500);
      return;
    }
    syncChallengeSavedState(challenge, true);
    setShowSavedQueueHint(true);
    if (result?.alreadySaved || queueMode === 'saved') {
      showToast('Already saved', 2200);
      return;
    }
    showToast('Saved for later', 2200);
  }, [dismissQuestTutorial, queueMode, showToast, syncChallengeSavedState]);

  const toggleChallengeSavedState = useCallback(async (challenge) => {
    if (!challenge?.pinId) return;
    dismissQuestTutorial();

    if (challenge.isSaved) {
      const result = await unsaveQuest(challenge.pinId);
      if (!result?.success) {
        showToast('Unsave failed', 2500);
        return;
      }
      syncChallengeSavedState(challenge, false);
      showToast('Removed from saved', 2200);
      return;
    }

    const result = await saveQuest(challenge.pinId);
    if (!result?.success) {
      showToast('Save failed', 2500);
      return;
    }
    syncChallengeSavedState(challenge, true);
    setShowSavedQueueHint(true);
    if (result?.alreadySaved) {
      showToast('Already saved', 2200);
      return;
    }
    showToast('Saved for later', 2200);
  }, [dismissQuestTutorial, showToast, syncChallengeSavedState]);

  const handleViewPhotos = useCallback((challenge) => {
    if (!challenge?.pinId) return;
    dismissQuestTutorial();
    router.push(buildViewPhotoChallengeRoute({
      pinId: challenge.pinId,
      message: challenge.prompt,
      createdByHandle: challenge.creatorHandleRaw || '',
    }));
  }, [dismissQuestTutorial, router]);

  const handleChallengeMenuSelection = useCallback(async (option, challengeOverride = null) => {
    const challenge = challengeOverride || challengeOptions?.challenge;
    if (!option?.id || !challenge) {
      closeChallengeOptions();
      return;
    }

    closeChallengeOptions();
    triggerMenuSelectionHaptic();

    if (option.id === 'share') {
      await handleShareChallenge(challenge);
      return;
    }
    if (option.id === 'save') {
      await handleSaveChallenge(challenge);
      return;
    }
    if (option.id === 'join') {
      beginUploadForChallenge(challenge);
      return;
    }
    if (option.id === 'view_photos') {
      handleViewPhotos(challenge);
      return;
    }
  }, [
    beginUploadForChallenge,
    challengeOptions,
    closeChallengeOptions,
    handleSaveChallenge,
    handleShareChallenge,
    handleViewPhotos,
    triggerMenuSelectionHaptic,
  ]);

  const openChallengeOptions = useCallback((challenge, x, y) => {
    if (!challenge?.pinId) return;
    dismissQuestTutorial();
    challengeOptionLayoutsRef.current = {};
    lastMenuTouchPointRef.current = null;
    setActiveChallengeOptionId(null);
    setChallengeMenuSize(PRESS_HOLD_ACTION_MENU_DEFAULT_SIZE);
    cardPan.stopAnimation();
    cardPan.setValue({ x: 0, y: 0 });
    setChallengeOptions({ challenge, x, y });
    triggerMenuOpenHaptic();
  }, [cardPan, dismissQuestTutorial, triggerMenuOpenHaptic]);

  const commitSwipe = useCallback((direction) => {
    if (swipeLocked || !activeChallenge) return;
    dismissQuestTutorial();
    closeChallengeOptions();
    const topChallenge = activeChallenge;
    swipeAnimatingPinId.current = topChallenge.pinId;
    const isSave = direction === 'save';
    const isAccept = direction === 'accept';
    const exitX = isAccept ? cardWidth + 180 : -cardWidth - 180;
    const exitY = -Math.max(cardHeight, 240) - 180;
    const toValue = isSave
      ? { x: 0, y: exitY }
      : { x: exitX, y: 0 };
    setIsAnimating(true);
    Animated.timing(cardPan, {
      toValue,
      duration: 200,
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (direction !== 'accept') {
        advanceChallengeQueue(direction, topChallenge.pinId);
      }
      requestAnimationFrame(() => {
        cardPan.setValue({ x: 0, y: 0 });
        swipeAnimatingPinId.current = null;
        setIsAnimating(false);
        if (finished && direction === 'accept') {
          beginUploadForChallenge(topChallenge);
        }
        if (finished && direction === 'save') {
          handleUpSwipeAction(topChallenge);
        }
      });
    });
  }, [
    advanceChallengeQueue,
    activeChallenge,
    cardHeight,
    cardPan,
    cardWidth,
    closeChallengeOptions,
    beginUploadForChallenge,
    dismissQuestTutorial,
    handleUpSwipeAction,
    swipeLocked,
  ]);

  const startLongPress = useCallback((challenge, x, y) => {
    clearLongPressTimer();
    longPressTriggeredRef.current = false;
    if (swipeLocked || challengeOptions || !challenge?.pinId) return;

    longPressTimerRef.current = globalThis.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressTriggeredRef.current = true;
      openChallengeOptions(challenge, x, y);
    }, LONG_PRESS_DELAY_MS);
  }, [challengeOptions, clearLongPressTimer, openChallengeOptions, swipeLocked]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => !interactionLocked && !!activeChallenge,
    onMoveShouldSetPanResponder: (_, gestureState) =>
      !interactionLocked &&
      !!activeChallenge &&
      (Math.abs(gestureState.dx) > 6 || Math.abs(gestureState.dy) > 6),
    onPanResponderGrant: (_, gestureState) => {
      startLongPress(activeChallenge, gestureState.x0, gestureState.y0);
    },
    onPanResponderMove: (_, gestureState) => {
      if (
        Math.abs(gestureState.dx) > LONG_PRESS_CANCEL_DISTANCE ||
        Math.abs(gestureState.dy) > LONG_PRESS_CANCEL_DISTANCE
      ) {
        clearLongPressTimer();
      }
      if (longPressTriggeredRef.current || challengeOptions) {
        syncChallengeOptionHighlight(gestureState.moveX, gestureState.moveY);
        return;
      }
      cardPan.setValue({ x: gestureState.dx, y: gestureState.dy });
    },
    onPanResponderRelease: (_, gestureState) => {
      clearLongPressTimer();
      if (longPressTriggeredRef.current || challengeOptions) {
        const selectedOptionId = syncChallengeOptionHighlight(
          gestureState.moveX || gestureState.x0,
          gestureState.moveY || gestureState.y0
        );
        longPressTriggeredRef.current = false;
        cardPan.setValue({ x: 0, y: 0 });
        const selectedOption = challengeMenuOptionsById.get(selectedOptionId);
        if (selectedOption && challengeOptions?.challenge) {
          handleChallengeMenuSelection(selectedOption, challengeOptions.challenge);
          return;
        }
        closeChallengeOptions();
        return;
      }
      if (
        gestureState.dy < -SWIPE_UP_THRESHOLD &&
        Math.abs(gestureState.dy) > Math.abs(gestureState.dx) * 1.05
      ) {
        commitSwipe('save');
        return;
      }
      if (gestureState.dx > SWIPE_THRESHOLD) {
        commitSwipe('accept');
        return;
      }
      if (gestureState.dx < -SWIPE_THRESHOLD) {
        commitSwipe('skip');
        return;
      }
      if (
        Math.abs(gestureState.dx) <= TAP_OPEN_MAX_DISTANCE &&
        Math.abs(gestureState.dy) <= TAP_OPEN_MAX_DISTANCE &&
        activeChallenge?.pinId
      ) {
        openChallengeOptions(
          activeChallenge,
          gestureState.moveX || gestureState.x0,
          gestureState.moveY || gestureState.y0
        );
        return;
      }
      resetCardPosition();
    },
    onPanResponderTerminate: () => {
      clearLongPressTimer();
      longPressTriggeredRef.current = false;
      closeChallengeOptions();
      resetCardPosition();
    },
  }), [
    cardPan,
    challengeOptions,
    challengeMenuOptionsById,
    clearLongPressTimer,
    closeChallengeOptions,
    commitSwipe,
    handleChallengeMenuSelection,
    interactionLocked,
    activeChallenge,
    openChallengeOptions,
    resetCardPosition,
    startLongPress,
    syncChallengeOptionHighlight,
  ]);
  const handleStageLayout = useCallback((event) => {
    const { width, height } = event.nativeEvent.layout;
    setStageSize((prev) => {
      if (prev.width === width && prev.height === height) {
        return prev;
      }
      return { width, height };
    });
  }, []);
  const handleChallengeMenuLayout = useCallback((layout) => {
    if (!layout?.width || !layout?.height) return;
    setChallengeMenuSize((prev) => {
      if (prev.width === layout.width && prev.height === layout.height) {
        return prev;
      }
      return { width: layout.width, height: layout.height };
    });
  }, []);

  const handleChallengeMenuOptionLayout = useCallback((optionId, layout) => {
    if (!optionId || !layout) return;
    challengeOptionLayoutsRef.current[optionId] = layout;
  }, []);

  const renderChallengeCard = useCallback((challenge, stackIndex) => {
    const isTop = stackIndex === 0;
    const isSecond = stackIndex === 1;
    const tracksPan = challenge.pinId === panTargetPinId;
    const stackScale = 1 - stackIndex * 0.05;
    const stackOffsetY = stackIndex * 12;
    const baseTransforms = [
      { scale: stackScale },
      { translateY: stackOffsetY },
      { rotate: `${stackIndex * 1.5}deg` },
    ];
    const transforms = tracksPan
      ? [{ translateX: cardPan.x }, { translateY: cardPan.y }, { rotate: cardRotate }]
      : isSecond
        ? [{ scale: nextCardScale }, { translateY: nextCardTranslateY }, { rotate: nextCardRotate }]
        : baseTransforms;

    return (
      <Animated.View
        key={challenge.pinId}
        style={{
          position: 'absolute',
          width: cardWidth,
          aspectRatio: CARD_ASPECT_RATIO,
          borderRadius: radii.card,
          overflow: 'hidden',
          backgroundColor: colors.surface,
          zIndex: STACK_DEPTH - stackIndex,
          opacity: tracksPan && !isTop ? 0 : 1, // this is not actually necessary to make no flashing but am leaving it in as added gate: as long as the 2nd card is 'activated' by movement ahead of time it's ok.
          transform: transforms,
        }}
        {...(isTop && !interactionLocked ? panResponder.panHandlers : {})}
      >
        <QuestCardFace
          challenge={challenge}
          active={isTop && !interactionLocked}
          onShare={handleShareChallenge}
          onToggleSave={toggleChallengeSavedState}
          onSend={handleOpenFriendSelector}
          onDecline={handleDeclineChallenge}
          onJoin={beginUploadForChallenge}
          onViewPhotos={handleViewPhotos}
        />
        {isTop && tracksPan ? (
          <SwipeBadges
            joinOpacity={selectOpacity}
            skipOpacity={skipOpacity}
            saveOpacity={saveOpacity}
            saveLabel={queueMode === 'saved' ? 'Remove' : 'Save'}
          />
        ) : null}
      </Animated.View>
    );
  }, [
    beginUploadForChallenge,
    cardPan.x,
    cardPan.y,
    cardRotate,
    cardWidth,
    colors.surface,
    panTargetPinId,
    nextCardScale,
    nextCardTranslateY,
    nextCardRotate,
    panResponder.panHandlers,
    selectOpacity,
    skipOpacity,
    saveOpacity,
    queueMode,
    handleDeclineChallenge,
    handleOpenFriendSelector,
    handleViewPhotos,
    handleShareChallenge,
    interactionLocked,
    toggleChallengeSavedState,
  ]);

  const emptyMessage = questSearchEnabled && challenges.length > 0
    ? 'No quests found for that search.'
    : hasActiveQuestFilter && challenges.length > 0
      ? 'No quests found for that filter.'
      : selectedQuestScope === 'friends'
        ? 'No quests from friends yet.'
        : queueMode === 'saved'
          ? 'No saved challenges yet.'
          : 'No non-geo challenges yet.';

  return (
    <>
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <View style={[styles.screen, { backgroundColor: colors.canvas, paddingTop: insets.top + space.s2 }]}>
        <QuestHeader
          scope={selectedQuestScope}
          onScopeChange={handleQuestScopePress}
          searchOpen={searchOpen}
          onToggleSearch={handleToggleSearch}
          searchValue={questSearchInput}
          onSearchChange={handleQuestSearchInputChange}
          onSearchSubmit={handleQuestSearchSubmit}
          savedMode={queueMode === 'saved'}
          savedHint={showSavedQueueHint}
          onToggleSaved={handleQueueModeToggle}
          controlsDisabled={interactionLocked}
          showAdmin={showAdminQuestTools}
          onOpenAdminTags={() => router.push('/admin/quest-tags')}
          onOpenAdminDaily={() => router.push('/admin/daily-prompt')}
          filter={selectedQuestFilter}
          onFilterChange={handleQuestFilterPress}
        />

        {selectedQuestScope === 'daily' ? (
          <View style={{ flex: 1, paddingBottom: tabBarInset }}>
            <DailyPromptTab />
          </View>
        ) : (
          <>
          {queueMode === 'saved' ? (
            <Chip label="Saved" icon="bookmark.fill" style={{ alignSelf: 'center' }} />
          ) : null}

          <View
            style={[styles.stage, { paddingBottom: tabBarInset + space.s2 }]}
            onLayout={handleStageLayout}
          >
            {showOfflineBanner || showRefreshingBanner ? (
              <View pointerEvents="none" style={styles.statusBannerOverlay}>
                <View style={[styles.statusBanner, { backgroundColor: colors.surface }]}>
                  {showOfflineBanner ? (
                    <IconSymbol name="icloud.slash" size={14} color={colors.danger} weight="semibold" />
                  ) : (
                    <ActivityIndicator size="small" color={colors.textMuted} />
                  )}
                  <Text style={[type.meta, { color: colors.textMuted }]}>
                    {showOfflineBanner ? 'Offline mode. Quests may be outdated.' : 'Updating quests…'}
                  </Text>
                </View>
              </View>
            ) : null}

            <Animated.View
              style={[
                styles.stageContent,
                {
                  opacity: scopeContentAnim,
                  transform: [{
                    translateY: scopeContentAnim.interpolate({
                      inputRange: [0, 1],
                      outputRange: [16, 0],
                    }),
                  }],
                },
              ]}
            >
            {showQuestTutorial && stack.length > 0 ? (
              <TutorialCallout
                title="Quests"
                body="Swipe to choose a quest, then tap or swipe to join!"
                testID="quests-tab-tutorial"
                style={[styles.questTutorialWrap, { width: questTutorialWidth }]}
                bubbleStyle={styles.questTutorialBubble}
                arrowPlacement="top"
                arrowSide="center"
              />
            ) : null}
            {loading ? (
              <ActivityIndicator size="large" color={colors.textMuted} />
            ) : stack.length === 0 ? (
              <Card radius="card" padded style={styles.emptyState}>
                <IconSymbol name="magnifyingglass" size={28} color={colors.textMuted} weight="semibold" />
                <Text style={[type.body, { color: colors.textMuted, textAlign: 'center' }]}>{emptyMessage}</Text>
              </Card>
            ) : (
              stack
                .slice()
                .reverse()
                .map((challenge, reversedIndex) => {
                  const stackIndex = stack.length - reversedIndex - 1;
                  return renderChallengeCard(challenge, stackIndex);
                })
            )}
            </Animated.View>
          </View>

          <PressHoldActionMenu
            visible={challengeOptions !== null}
            position={challengeOptionsPosition}
            menuSize={challengeMenuSize}
            titleLabel="Quest Options"
            title={challengeOptions?.challenge?.prompt || ''}
            subtitle={challengeOptions?.challenge?.creatorHandle || null}
            sections={challengeOptionSections}
            activeOptionId={activeChallengeOptionId}
            onRequestClose={closeChallengeOptions}
            onMenuLayout={handleChallengeMenuLayout}
            onOptionLayout={handleChallengeMenuOptionLayout}
            onOptionPress={handleChallengeMenuSelection}
          />
          </>
        )}

        <Toast message={toastMessage} bottomOffset={toastBottomOffset} />
      </View>
    </TouchableWithoutFeedback>

      <FriendPickerSheet
        visible={!!friendSelectorQuest}
        pinId={friendSelectorQuest?.pinId}
        prompt={friendSelectorQuest?.prompt}
        onClose={() => setFriendSelectorQuest(null)}
        onSent={handleChallengeSent}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.s4,
    position: 'relative',
  },
  stageContent: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  statusBannerOverlay: {
    position: 'absolute',
    top: 0,
    left: space.s4,
    right: space.s4,
    alignItems: 'center',
    zIndex: 30,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s2,
    paddingHorizontal: space.s4,
    height: 32,
    borderRadius: radii.full,
  },
  questTutorialWrap: {
    position: 'absolute',
    bottom: space.s4,
    alignItems: 'center',
    zIndex: 25,
  },
  questTutorialBubble: {
    alignSelf: 'center',
  },
  emptyState: {
    alignItems: 'center',
    gap: space.s3,
    paddingVertical: space.s8,
    paddingHorizontal: space.s6,
  },
});
