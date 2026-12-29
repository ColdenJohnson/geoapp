// components/ui/Toast.jsx
import React, { useRef, useState, useCallback, useEffect } from 'react';
import { Text, StyleSheet, Animated, Pressable } from 'react-native';
import BlurPill from '@/components/ui/BlurPill';
import { usePalette } from '@/hooks/usePalette';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

export function Toast({ message, bottomOffset = 96, onPress }) {
  const colors = usePalette();
  const anim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!message) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    }).start();
  }, [message, anim]);

  if (!message) return null;
  const translateY = anim.interpolate({
    inputRange: [0, 1],
    outputRange: [8, 0],
  });
  return (
    <Animated.View
      style={[styles.wrap, { bottom: bottomOffset, opacity: anim, transform: [{ translateY }] }]}
      pointerEvents={onPress ? 'box-none' : 'none'}
    >
      <Pressable onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : 'text'}>
        <BlurPill style={styles.pill}>
          <Text style={[type.label, styles.text, { color: colors.text }]} numberOfLines={3}>{message}</Text>
        </BlurPill>
      </Pressable>
    </Animated.View>
  );
}

export function useToast(defaultDuration = 2000) {
  const [message, setMessage] = useState(null);
  const [onPress, setOnPress] = useState(null);
  const timerRef = useRef(null);

  const hide = useCallback(() => {
    if (timerRef.current) {
      globalThis.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setMessage(null);
  }, []);

  const show = useCallback(
    (msg, duration = defaultDuration, action = null) => {
      if (timerRef.current) {
        globalThis.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      setMessage(msg);
      setOnPress(() => (action ? () => { hide(); action(); } : null));
      timerRef.current = globalThis.setTimeout(() => {
        setMessage(null);
        timerRef.current = null;
      }, duration);
    },
    [defaultDuration, hide]
  );

  return { message, show, hide, onPress };
}

// Small blurred pill, centered above the bottom bar.
const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: space.s4,
    right: space.s4,
    alignItems: 'center',
    zIndex: 20,
  },
  pill: {
    maxWidth: 360,
    paddingVertical: space.s3,
    paddingHorizontal: space.s5,
  },
  text: {
    textAlign: 'center',
  },
});
