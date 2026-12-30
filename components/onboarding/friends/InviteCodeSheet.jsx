// "Have an invite code?": type it, and you and the person who sent it are friends. Also used in the friends hub.
import React, { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import PillButton from '@/components/ui/PillButton';
import { usePalette } from '@/hooks/usePalette';
import { claimInvite } from '@/lib/onboarding/api';
import { success, warning } from '@/lib/onboarding/feel';
import { radii, space } from '@/theme/tokens';
import { displayFonts, type } from '@/theme/typography';

const CODE_LENGTH = 7;
const OFFLINE = 'No connection. Try again when you’re back online.';
const clean = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, CODE_LENGTH);

export function claimError({ status, error }) {
  if (error === 'own_invite') return 'That’s your own code.';
  if (status === 429) return 'Too many tries. Try again tomorrow.';
  if (status >= 500) return 'Something went wrong. Try again.';
  return status === 404 ? 'No invite with that code.' : OFFLINE;
}

// onClaimed({ status: 'friends' | 'already' | 'requested', inviter })
export default function InviteCodeSheet({ visible, onClose, onClaimed }) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const input = useRef(null);

  useEffect(() => {
    if (!visible) return;
    setCode('');
    setProblem(null);
  }, [visible]);

  const submit = async (value = code) => {
    if (busy || value.length < CODE_LENGTH) return;
    setBusy(true);
    const result = await claimInvite(value, 'code');
    setBusy(false);
    if (!result.ok) {
      warning();
      setProblem(claimError(result));
      return;
    }
    success();
    onClaimed(result.data);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onShow={() => input.current?.focus()}>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable style={[styles.fill, { backgroundColor: colors.scrim }]} onPress={onClose} accessibilityLabel="Close" />
        <Pressable accessible={false} style={[styles.sheet, { backgroundColor: colors.surface, paddingBottom: Math.max(insets.bottom, space.s6) }]} testID="invite-code-sheet">
          <Text accessibilityRole="header" style={[type.displayM, { color: colors.text }]}>Enter the code</Text>
          <TextInput
            ref={input}
            value={code}
            onChangeText={(text) => {
              // Pasting the whole link works too.
              const next = clean(/invite\/([^/?#\s]+)/i.exec(text)?.[1] ?? text);
              setCode(next);
              setProblem(null);
              if (next.length === CODE_LENGTH && next !== code) submit(next);
            }}
            accessibilityLabel="Invite code"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            returnKeyType="done"
            onSubmitEditing={() => submit()}
            selectionColor={colors.accent}
            keyboardAppearance={colors.scheme}
            style={[styles.input, { color: colors.text, backgroundColor: colors.surfaceRaised }]}
            testID="invite-code-input"
          />
          {problem ? <Text accessibilityLiveRegion="polite" style={[type.body, { color: colors.danger }]}>{problem}</Text> : null}
          <PillButton label="Add friend" loading={busy} disabled={code.length < CODE_LENGTH} onPress={() => submit()} testID="invite-code-add" />
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  sheet: { padding: space.s6, gap: space.s4, borderTopLeftRadius: radii.card, borderTopRightRadius: radii.card },
  input: { fontFamily: displayFonts.black, fontSize: 30, letterSpacing: 4, textAlign: 'center', borderRadius: radii.media, paddingVertical: space.s4 },
});
