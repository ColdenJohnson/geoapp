// How many friends were invited, up to three: a line with a place for each. The next place breathes; an invited friend's photo pops
// into it and the line grows up to there.
import React, { useContext, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';

import Avatar from '@/components/friends/Avatar';
import Arrive from '@/components/onboarding/Arrive';
import { useContactPhoto } from '@/components/onboarding/friends/ContactRow';
import { StepContext } from '@/components/onboarding/stepContext';
import { IconSymbol } from '@/components/ui/IconSymbol';
import { usePalette } from '@/hooks/usePalette';
import { heavy, outExpo, pop, success } from '@/lib/onboarding/feel';
import { displayFonts } from '@/theme/typography';

export const PLACES = 3;
const SIZE = 54;

// The photo of a friend who joined, else the one in the user's contacts. We don't always know who it was.
function Face({ friend }) {
  const colors = usePalette();
  const contactPhoto = useContactPhoto(friend.contactId);
  const photo = friend.photo_url || contactPhoto;
  if (photo || friend.display_name) return <Avatar user={{ ...friend, photo_url: photo }} size={SIZE - 6} />;
  return <IconSymbol name="checkmark" size={22} weight="heavy" color={colors.accentTextOn} />;
}

function Place({ index, friend, isNext }) {
  const colors = usePalette();
  const { active, reduceMotion } = useContext(StepContext);
  const scale = useSharedValue(1);
  const filled = Boolean(friend);
  const wasFilled = useRef(filled);

  useEffect(() => {
    if (!filled || wasFilled.current) return;
    wasFilled.current = true;
    if (index === PLACES - 1) success();
    else heavy();
    cancelAnimation(scale);
    scale.value = reduceMotion ? 1 : withSequence(withTiming(0.8, { duration: 70 }), withSpring(1, pop));
  }, [filled, index, reduceMotion, scale]);
  useEffect(() => {
    if (!isNext || !active || reduceMotion) return undefined;
    scale.value = withRepeat(withSequence(
      withTiming(1.05, { duration: 500, easing: Easing.inOut(Easing.sin) }),
      withTiming(1, { duration: 500, easing: Easing.inOut(Easing.sin) }),
    ), -1);
    return () => {
      cancelAnimation(scale);
      scale.value = 1;
    };
  }, [active, isNext, reduceMotion, scale]);

  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[styles.place, { backgroundColor: filled ? colors.accent : colors.chip }, animated]}>
      {filled ? <Face friend={friend} /> : (
        <Text allowFontScaling={false} style={[styles.number, { color: isNext ? colors.text : colors.textMuted }]}>{index + 1}</Text>
      )}
    </Animated.View>
  );
}

// friends: [{ display_name, photo_url, contactId }], all optional.
export default function InviteProgress({ friends }) {
  const colors = usePalette();
  const { reduceMotion } = useContext(StepContext);
  const count = Math.min(friends.length, PLACES);
  const grown = useSharedValue(0);
  useEffect(() => {
    grown.value = withTiming(Math.max(0, count - 1) / (PLACES - 1), { duration: reduceMotion ? 0 : 300, easing: outExpo });
  }, [count, grown, reduceMotion]);
  const line = useAnimatedStyle(() => ({ width: `${grown.value * 100}%` }));
  return (
    <View style={styles.row} accessible accessibilityLabel={`${count} of ${PLACES} invited`} testID="invite-progress">
      <View style={[styles.line, { backgroundColor: colors.chip }]}>
        <Animated.View style={[styles.grown, { backgroundColor: colors.accent }, line]} />
      </View>
      {Array.from({ length: PLACES }, (_, index) => (
        <Arrive key={index} delay={index * 70} rise={14} duration={320}>
          <Place index={index} friend={friends[index]} isNext={index === friends.length} />
        </Arrive>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  line: { position: 'absolute', left: SIZE / 2, right: SIZE / 2, top: SIZE / 2 - 3, height: 6 },
  grown: { height: 6 },
  place: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: displayFonts.black, fontSize: 22 },
});
