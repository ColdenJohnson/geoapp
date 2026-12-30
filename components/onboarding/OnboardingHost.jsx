// Draws the onboarding on top of the app and owns the transitions between steps (SPEC 1.6 and 5.1). The state machine is in
// hooks/useOnboarding.js. Steps get props only: they never route, store progress or send their own viewed/done events.
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaInsetsContext, useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { VIDEO } from '@/assets/onboarding/videos';
import FirstQuestGuide from '@/components/firstQuest/FirstQuestGuide';
import { closeFilm } from '@/components/onboarding/auth/filmSound';
import ResolvingGate from '@/components/onboarding/ResolvingGate';
import { StepContext } from '@/components/onboarding/stepContext';
import STEP_COMPONENTS from '@/components/onboarding/steps';
import { ThemeContext } from '@/hooks/ThemeContext';
import { useOnboarding, useOnboardingControls } from '@/hooks/useOnboarding';
import { usePalette } from '@/hooks/usePalette';
import { useReduceMotion } from '@/hooks/useReduceMotion';
import { raiseBrightness, restoreBrightness } from '@/lib/onboarding/brightness';
import { motion, outExpo } from '@/lib/onboarding/feel';
import { canGoBack } from '@/lib/onboarding/steps';
import { radii, space } from '@/theme/tokens';

const DevPanel = __DEV__ ? require('@/components/onboarding/DevPanel').default : null;
const SimSystemPrompt = __DEV__ ? require('@/components/onboarding/SimSystemPrompt').default : null;

const RESOLVING = 'resolving';
const BRIGHT = ['video', 'login'];
const MUSIC = ['notif', 'video', 'login', 'number', 'code']; // the film's music may go on here; it is loaded behind the first card
const SHEETS = ['number', 'code']; // slide over the login page, which stays as a strip on top
const STRIP = 64;
const SHORT = 700; // iPhone SE: with the keyboard up the heading needs the room, so just the edge of the login page shows
const SHORT_STRIP = 12;
const SHEET_IN_MS = 400;
const BEHIND_DIM = 0.6; // the login page behind it: 40%
const CODE_ACCEPTED_MS = 750; // let "You're in" finish: signing in moves the flow on at once
const FADE_OUT_MS = 320; // the whole overlay, into the app
const FILM_STAYS_MS = 150; // the film's last picture stays on top while the login page draws its own copy, so there is no black frame

// The step on screen lags behind the current step while the old one leaves.
function useShownStep(target) {
  const [shown, setShown] = useState({ id: target, leaving: false });
  useLayoutEffect(() => {
    if (target === shown.id) {
      if (shown.leaving) setShown({ id: target, leaving: false });
      return undefined;
    }
    const isCut = !shown.id
      || (shown.id === 'video' && target === 'login') // login starts on the video's last color
      || (shown.id === 'login' && SHEETS.includes(target));
    if (isCut) {
      if (shown.id !== 'video') {
        setShown({ id: target, leaving: false });
        return undefined;
      }
      setShown({ id: target, leaving: false, over: 'video' });
      const timer = globalThis.setTimeout(() => setShown({ id: target, leaving: false }), FILM_STAYS_MS);
      return () => globalThis.clearTimeout(timer);
    }
    const start = () => setShown((now) => ({ ...now, leaving: true }));
    const wait = shown.id === 'code' && !shown.leaving && target !== 'number' ? CODE_ACCEPTED_MS : 0;
    const timers = [globalThis.setTimeout(start, wait)];
    const leaveMs = target ? motion.leave : FADE_OUT_MS;
    timers.push(globalThis.setTimeout(() => setShown({ id: target, leaving: false }), wait + leaveMs));
    return () => timers.forEach((timer) => globalThis.clearTimeout(timer));
    // Only a new target starts a transition; `shown` is where it starts from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);
  return shown;
}

function Fade({ out, duration, style, children, ...rest }) {
  const opacity = useSharedValue(1);
  useEffect(() => { opacity.value = withTiming(out ? 0 : 1, { duration }); }, [duration, opacity, out]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View {...rest} style={[style, animated]}>{children}</Animated.View>;
}

function Sheet({ leaving, reduceMotion, top, children }) {
  const colors = usePalette();
  const shown = useSharedValue(0);
  const height = useSharedValue(900);
  useEffect(() => {
    let duration = leaving ? motion.leave : SHEET_IN_MS;
    if (reduceMotion) duration = motion.reduced;
    shown.value = withTiming(leaving ? 0 : 1, { duration, easing: outExpo });
  }, [leaving, reduceMotion, shown]);
  const animated = useAnimatedStyle(() => (reduceMotion
    ? { opacity: shown.value }
    : { transform: [{ translateY: (1 - shown.value) * height.value }] }));
  const dim = useAnimatedStyle(() => ({ opacity: shown.value * BEHIND_DIM }));
  return (
    <>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }, dim]} />
      <Animated.View
        onLayout={(event) => { height.value = event.nativeEvent.layout.height; }}
        style={[styles.sheet, { top, backgroundColor: colors.canvas, borderColor: colors.border }, animated]}
      >
        {children}
      </Animated.View>
    </>
  );
}

function StepSlot({ id, active, leaving, topOffset = 0, reduceMotion }) {
  const { flow, advance, goBack, reportView, reportsOwnView, whoElse } = useOnboardingControls();
  const Component = STEP_COMPONENTS[id];
  const called = useRef(false);
  const viewed = useRef(false);

  const onViewed = useCallback((props) => {
    if (viewed.current) return;
    viewed.current = true;
    reportView(id, props);
  }, [id, reportView]);

  useEffect(() => {
    if (!active) return;
    called.current = false; // back on this step, e.g. login under the number sheet
    if (!reportsOwnView(id)) onViewed(id === 'video' ? { variant: VIDEO.id } : undefined);
  }, [active, id, onViewed, reportsOwnView]);

  const onNext = useCallback((result, props) => {
    if (called.current) return;
    called.current = true;
    onViewed();
    advance(id, result, props);
  }, [advance, id, onViewed]);
  const onSkip = useCallback((props) => onNext('skipped', props), [onNext]);
  const back = useCallback(() => goBack(id), [goBack, id]);
  const onBack = canGoBack(id) ? back : undefined;
  const context = useMemo(() => ({ active, leaving, reduceMotion, topOffset, onBack }), [active, leaving, reduceMotion, topOffset, onBack]);

  return (
    <StepContext.Provider value={context}>
      <Component
        active={active}
        onNext={onNext}
        onSkip={onSkip}
        onBack={onBack}
        onViewed={onViewed}
        flow={flow}
        reduceMotion={reduceMotion}
        preload={id === 'who_else' ? whoElse : undefined}
      />
    </StepContext.Provider>
  );
}

function Overlay({ target }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const { id, leaving, over } = useShownStep(target);
  const [isForeground, setIsForeground] = useState(AppState.currentState !== 'background');

  useEffect(() => {
    // 'inactive' too: the user pulling down Control Center should see their own brightness.
    const subscription = AppState.addEventListener('change', (state) => setIsForeground(state === 'active'));
    return () => subscription.remove();
  }, []);

  const isBright = isForeground && BRIGHT.includes(id) && BRIGHT.includes(target);
  useEffect(() => {
    if (isBright) raiseBrightness();
    else restoreBrightness(); // also after a launch that follows a kill
  }, [isBright]);
  useEffect(() => () => { restoreBrightness(); }, []);

  // Signed in, or gone some other way.
  const mayPlayMusic = MUSIC.includes(target);
  useEffect(() => { if (!mayPlayMusic) closeFilm(); }, [mayPlayMusic]);

  const sheetTop = insets.top + (height < SHORT ? SHORT_STRIP : STRIP);
  const sheetInsets = useMemo(() => ({ ...insets, top: space.s2 }), [insets]);
  if (!id) return null;

  const isSheet = SHEETS.includes(id);
  // Under the sheet: the login page. Under the notification card: the video, so its first frame is ready.
  const under = (isSheet && 'login') || (id === 'notif' && 'video') || null;
  const slot = (stepId, props) => <StepSlot id={stepId} reduceMotion={reduceMotion} {...props} />;
  const isFading = leaving && (!target || target === 'video');
  // Back to the login page: the sheet slides down. Signed in: both fade, so the login page doesn't show up again.
  const isSheetLeaving = leaving && target === 'login';
  const isSignedIn = isSheet && leaving && Boolean(target) && target !== 'login' && !SHEETS.includes(target);

  const layers = [];
  if (under) {
    // The same elements as when it is the step on screen, so React keeps it: the video stays loaded, the login page keeps its place.
    layers.push(
      <Fade key={under} duration={0} style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {slot(under, { active: false, leaving: false })}
      </Fade>,
    );
  }
  if (isSheet) {
    layers.push(
      <Sheet key="sheet" top={sheetTop} leaving={isSheetLeaving} reduceMotion={reduceMotion}>
        <SafeAreaInsetsContext.Provider value={sheetInsets}>
          <React.Fragment key={id}>{slot(id, { active: !leaving, leaving, topOffset: sheetTop })}</React.Fragment>
        </SafeAreaInsetsContext.Provider>
      </Sheet>,
    );
  } else {
    layers.push(
      <Fade
        key={id}
        out={isFading}
        duration={target ? motion.leave : FADE_OUT_MS}
        style={StyleSheet.absoluteFill}
        pointerEvents={leaving ? 'none' : 'auto'}
      >
        {id === RESOLVING ? <ResolvingGate /> : slot(id, { active: !leaving, leaving })}
      </Fade>,
    );
  }
  if (over) {
    // Again the same element, so the film isn't loaded a second time.
    layers.push(
      <Fade key={over} duration={0} style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {slot(over, { active: false, leaving: false })}
      </Fade>,
    );
  }

  return (
    <Fade
      out={leaving && !target}
      duration={FADE_OUT_MS}
      style={StyleSheet.absoluteFill}
      accessibilityViewIsModal
      testID={`onb-${id}`}
    >
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }]}>
        <Fade out={isSignedIn} duration={motion.leave} style={StyleSheet.absoluteFill}>{layers}</Fade>
      </View>
    </Fade>
  );
}

export default function OnboardingHost() {
  const { phase, step } = useOnboarding();
  const themePreference = React.useContext(ThemeContext);
  let target = null;
  if (phase === 'pre' || phase === 'post') target = step;
  if (phase === 'resolving') target = RESOLVING;

  return (
    <>
      <ThemeContext.Provider value={phase === 'pre' ? 'dark' : themePreference}>
        <Overlay target={target} />
      </ThemeContext.Provider>
      {phase === 'guide' ? <FirstQuestGuide /> : null}
      {__DEV__ ? <DevPanel /> : null}
      {__DEV__ ? <SimSystemPrompt /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: 'absolute', left: 0, right: 0, bottom: -1, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth,
    borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card,
  },
});
