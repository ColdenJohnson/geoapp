// Asks for contacts under the user's own photo, then looks for friends in the same scene and shows who it found.
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { contactsIntroKey } from '@/components/friends/useContactsFlow';
import Arrive from '@/components/onboarding/Arrive';
import Orbit from '@/components/onboarding/friends/Orbit';
import { countKnown, findPeople } from '@/components/onboarding/friends/people';
import { useMe } from '@/components/onboarding/friends/useMe';
import PermissionPrimer from '@/components/onboarding/PermissionPrimer';
import { StepContext } from '@/components/onboarding/stepContext';
import WordsIn from '@/components/onboarding/WordsIn';
import { usePalette } from '@/hooks/usePalette';
import { outExpo, motion, soft, success } from '@/lib/onboarding/feel';
import { getNotifications, requestContacts } from '@/lib/onboarding/permissions';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const CARD = {
  title: 'Find your friends',
  accentWord: 'Find',
  body: 'See who from your contacts is already out there.',
  footnote: 'Phone numbers are sent to SideQuest and stored hashed. Names stay on your phone.',
  quietLabel: 'Don’t allow',
  loudLabel: 'Find friends',
};
const DECLINES = [
  {
    icon: 'person.2.slash.fill',
    title: 'Side quests are better with friends',
    accentWord: 'better',
    body: 'Without contacts, you’ll have to look people up one handle at a time.',
    quietLabel: 'Go without',
    loudLabel: 'Find friends',
  },
  {
    icon: 'exclamationmark.triangle.fill',
    title: 'Go in alone?',
    accentWord: 'alone',
    body: 'What we do with your contacts:',
    points: ['Names stay on your phone', 'Numbers are stored hashed, to match you with friends', 'We tell you when someone you know joins'],
    quietLabel: 'I’m sure',
    loudLabel: 'OK, find friends',
  },
];
const ACCESS = { granted: 'full', limited: 'limited' };
const LOOK_MS = 1500; // at least one full ring, also when the answer is instant
const PHOTOS_MS = 1200;
const FOUND_MS = 1900;
const EARLY_MS = 2800; // a sentence to read
const EARLY_SHORT_MS = 1600;

export default function ContactsStep({ onNext, flow }) {
  const colors = usePalette();
  const context = useContext(StepContext);
  const { height } = useWindowDimensions();
  const { me } = useMe(flow);
  const [stage, setStage] = useState('idle'); // idle (asking) | looking | found | early
  const [asking, setAsking] = useState(true); // the cards are still on their way out while looking
  const [found, setFound] = useState({ people: [], text: '', accent: undefined });
  const finish = useRef(null);
  const timers = useRef([]);
  const gone = useRef(false);

  const later = (run, ms) => timers.current.push(globalThis.setTimeout(run, ms));
  useEffect(() => () => {
    gone.current = true;
    timers.current.forEach((timer) => globalThis.clearTimeout(timer));
  }, []);

  // The photo sits above the cards, and moves to the middle when they leave.
  const lowered = useSharedValue(0);
  const drop = height * 0.12;
  const scene = useAnimatedStyle(() => ({ transform: [{ translateY: lowered.value * drop }] }));

  const handleResult = async (result, props) => {
    const access = ACCESS[result] || 'none';
    flow.set('contacts', access);
    // Asked and answered here, so the friends hub doesn't bring it up again by itself.
    AsyncStorage.setItem(contactsIntroKey(me.uid), 'true').catch(() => {});
    if (access === 'none') {
      onNext(result, props);
      return;
    }
    finish.current = () => onNext(result, props);
    setStage('looking');
    lowered.value = withTiming(1, { duration: context.reduceMotion ? 0 : 500, easing: outExpo });
    later(() => setAsking(false), motion.sheetOut);

    const [people] = await Promise.all([
      findPeople({ uid: me.uid, withContacts: true }),
      new Promise((resolve) => { later(resolve, LOOK_MS); }),
    ]);
    if (gone.current) return;
    if (!people.ok) { // add friends says so, and offers another try
      finish.current();
      return;
    }
    const count = countKnown(people);
    if (count) {
      // Their photos should be there when they take their places. A slow connection doesn't hold it up.
      const photos = [...people.invitedBy, ...people.items].slice(0, 6).map((person) => person.photo_url).filter(Boolean);
      await Promise.race([Image.prefetch?.(photos), new Promise((resolve) => { later(resolve, PHOTOS_MS); })]);
      if (gone.current) return;
      const text = `Found ${count} ${count === 1 ? 'person' : 'people'} you may know`;
      setFound({ people: [...people.invitedBy, ...people.items], text, accent: String(count) });
      setStage('found');
      success();
      AccessibilityInfo.announceForAccessibility(text);
      later(finish.current, FOUND_MS);
      return;
    }
    const { status } = await getNotifications().catch(() => ({}));
    if (gone.current) return;
    const willTell = status === 'granted';
    if (!willTell && !people.items.length) { // add friends opens with the same words, and what to do about it
      finish.current();
      return;
    }
    const text = `You’re early.${willTell ? ' We’ll tell you when someone you know joins.' : ''}`;
    setFound({ people: [], text, accent: 'early' });
    setStage('early');
    soft();
    AccessibilityInfo.announceForAccessibility(text);
    later(finish.current, willTell ? EARLY_MS : EARLY_SHORT_MS);
  };

  const cards = useMemo(() => ({ ...context, leaving: context.leaving || stage !== 'idle' }), [context, stage]);
  const done = stage === 'found' || stage === 'early';
  // Small screens: the whole scene fits above the card.
  const scale = Math.min(1, height / 852);

  return (
    <View style={[styles.fill, { backgroundColor: colors.canvas }]} testID="step-contacts">
      <Animated.View style={[styles.scene, { height: height * 0.56 }, scene]}>
        <Arrive duration={300} style={styles.fill}>
          <Orbit uri={me.photo_url} name={me.display_name} stage={stage} people={found.people} scale={scale} photoSize={132 * scale} />
        </Arrive>
      </Animated.View>
      {stage !== 'idle' ? (
        <View style={[styles.words, { top: height * 0.7 }]}>
          <WordsIn
            text={done ? found.text : 'Looking around'}
            accentWord={done ? found.accent : undefined}
            haptic={done ? 'none' : 'ends'}
            delay={done ? 0 : motion.sheetOut}
            style={[type.displayL, styles.centered, { color: colors.text }]}
          />
        </View>
      ) : null}
      {asking ? (
        <StepContext.Provider value={cards}>
          <PermissionPrimer card={CARD} declines={DECLINES} request={requestContacts} align="bottom" bare onResult={handleResult} />
        </StepContext.Provider>
      ) : null}
      {done ? ( // no need to wait for it
        <Pressable style={StyleSheet.absoluteFill} onPress={() => finish.current()} accessibilityRole="button" accessibilityLabel="Continue" testID="contacts-continue" />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  scene: { position: 'absolute', top: 0, left: 0, right: 0 },
  words: { position: 'absolute', left: space.s8, right: space.s8 },
  centered: { textAlign: 'center' },
});
