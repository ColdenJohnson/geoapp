// The camera's prompt for the first quest, in the prompt's usual place under the viewfinder: "anything" plus a few ideas in turn.
import React, { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import WordsIn from '@/components/onboarding/WordsIn';
import { ON_MEDIA_ICON } from '@/components/camera/BlurIconButton';
import { COPY } from '@/lib/firstQuest/guide';
import { type } from '@/theme/typography';

const IDEA_MS = 1500;

export default function CameraHint() {
  const [idea, setIdea] = useState(0);
  const isLast = idea === COPY.cameraIdeas.length - 1;
  useEffect(() => {
    if (isLast) return undefined; // ends on the last one and stays
    const timer = globalThis.setTimeout(() => setIdea(idea + 1), IDEA_MS);
    return () => globalThis.clearTimeout(timer);
  }, [idea, isLast]);

  return (
    <View accessible accessibilityLabel={[COPY.camera, ...COPY.cameraIdeas].join(' ')} testID="first-quest-camera-hint">
      <WordsIn text={COPY.camera} haptic="none" accessibilityRole="text" style={[type.title, styles.text]} />
      <WordsIn
        text={COPY.cameraIdeas[idea]}
        delay={idea === 0 ? 600 : 0}
        haptic="none"
        accessibilityRole="text"
        style={[type.title, styles.text, styles.idea]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  text: { color: ON_MEDIA_ICON, textAlign: 'center' },
  idea: { color: 'rgba(255,255,255,0.7)' },
});
