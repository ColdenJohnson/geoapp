// The name friends see. It types itself in from what we know already (Apple's name, else the handle), so one tap is enough.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import Arrive from '@/components/onboarding/Arrive';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { updateUserProfile } from '@/lib/api';
import { medium } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

const LETTER_MS = 25;
const TYPING_MS = 400; // at most
const TYPE_AFTER_MS = 520; // once the field is there
const RETRY_AFTER_MS = [0, 2000, 8000];

// In the background: the next screen doesn't wait for it.
async function saveName(uid, name) {
  for (const delay of RETRY_AFTER_MS) {
    /* eslint-disable no-await-in-loop */
    if (delay) await new Promise((resolve) => { globalThis.setTimeout(resolve, delay); });
    if (await updateUserProfile(uid, { display_name: name })) return;
    /* eslint-enable no-await-in-loop */
  }
}

export default function NameStep({ onNext, flow, reduceMotion }) {
  const colors = usePalette();
  const { user } = useContext(AuthContext);
  const handle = flow.get('handle');
  const [prefill] = useState(() => (flow.get('name') || flow.get('appleName') || user?.displayName || handle || '').slice(0, 40));
  const [name, setName] = useState(reduceMotion ? prefill : '');
  const [isTyping, setIsTyping] = useState(!reduceMotion && Boolean(prefill));
  const timers = useRef([]);
  const saved = useRef(false);

  const stopTyping = () => {
    timers.current.forEach((timer) => globalThis.clearTimeout(timer));
    setIsTyping(false);
  };
  useEffect(() => {
    if (!isTyping) return undefined;
    const step = Math.min(LETTER_MS, TYPING_MS / prefill.length);
    timers.current = Array.from(prefill, (_, i) => globalThis.setTimeout(() => {
      setName(prefill.slice(0, i + 1));
      if (i === prefill.length - 1) setIsTyping(false);
    }, TYPE_AFTER_MS + i * step));
    return () => timers.current.forEach((timer) => globalThis.clearTimeout(timer));
    // Plays once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = () => {
    // Tapped before the letters were all there: they meant the whole name.
    const final = (isTyping ? prefill : name).trim();
    if (!final || saved.current) return;
    saved.current = true;
    stopTyping();
    setName(final);
    medium();
    flow.set('name', final);
    saveName(user.uid, final);
    onNext('saved');
  };

  return (
    <StepScreen
      testID="step-name"
      heading="What do friends call you?"
      accentWord="call"
      sub="This is the name they’ll see."
      keyboard
      footer={<RingButton label="That’s me" disabled={!name.trim() && !isTyping} onPress={save} haptic={null} testID="name-next" />}
    >
      <View style={[styles.field, { backgroundColor: colors.surface }]}>
        <TextInput
          testID="name-input"
          accessibilityLabel="Your name"
          autoFocus
          keyboardAppearance={colors.scheme}
          autoCapitalize="words"
          autoCorrect={false}
          textContentType="name"
          autoComplete="name"
          maxLength={40}
          returnKeyType="done"
          submitBehavior="submit"
          placeholder="Your name"
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          value={name}
          onChangeText={(value) => { stopTyping(); setName(value); }}
          onSubmitEditing={save}
          style={[styles.text, { color: colors.text }]}
        />
      </View>
      {handle ? (
        <Arrive delay={620} rise={10} duration={260}>
          <Text numberOfLines={1} style={[type.label, styles.handle, { color: colors.textMuted }]}>{`@${handle}`}</Text>
        </Arrive>
      ) : null}
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  field: { minHeight: 64, borderRadius: radii.media, paddingHorizontal: space.s4, justifyContent: 'center' },
  text: { fontFamily: displayFonts.extraBold, fontSize: 26, paddingVertical: space.s3 },
  handle: { marginTop: space.s3, marginLeft: space.s4 },
});
