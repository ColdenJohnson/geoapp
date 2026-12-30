// The frame of a step: back button, a heading that arrives word by word, a line under it, the content, and a footer in
// thumb reach that stays above the keyboard. Scrolls when the text is large.
import React, { useContext } from 'react';
import { FlatList, KeyboardAvoidingView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import Arrive from '@/components/onboarding/Arrive';
import BackButton, { BAR } from '@/components/onboarding/BackButton';
import { StepContext } from '@/components/onboarding/stepContext';
import WordsIn, { wordsDuration } from '@/components/onboarding/WordsIn';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const BEAT = 80; // between the parts: heading, sub, content, footer
const LATEST = 560; // everything has landed within 900 ms

// onBack: only to do something else than the step before (see StepContext), e.g. back inside the step. null: no button now.
// list: FlatList props, for a long list under `children`. The heading scrolls away with it.
export default function StepScreen({
  heading, accentWord, sub, onBack, align = 'left', footer, keyboard = false, list, scrollRef, testID, children,
}) {
  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const { reduceMotion, topOffset = 0, onBack: toStepBefore } = useContext(StepContext);
  const textAlign = align;
  const headingEnd = reduceMotion || !heading ? 0 : Math.min(wordsDuration(heading), LATEST);
  const after = (beats) => (reduceMotion ? 0 : headingEnd + 60 + beats * BEAT);

  const scroll = {
    style: styles.fill,
    contentContainerStyle: styles.content,
    keyboardShouldPersistTaps: 'handled',
    showsVerticalScrollIndicator: false,
    alwaysBounceVertical: false,
  };
  const content = (
    <>
      {heading ? (
        <WordsIn text={heading} accentWord={accentWord} style={[type.displayXL, { color: colors.text, textAlign }]} />
      ) : null}
      {sub ? (
        <Arrive delay={after(0)}>
          {/* With the keyboard up there is little room: larger text would push the heading off the screen. */}
          <Text maxFontSizeMultiplier={keyboard ? 1.3 : undefined} style={[type.body, styles.sub, { color: colors.textMuted, textAlign }]}>{sub}</Text>
        </Arrive>
      ) : null}
      <Arrive delay={after(1)} rise={12} duration={260} style={styles.children}>{children}</Arrive>
    </>
  );

  return (
    <KeyboardAvoidingView
      enabled={keyboard}
      behavior="padding"
      keyboardVerticalOffset={topOffset}
      testID={testID}
      style={[styles.screen, { backgroundColor: colors.canvas, paddingTop: insets.top }]}
    >
      <View style={styles.bar}>
        <BackButton onPress={onBack === undefined ? toStepBefore : onBack} />
      </View>
      {list ? <FlatList {...scroll} {...list} ListHeaderComponent={<View>{content}</View>} /> : <ScrollView ref={scrollRef} {...scroll}>{content}</ScrollView>}
      {footer ? (
        <Arrive delay={after(2)} rise={12} duration={260} style={[styles.footer, { paddingBottom: Math.max(insets.bottom, space.s4) }]}>
          {footer}
        </Arrive>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fill: { flex: 1 },
  bar: { height: BAR, paddingHorizontal: space.s4, justifyContent: 'center', alignItems: 'flex-start' },
  content: { flexGrow: 1, paddingHorizontal: space.s6, paddingTop: space.s4, paddingBottom: space.s6 },
  sub: { marginTop: space.s2, fontSize: 17, lineHeight: 24 },
  children: { flexGrow: 1, marginTop: space.s6 },
  footer: { paddingHorizontal: space.s6, paddingTop: space.s2, gap: space.s2 },
});
