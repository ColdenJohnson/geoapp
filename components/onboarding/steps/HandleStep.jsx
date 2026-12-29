// Claims the handle. It is checked while typing, but the server has the last word: the button never waits for the check.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import Arrive from '@/components/onboarding/Arrive';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import Chip from '@/components/ui/Chip';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PressableScale from '@/components/ui/PressableScale';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import {
  getHandleValidationMessage, handleFromName, isHandleUnfinished, normalizeHandleInput, suggestHandles,
} from '@/lib/handleValidation';
import { checkHandle, claimHandle } from '@/lib/onboarding/api';
import { outExpo, soft, success, tick } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

const CHECK_AFTER_MS = 250;
const LIFT_MS = 320;
const SUGGESTIONS = 3;
const FREE = ['It’s yours if you want it.', 'Good pick.', 'Nobody’s got that one.'];
const TAKEN = ['Taken. Someone was quicker.', 'That one’s gone.', 'Also taken. Try a number?'];
const FORMAT = '3 to 20 letters, numbers or underscores.';
const CANT_CHECK = 'Couldn’t check that. Try again.';

// The first few suggestions that are really free.
async function findFree(base) {
  const results = await Promise.all(suggestHandles(base).map(async (handle) => {
    const { ok, data } = await checkHandle(handle);
    return ok && data?.available ? handle : null;
  }));
  return results.filter(Boolean).slice(0, SUGGESTIONS);
}

export default function HandleStep({ onNext, onBack, flow, reduceMotion }) {
  const colors = usePalette();
  const { user } = useContext(AuthContext);
  const [text, setText] = useState('');
  const [check, setCheck] = useState({ handle: '', status: 'idle' }); // 'free' | 'taken' | 'failed', and the handle it is about
  const [again, setAgain] = useState(0); // asks the server once more
  const [ideas, setIdeas] = useState([]);
  const [busy, setBusy] = useState(false);
  const [isClaimed, setIsClaimed] = useState(false);
  const claiming = useRef(false);
  const counts = useRef({ free: 0, taken: 0 });
  const lift = useSharedValue(0);

  const handle = normalizeHandleInput(text);
  const isValid = Boolean(handle) && !getHandleValidationMessage(text);
  const status = check.handle === handle ? check.status : 'idle';
  const knownName = flow.get('appleName') || user?.displayName;

  const report = (about, next) => {
    const line = next === 'failed' ? CANT_CHECK : { free: FREE, taken: TAKEN }[next][counts.current[next]++ % 3];
    setCheck({ handle: about, status: next, line });
    if (next === 'free') tick();
    if (next === 'taken') soft();
  };

  useEffect(() => {
    if (!isValid) return undefined;
    let isOld = false;
    const timer = globalThis.setTimeout(async () => {
      const result = await checkHandle(handle);
      if (isOld || claiming.current) return;
      if (!result.ok) report(handle, 'failed');
      else report(handle, result.data?.available ? 'free' : 'taken');
    }, CHECK_AFTER_MS);
    return () => { isOld = true; globalThis.clearTimeout(timer); };
    // `report` only sets state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [handle, isValid, again]);

  // Ideas for a taken handle, or from the name Apple gave us before anything is typed.
  let ideasFor = '';
  if (status === 'taken') ideasFor = handle;
  else if (!handle) ideasFor = handleFromName(knownName);
  useEffect(() => {
    setIdeas([]);
    if (!ideasFor) return undefined;
    let isOld = false;
    findFree(ideasFor).then((found) => { if (!isOld) setIdeas(found); });
    return () => { isOld = true; };
  }, [ideasFor]);

  const claim = async () => {
    if (!isValid || status === 'taken' || claiming.current) return;
    claiming.current = true;
    setBusy(true);
    const result = await claimHandle(handle);
    setBusy(false);
    if (!result.ok) {
      claiming.current = false;
      report(handle, result.status === 409 ? 'taken' : 'failed');
      return;
    }
    success();
    setIsClaimed(true);
    flow.set('handle', result.data?.handle || handle);
    lift.value = withTiming(1, { duration: LIFT_MS, easing: outExpo });
    globalThis.setTimeout(() => onNext('claimed'), reduceMotion ? 0 : LIFT_MS);
  };

  const askToLeave = () => Alert.alert('Log out?', 'You can finish signing up any time.', [
    { text: 'Stay', style: 'cancel' },
    { text: 'Log out', onPress: onBack },
  ]);

  const line = (() => {
    if (!handle || isHandleUnfinished(text)) return { text: FORMAT, color: colors.textMuted };
    if (!isValid) return { text: FORMAT, color: colors.danger };
    if (status === 'free') return { text: check.line, color: colors.text };
    if (status === 'taken' || status === 'failed') return { text: check.line, color: colors.danger };
    return { text: ' ', color: colors.textMuted };
  })();

  const at = useSharedValue(reduceMotion ? 1 : 0);
  useEffect(() => { at.value = withDelay(420, withTiming(1, { duration: 260, easing: outExpo })); }, [at]);
  const atStyle = useAnimatedStyle(() => ({ opacity: at.value, transform: [{ translateX: (at.value - 1) * 24 }] }));
  const liftStyle = useAnimatedStyle(() => (reduceMotion ? {} : {
    transform: [{ translateY: lift.value * -36 }, { scale: 1 - lift.value * 0.2 }],
    opacity: 1 - lift.value * 0.35,
  }));

  return (
    <StepScreen
      testID="step-handle"
      heading="Claim your handle"
      accentWord="Claim"
      sub="You can change it later."
      keyboard
      onBack={askToLeave}
      footer={(
        <RingButton
          label="Claim it"
          loading={busy}
          disabled={!isValid || status === 'taken' || isClaimed}
          ring={status === 'free'}
          onPress={claim}
          haptic={null}
          testID="handle-next"
        />
      )}
    >
      <Animated.View style={[styles.field, { backgroundColor: isClaimed ? 'transparent' : colors.surface }, liftStyle]}>
        <Animated.Text style={[styles.text, { color: handle ? colors.accent : colors.textMuted }, atStyle]}>@</Animated.Text>
        <TextInput
          testID="handle-input"
          accessibilityLabel="Your handle"
          autoFocus
          keyboardAppearance={colors.scheme}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
          spellCheck={false}
          maxLength={21} // room for a pasted "@"
          editable={!isClaimed}
          returnKeyType="done"
          submitBehavior="submit"
          placeholder="yourhandle"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          value={text}
          onChangeText={setText}
          onSubmitEditing={claim}
          style={[styles.text, styles.input, { color: colors.text }]}
        />
        {isValid && status === 'idle' && !busy ? <ActivityIndicator size="small" color={colors.textMuted} /> : null}
        {status === 'free' ? <IconSymbol name="checkmark" size={20} color={colors.text} weight="bold" /> : null}
      </Animated.View>

      <PressableScale
        disabled={status !== 'failed'}
        accessibilityRole="text"
        accessibilityLabel={line.text}
        onPress={() => { setCheck({ handle, status: 'idle' }); setAgain((n) => n + 1); }}
        testID="handle-status"
      >
        <Arrive key={line.text} duration={120} rise={4}>
          <Text accessibilityLiveRegion="polite" style={[type.label, styles.line, { color: line.color }]}>{line.text}</Text>
        </Arrive>
      </PressableScale>

      <View style={styles.ideas}>
        {isClaimed ? null : ideas.map((idea, index) => (
          <Arrive key={idea} delay={index * 60} rise={8} duration={220}>
            <Chip label={`@${idea}`} hitSlop={8} onPress={() => setText(idea)} testID={`handle-idea-${index}`} />
          </Arrive>
        ))}
      </View>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', minHeight: 64, borderRadius: radii.media, paddingHorizontal: space.s4 },
  text: { fontFamily: displayFonts.extraBold, fontSize: 26 }, // no lineHeight: it makes the text jump on the first key
  input: { flex: 1, marginLeft: 2, paddingVertical: space.s3 },
  line: { marginTop: space.s3, marginLeft: space.s1 },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s2, marginTop: space.s4, minHeight: 40 },
});
