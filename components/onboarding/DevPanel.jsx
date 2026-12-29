// Dev only: start over as a new user, jump to a step, switch the video, simulate system prompts (SPEC 8.1).
// Opens from the DEV chip, the Expo dev menu ("Onboarding") or sidequest://dev/onboarding?action=...
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Alert, DevSettings, Linking, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import auth from '@react-native-firebase/auth';
import { registerDevMenuItems } from 'expo-dev-client';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSelectedVideoId, VIDEO_IDS } from '@/assets/onboarding/videos';
import Chip from '@/components/ui/Chip';
import PillButton from '@/components/ui/PillButton';
import { AuthContext } from '@/hooks/AuthContext';
import { useOnboarding, useOnboardingControls } from '@/hooks/useOnboarding';
import { usePalette } from '@/hooks/usePalette';
import { devStartOver } from '@/lib/onboarding/api';
import { DEV_KEY, getDev, setDev, subscribeDev } from '@/lib/onboarding/dev';
import { getStep, STEPS } from '@/lib/onboarding/steps';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const say = (message) => Alert.alert('Onboarding', message);

async function startOver(skipToLogin) {
  if (auth().currentUser) {
    const result = await devStartOver();
    // Nothing is cleared unless the server did its part: otherwise the app would look new and the account wouldn't be.
    if (!result.ok) {
      say(result.status === 404 ? 'This backend isn’t a dev backend' : `Couldn’t start over: ${result.error}`);
      return;
    }
  }
  const keys = await AsyncStorage.getAllKeys();
  await AsyncStorage.multiRemove(keys.filter((key) => key !== DEV_KEY));
  await setDev({ simulate: true, answers: {} });
  if (auth().currentUser) await auth().signOut();
  // Reloading while a video player exists crashes the dev client (expo-modules-core frees it after its runtime is gone),
  // so go to a step without one and give it a moment.
  skipToLogin();
  await new Promise((resolve) => { globalThis.setTimeout(resolve, 800); });
  // Both of these write a little (e.g. where to start), so clear once more.
  await AsyncStorage.multiRemove((await AsyncStorage.getAllKeys()).filter((key) => key !== DEV_KEY));
  DevSettings.reload();
}

export default function DevPanel() {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { user, profile } = useContext(AuthContext);
  const { phase, step, finishGuide } = useOnboarding();
  const { replayStep, skipToLogin } = useOnboardingControls();
  const [visible, setVisible] = useState(false);
  const [, refresh] = useState(0);
  const dev = getDev();

  useEffect(() => subscribeDev(() => refresh((n) => n + 1)), []);

  const run = useCallback((action, params = {}) => {
    setVisible(false);
    if (action === 'start-over') startOver(skipToLogin).catch((error) => say(error.message));
    if (action === 'replay') {
      const target = getStep(params.step);
      if (!target) say(`No step “${params.step}”`);
      else if (target.phase !== 'pre' && !user) say('Log in first: this step needs an account.');
      else replayStep(params.step);
    }
    if (action === 'video') {
      if (VIDEO_IDS.includes(params.id)) setDev({ videoId: params.id });
      else say(`No video “${params.id}”`);
    }
    if (action === 'simulate') setDev({ simulate: params.on === '1', answers: {} });
    if (action === 'reduce-motion') setDev({ reduceMotion: params.on === '1' });
    if (action === 'chip') setDev({ hideChip: params.on === '0' });
    if (action === 'finish') {
      if (!user) skipToLogin();
      else if (!profile?.handle) say('Claim a handle first.');
      else finishGuide('skipped');
    }
  }, [finishGuide, profile?.handle, replayStep, skipToLogin, user]);

  const latestRun = useRef(run);
  latestRun.current = run;
  useEffect(() => {
    registerDevMenuItems([{ name: 'Onboarding', callback: () => setVisible(true), shouldCollapse: true }]).catch(() => {});
    const open = (url) => {
      const query = /^sidequest:\/\/\/?dev\/onboarding\/?\?(.*)$/.exec(url || '')?.[1];
      if (!query) return;
      const params = Object.fromEntries(query.split('&').map((pair) => pair.split('=').map(decodeURIComponent)));
      latestRun.current(params.action, params);
    };
    const subscription = Linking.addEventListener('url', ({ url }) => open(url));
    return () => subscription.remove();
  }, []);

  const heading = (text) => <Text style={[type.title, { color: colors.text }]}>{text}</Text>;
  const toggle = (label, on, action) => (
    <View style={styles.row}>
      <Text style={[type.body, styles.fill, { color: colors.text }]}>{label}</Text>
      <Switch value={on} onValueChange={(value) => { setDev(action(value)); }} accessibilityLabel={label} />
    </View>
  );

  return (
    <>
      {phase !== 'off' && !dev.hideChip ? (
        <Pressable
          testID="dev-onb-chip"
          accessibilityLabel="Onboarding dev panel"
          onPress={() => setVisible(true)}
          style={[styles.chip, { top: insets.top + 4, backgroundColor: colors.chip }]}
        >
          <Text style={[type.meta, { color: colors.textMuted }]}>DEV</Text>
        </Pressable>
      ) : null}
      <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setVisible(false)}>
        <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={styles.panel} testID="dev-onb-panel">
          <Text style={[type.displayM, { color: colors.text }]}>Onboarding</Text>
          <Text style={[type.meta, { color: colors.textMuted }]}>{`Now: ${phase}${step ? `, ${step}` : ''}`}</Text>
          <PillButton label="Start over as a new user" onPress={() => run('start-over')} testID="dev-start-over" />
          <PillButton label="Finish onboarding" variant="secondary" onPress={() => run('finish')} testID="dev-finish" />
          {heading('Video')}
          <View style={styles.wrap}>
            {VIDEO_IDS.map((id) => (
              <Chip key={id} label={id} selected={id === getSelectedVideoId()} onPress={() => setDev({ videoId: id })} />
            ))}
          </View>
          {heading('Jump to a step')}
          <View style={styles.wrap}>
            {STEPS.map(({ id }) => (
              <Chip key={id} label={id} selected={id === step} onPress={() => run('replay', { step: id })} />
            ))}
          </View>
          {heading('Settings')}
          {toggle('Simulated system prompts', dev.simulate, (value) => ({ simulate: value, answers: {} }))}
          {toggle('Reduce Motion', dev.reduceMotion, (value) => ({ reduceMotion: value }))}
          {toggle('Hide the DEV chip', dev.hideChip, (value) => ({ hideChip: value }))}
          <PillButton label="Close" variant="ghost" onPress={() => setVisible(false)} />
        </ScrollView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  chip: { position: 'absolute', right: 12, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, opacity: 0.7 },
  panel: { padding: space.s6, gap: space.s4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s2 },
  row: { flexDirection: 'row', alignItems: 'center' },
  fill: { flex: 1 },
});
