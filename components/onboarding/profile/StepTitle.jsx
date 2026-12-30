// The heading and the line under it, for a step that changes its words while it's on screen: the old ones leave first.
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import Arrive from '@/components/onboarding/Arrive';
import WordsIn, { wordsDuration } from '@/components/onboarding/WordsIn';
import { usePalette } from '@/hooks/usePalette';
import { motion } from '@/lib/onboarding/feel';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function StepTitle({ heading, accentWord, sub, align = 'left', style }) {
  const colors = usePalette();
  const [shown, setShown] = useState({ heading, accentWord, sub });
  const isLeaving = shown.heading !== heading;
  const line = isLeaving ? shown.sub : sub; // a new line under the same heading just replaces the old one

  useEffect(() => {
    if (!isLeaving) return undefined;
    const timer = globalThis.setTimeout(() => setShown({ heading, accentWord, sub }), motion.wordOut * 2);
    return () => globalThis.clearTimeout(timer);
  }, [accentWord, heading, isLeaving, sub]);

  return (
    <View style={style}>
      <WordsIn
        text={shown.heading}
        accentWord={shown.accentWord}
        exiting={isLeaving}
        style={[type.displayXL, { color: colors.text, textAlign: align }]}
      />
      {line ? (
        <Arrive key={line} delay={line === shown.sub ? wordsDuration(shown.heading) + 60 : 0}>
          <Text style={[type.body, styles.sub, { color: colors.textMuted, textAlign: align }, isLeaving && styles.gone]}>{line}</Text>
        </Arrive>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sub: { marginTop: space.s2, fontSize: 17, lineHeight: 24 },
  gone: { opacity: 0 },
});
