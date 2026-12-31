// The hype video: sound also on silent (expo-video plays in the "playback" audio category), haptics from its cue file, mute, and
// a tap that shows Skip and Replay. It is loaded behind the notification card, so it starts at once. If it can't play, the flow moves on.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState, Image, Pressable, StyleSheet, View } from 'react-native';
import { VideoView } from 'expo-video';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { VIDEO } from '@/assets/onboarding/videos';
import { BAR } from '@/components/onboarding/BackButton';
import { createCuePlayer } from '@/components/onboarding/auth/cuePlayer';
import { handoverOf, setFilmEnd } from '@/components/onboarding/auth/filmEnd';
import { closeFilm, detachFilm, handOver, muteFilm, openFilm, pauseFilm, playFilm, tailLateMs } from '@/components/onboarding/auth/filmSound';
import ReplayButton from '@/components/onboarding/auth/ReplayButton';
import RingButton from '@/components/onboarding/RingButton';
import WordsIn from '@/components/onboarding/WordsIn';
import BlurPill from '@/components/ui/BlurPill';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { usePalette } from '@/hooks/usePalette';
import { stopRumble, success } from '@/lib/onboarding/feel';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const FRAME_MS = 16;
const LAST_MS = 80; // this long before the login page takes over, the still it starts from covers the film
const STALLED_MS = 4000;
const SKIP_SHOWN_MS = 3000;
const FADE_MS = 180; // skipping: the picture fades to the login page's color
const REPLAY_AFTER_MS = 420; // once the sound has faded out (FADE_MS in filmSound)
const STILL_MS = 6000; // Reduce Motion: all captions, one after another

function useScreenReader() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled().then(setOn).catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setOn);
    return () => subscription?.remove();
  }, []);
  return on;
}

function useForeground() {
  const [on, setOn] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => setOn(state === 'active'));
    return () => subscription.remove();
  }, []);
  return on;
}

// Fades in and out.
function Shown({ shown, style, children }) {
  const opacity = useSharedValue(shown ? 1 : 0);
  useEffect(() => { opacity.value = withTiming(shown ? 1 : 0, { duration: 150 }); }, [opacity, shown]);
  const animated = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <Animated.View style={[style, animated]} pointerEvents={shown ? 'auto' : 'none'} accessibilityElementsHidden={!shown}>{children}</Animated.View>
  );
}

function Control({ shown, children, ...rest }) {
  return (
    <Shown shown={shown}>
      <PressableScale hitSlop={8} {...rest}>
        <BlurPill style={styles.control}>{children}</BlurPill>
      </PressableScale>
    </Shown>
  );
}

function Film({ video, active, onNext, onReplay }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const screenReader = useScreenReader();
  const foreground = useForeground();
  const [started, setStarted] = useState(false);
  const [atEnd, setAtEnd] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showSkip, setShowSkip] = useState(false);
  const [sound] = useState(() => openFilm(video));
  const [player] = useState(sound.film);
  const [playCues] = useState(() => createCuePlayer(video.cues.haptics));
  const mutedRef = useRef(false);
  const over = useRef(false);
  const dim = useSharedValue(0);
  const playing = active && foreground;

  const leave = useCallback((result) => {
    if (over.current) return;
    over.current = true;
    stopRumble();
    const watched = Math.round((player.currentTime * 1000 * 100) / handoverOf(video.cues));
    const props = { variant: video.id, muted: mutedRef.current, watched_pct: result === 'finished' ? 100 : Math.max(0, Math.min(100, watched || 0)) };
    if (result === 'finished') {
      setFilmEnd(video, player.currentTime * 1000 - tailLateMs()); // the words on the login page go by the music
      handOver();
      onNext(result, props);
      return;
    }
    setFilmEnd(null);
    closeFilm();
    dim.value = withTiming(1, { duration: FADE_MS });
    globalThis.setTimeout(() => onNext(result, props), FADE_MS);
  }, [dim, onNext, player, video]);

  const replay = () => {
    if (over.current) return;
    over.current = true;
    stopRumble();
    closeFilm();
    dim.value = withTiming(1, { duration: FADE_MS });
    globalThis.setTimeout(onReplay, REPLAY_AFTER_MS);
  };

  const latest = useRef({});
  latest.current = { leave }; // so a new function never pauses and restarts the film

  useEffect(() => () => detachFilm(sound), [sound]);

  useEffect(() => {
    const ended = player.addListener('playToEnd', () => latest.current.leave('finished'));
    return () => ended.remove();
  }, [player]);

  // It may have failed while still behind the card, so look at the status too.
  useEffect(() => {
    if (!active) return undefined;
    if (player.status === 'error') latest.current.leave('error');
    const failed = player.addListener('statusChange', ({ status }) => { if (status === 'error') latest.current.leave('error'); });
    return () => failed.remove();
  }, [active, player]);

  useEffect(() => {
    if (!playing) return undefined;
    playFilm();
    const endMs = handoverOf(video.cues);
    const frames = globalThis.setInterval(() => {
      if (over.current) return; // the rest of the haptics belong to a picture nobody sees
      const now = player.currentTime * 1000;
      if (now > 0) {
        setStarted(true);
        playCues(now);
        if (now >= endMs - LAST_MS) setAtEnd(true);
        if (video.cues.handoverMs && now >= endMs) latest.current.leave('finished');
      }
    }, FRAME_MS);
    const stalled = globalThis.setTimeout(() => { if (!player.currentTime) latest.current.leave('error'); }, STALLED_MS);
    return () => {
      globalThis.clearInterval(frames);
      globalThis.clearTimeout(stalled);
      stopRumble();
      if (!over.current) pauseFilm();
    };
  }, [playCues, player, playing, video]);

  useEffect(() => {
    if (!showSkip) return undefined;
    const timer = globalThis.setTimeout(() => setShowSkip(false), SKIP_SHOWN_MS);
    return () => globalThis.clearTimeout(timer);
  }, [showSkip]);

  // VoiceOver hears the words on screen.
  useEffect(() => {
    if (!screenReader || !started) return undefined;
    const now = player.currentTime * 1000;
    const timers = video.cues.captions.filter(({ from }) => from >= now)
      .map(({ from, text }) => globalThis.setTimeout(() => AccessibilityInfo.announceForAccessibility(text), from - now));
    return () => timers.forEach((timer) => globalThis.clearTimeout(timer));
  }, [player, screenReader, started, video]);

  const toggleMute = () => {
    mutedRef.current = !muted;
    muteFilm(!muted);
    setMuted(!muted);
  };

  const curtain = useAnimatedStyle(() => ({ opacity: dim.value }));
  const canSkip = showSkip || screenReader;
  return (
    <View style={styles.fill}>
      {/* Without frame analysis: iOS puts its Live Text button on a paused film, so on the first picture. */}
      <VideoView player={player} nativeControls={false} allowsVideoFrameAnalysis={false} contentFit="cover" style={StyleSheet.absoluteFill} />
      {/* Decoded here, so the login page can start from it without a gap. */}
      <Image source={video.end} fadeDuration={0} resizeMode="cover" style={[styles.poster, { opacity: atEnd ? 1 : 0 }]} testID="video-end" />
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => setShowSkip(true)}
        accessible={false}
        testID="video-tap"
      />
      <Shown shown={canSkip && started && !atEnd} style={[styles.replay, { top: insets.top }]}>
        <ReplayButton onPress={replay} testID="video-replay" />
      </Shown>
      <View pointerEvents="box-none" style={[styles.controls, { bottom: Math.max(insets.bottom, space.s4) + space.s2 }]}>
        <Control shown={canSkip && !atEnd} accessibilityLabel="Skip video" onPress={() => leave('skipped')} testID="video-skip">
          <View style={styles.skip}>
            <Animated.Text style={[type.label, { color: colors.text }]}>Skip</Animated.Text>
            <IconSymbol name="chevron.right" size={12} color={colors.text} />
          </View>
        </Control>
        <Control shown={started && !atEnd} accessibilityLabel={muted ? 'Unmute' : 'Mute'} onPress={toggleMute} testID="video-mute">
          <IconSymbol name={muted ? 'speaker.slash.fill' : 'speaker.wave.2.fill'} size={20} color={colors.text} />
        </Control>
      </View>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas }, curtain]} />
    </View>
  );
}

// Reduce Motion: a still, with the film's words fading through.
function Still({ video, active, onNext }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { captions } = video.cues;
  const [index, setIndex] = useState(0);
  useEffect(() => {
    if (!active) return undefined;
    const isLast = index === captions.length - 1;
    const timer = globalThis.setTimeout(isLast ? success : () => setIndex(index + 1), STILL_MS / captions.length);
    return () => globalThis.clearTimeout(timer);
  }, [active, captions, index]);
  return (
    <View style={styles.fill}>
      {/* Blurred: the poster has words of its own. */}
      <Image source={video.poster} style={styles.poster} resizeMode="cover" blurRadius={28} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim }]} />
      <View style={[styles.still, { paddingTop: insets.top + space.s16, paddingBottom: Math.max(insets.bottom, space.s4) }]}>
        <WordsIn text={captions[index].text} haptic="none" style={[type.displayXL, { color: colors.text }]} />
        <RingButton label="Continue" onPress={() => { setFilmEnd(null); onNext('finished', { variant: video.id, muted: false }); }} testID="video-continue" />
      </View>
    </View>
  );
}

export default function VideoStep({ active, onNext, reduceMotion }) {
  const Version = reduceMotion ? Still : Film;
  const [take, setTake] = useState(0); // a replay loads the film again, so picture, sound and haptics all start together
  const isKnown = reduceMotion !== null; // a launch starts here if the app was closed during the film
  return (
    <View style={[styles.fill, { backgroundColor: VIDEO.cues.end.background }]} testID="step-video">
      {isKnown ? <Version key={take} video={VIDEO} active={active} onNext={onNext} onReplay={() => setTake(take + 1)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  poster: { position: 'absolute', width: '100%', height: '100%' },
  controls: { position: 'absolute', left: space.s5, right: space.s5, flexDirection: 'row', justifyContent: 'flex-end', gap: space.s2 }, // right: some films have words on the left
  replay: { position: 'absolute', left: space.s5, height: BAR, justifyContent: 'center' }, // where the login page has it
  control: { minWidth: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  skip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.s5 },
  still: { flex: 1, justifyContent: 'space-between', paddingHorizontal: space.s6 },
});
