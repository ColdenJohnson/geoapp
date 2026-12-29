// Dev only: stands in for the iOS permission prompt, which iOS shows once per install (SPEC 8.1). Plain and grey on purpose.
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { getPrompt, subscribeDev } from '@/lib/onboarding/dev';

const COPY = {
  notifications: {
    title: '“SideQuest” Would Like to Send You Notifications',
    answers: [['Don’t Allow', 'denied'], ['Allow', 'granted']],
  },
  contacts: {
    title: '“SideQuest” Would Like to Access Your Contacts',
    answers: [['Don’t Allow', 'denied'], ['Select Contacts…', 'limited'], ['Allow Full Access', 'granted']],
  },
};

export default function SimSystemPrompt() {
  const [prompt, setPrompt] = useState(null);
  useEffect(() => subscribeDev(() => setPrompt(getPrompt())), []);
  if (!__DEV__ || !prompt) return null;
  const { title, answers } = COPY[prompt.kind];
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent>
      <View style={styles.scrim} testID="sim-system-prompt">
        <View style={styles.alert}>
          <Text style={styles.tag}>SIMULATED</Text>
          <Text style={styles.title}>{title}</Text>
          {answers.map(([label, status]) => (
            <Pressable key={status} onPress={() => prompt.answer(status)} style={styles.button} testID={`sim-${status}`} accessibilityRole="button">
              <Text style={styles.label}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.4)' },
  alert: { width: 280, borderRadius: 14, backgroundColor: '#D9D9DC', paddingTop: 16, overflow: 'hidden' },
  tag: { textAlign: 'center', fontSize: 11, fontWeight: '700', color: '#6B6B70', marginBottom: 6 },
  title: { textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#000', paddingHorizontal: 16, paddingBottom: 16 },
  button: { height: 46, alignItems: 'center', justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#9A9AA0' },
  label: { fontSize: 17, color: '#0A64E0' },
});
