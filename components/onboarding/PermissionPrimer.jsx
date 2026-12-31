// Our card before a system permission prompt, and another one if the answer is no (SPEC 1.1). Only the loud answer reaches the
// system prompt, so a "no" here never spends it.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import BackButton from '@/components/onboarding/BackButton';
import PrimerCard from '@/components/onboarding/PrimerCard';
import { StepContext } from '@/components/onboarding/stepContext';
import { usePalette } from '@/hooks/usePalette';
import { trackStep } from '@/lib/analytics';
import { light, medium, motion, outExpo, success, warning } from '@/lib/onboarding/feel';
import { FLOW_VERSION } from '@/lib/onboarding/steps';
import { space } from '@/theme/tokens';

const LANDING = [light, medium, warning];
const RESULTS = { granted: 'granted', limited: 'limited' };

function Layer({ depth, align, children }) {
  const { leaving, reduceMotion } = useContext(StepContext);
  const insets = useSafeAreaInsets();
  const shown = useSharedValue(0);
  const behind = useSharedValue(0);
  useEffect(() => {
    shown.value = withTiming(leaving ? 0 : 1, {
      duration: leaving ? motion.sheetOut : (reduceMotion ? motion.reduced : motion.sheetIn), easing: outExpo,
    });
  }, [leaving, reduceMotion, shown]);
  useEffect(() => {
    behind.value = withTiming(depth, { duration: reduceMotion ? motion.reduced : motion.sheetIn, easing: outExpo });
  }, [behind, depth, reduceMotion]);
  const animated = useAnimatedStyle(() => ({
    // The card before settles back and is gone: one question at a time.
    opacity: shown.value * Math.max(0, 1 - behind.value),
    transform: reduceMotion ? [] : [
      { translateY: (1 - shown.value) * 24 - behind.value * 28 },
      { scale: 1 - behind.value * 0.06 },
    ],
  }));
  return (
    <Animated.View
      pointerEvents={depth ? 'none' : 'box-none'}
      accessibilityElementsHidden={depth > 0}
      importantForAccessibility={depth ? 'no-hide-descendants' : 'auto'}
      style={[StyleSheet.absoluteFill, animated]}
    >
      <ScrollView
        contentContainerStyle={[styles.center, align === 'bottom' && styles.bottom, { paddingTop: insets.top + space.s6, paddingBottom: insets.bottom + space.s6 }]}
        alwaysBounceVertical={false}
      >
        {children}
      </ScrollView>
    </Animated.View>
  );
}

// card, declines: PrimerCard copy. request: () => Promise<{ status }>.
// align: 'bottom' leaves room for a scene above the cards. bare: no canvas, because the scene is drawn behind this component.
// stepId: a "no" that brings up another card is reported as it happens (onb_<stepId>_no1, _no2), so leaving on a later card can be told apart.
// onResult(result, { declines }): 'granted' | 'limited' | 'denied_ios' | 'declined'.
export default function PermissionPrimer({ card, declines, request, background, align = 'center', bare = false, stepId, onResult, testID }) {
  const colors = usePalette();
  const { active, leaving, onBack } = useContext(StepContext);
  const [declined, setDeclined] = useState(0);
  const [busy, setBusy] = useState(false);
  const finished = useRef(false);
  const cards = [card, ...declines];

  useEffect(() => {
    if (!active) return undefined;
    const timer = globalThis.setTimeout(LANDING[declined], 120); // as the card lands
    return () => globalThis.clearTimeout(timer);
  }, [active, declined]);

  const finish = (result) => {
    if (finished.current) return;
    finished.current = true;
    onResult(result, { declines: Math.min(declined, 2) });
  };

  const handleQuiet = () => {
    if (declined < declines.length) {
      if (stepId) trackStep(`onb_${stepId}_no${declined + 1}`, { flow: FLOW_VERSION });
      setDeclined(declined + 1);
    } else finish('declined');
  };

  const handleLoud = async () => {
    setBusy(true);
    try {
      const { status } = await request();
      const result = RESULTS[status] || 'denied_ios';
      if (result !== 'denied_ios') success();
      finish(result);
    } catch (error) {
      console.warn('Permission request failed', error);
      finish('denied_ios');
    }
  };

  return (
    <View testID={testID} style={[styles.screen, !bare && { backgroundColor: colors.canvas }]}>
      {background ? <View style={StyleSheet.absoluteFill} pointerEvents="none">{background}</View> : null}
      {cards.slice(0, declined + 1).map((copy, index) => (
        <Layer key={copy.title} depth={declined - index} align={align}>
          <PrimerCard
            {...copy}
            busy={busy}
            onQuiet={handleQuiet}
            onLoud={handleLoud}
            testID={`primer-card-${index}`}
          />
        </Layer>
      ))}
      {leaving || busy ? null : <BackButton floating onPress={declined ? () => setDeclined(declined - 1) : onBack} />}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  center: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: space.s4 },
  bottom: { justifyContent: 'flex-end' },
});
