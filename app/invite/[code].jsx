// /invite/<code> for someone who already has an account: it sends a normal friend request. New accounts never see this: the
// onboarding covers it, claims the code itself and then goes to Quests (lib/onboarding/pendingInvite.js).
import React, { useContext, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Avatar from '@/components/friends/Avatar';
import { claimError } from '@/components/onboarding/friends/InviteCodeSheet';
import { firstName } from '@/components/onboarding/friends/people';
import PillButton from '@/components/ui/PillButton';
import { AuthContext } from '@/hooks/AuthContext';
import { useOnboarding } from '@/hooks/useOnboarding';
import { usePalette } from '@/hooks/usePalette';
import { showGlobalToast } from '@/lib/globalToast';
import { success } from '@/lib/haptics';
import { claimInvite, lookupInvite } from '@/lib/onboarding/api';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const GONE = 'This invite doesn’t work anymore.';

export default function InviteScreen() {
  const { code } = useLocalSearchParams();
  const router = useRouter();
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { phase } = useOnboarding();
  const { refreshFriends } = useContext(AuthContext);
  const [inviter, setInviter] = useState(null);
  const [problem, setProblem] = useState(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const isOver = phase === 'off';

  useEffect(() => {
    if (!isOver) return undefined;
    let cancelled = false;
    setProblem(null);
    lookupInvite(String(code)).then((result) => {
      if (cancelled) return;
      if (!result.ok) setProblem({ text: result.status === 404 ? GONE : claimError(result), canRetry: result.status !== 404 });
      else if (result.data.is_me) setProblem({ text: claimError({ error: 'own_invite' }) });
      else setInviter(result.data.inviter);
    });
    return () => { cancelled = true; };
  }, [attempt, code, isOver]);

  const leave = () => router.replace('/');
  const handleAdd = async () => {
    setBusy(true);
    const result = await claimInvite(String(code), 'link');
    setBusy(false);
    if (!result.ok) {
      setProblem({ text: result.status === 404 ? GONE : claimError(result), canRetry: result.status === 0 });
      return;
    }
    success();
    const name = firstName(inviter);
    showGlobalToast(result.data.status === 'requested' ? `Request sent to ${name}.` : `You and ${name} are friends now.`);
    refreshFriends({ force: true });
    router.replace({ pathname: '/user_profile/[uid]', params: { uid: inviter.uid } });
  };

  let body = <ActivityIndicator color={colors.textMuted} />;
  if (problem) body = <Text style={[type.displayM, styles.centered, { color: colors.text }]}>{problem.text}</Text>;
  else if (inviter) {
    body = (
      <>
        <Avatar user={inviter} size={128} />
        <Text style={[type.displayL, styles.centered, { color: colors.text }]}>{`${firstName(inviter)} wants to go on side quests with you`}</Text>
      </>
    );
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.canvas, paddingTop: insets.top, paddingBottom: insets.bottom + space.s4 }]} testID="invite-screen">
      <View style={styles.body}>{body}</View>
      {inviter && !problem ? <PillButton label="Add friend" loading={busy} onPress={handleAdd} testID="invite-add" /> : null}
      {problem?.canRetry ? <PillButton label="Try again" onPress={() => setAttempt((n) => n + 1)} /> : null}
      <PillButton label={problem ? 'Continue' : 'Not now'} variant="ghost" onPress={leave} testID="invite-leave" />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, paddingHorizontal: space.s6, gap: space.s2 },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.s6 },
  centered: { textAlign: 'center' },
});
