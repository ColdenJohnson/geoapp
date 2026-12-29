// STUB: APP-A replaces this. Plays the selected video, with a mute button and a skip button that a tap shows.
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getSelectedVideo } from '@/assets/onboarding/videos';
import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import { playCue } from '@/lib/onboarding/feel';

export default function VideoStep({ active, onNext, onSkip }) {
  const insets = useSafeAreaInsets();
  const [video] = useState(getSelectedVideo);
  const [muted, setMuted] = useState(false);
  const [showSkip, setShowSkip] = useState(false);
  const player = useVideoPlayer(video.source, (p) => { p.loop = false; p.staysActiveInBackground = false; });

  useEffect(() => { player.muted = muted; }, [muted, player]);
  useEffect(() => {
    if (!active) {
      player.pause();
      return undefined;
    }
    player.play();
    let next = 0;
    const cues = globalThis.setInterval(() => {
      const now = player.currentTime * 1000;
      while (video.cues.haptics[next]?.t <= now + 30) {
        if (now - video.cues.haptics[next].t < 120) playCue(video.cues.haptics[next]);
        next += 1;
      }
    }, 16);
    const stalled = globalThis.setTimeout(() => { if (player.currentTime === 0) onNext('error', { muted }); }, 4000);
    const ended = player.addListener('playToEnd', () => onNext('finished', { muted }));
    const failed = player.addListener('statusChange', ({ status }) => { if (status === 'error') onNext('error', { muted }); });
    return () => {
      globalThis.clearInterval(cues);
      globalThis.clearTimeout(stalled);
      ended.remove();
      failed.remove();
    };
  }, [active, muted, onNext, player, video]);

  return (
    <View style={[styles.fill, { backgroundColor: video.cues.end.background }]} testID="step-video">
      <VideoView player={player} nativeControls={false} contentFit="cover" style={StyleSheet.absoluteFill} />
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setShowSkip(true)} accessibilityLabel="Show controls" testID="video-tap" />
      <View pointerEvents="box-none" style={[styles.controls, { top: insets.top + 8 }]}>
        <IconButton
          name={muted ? 'speaker.slash.fill' : 'speaker.wave.2.fill'}
          accessibilityLabel={muted ? 'Unmute' : 'Mute'}
          onPress={() => setMuted(!muted)}
        />
        {showSkip ? <PillButton label="Skip" accessibilityLabel="Skip video" variant="secondary" size="sm" onPress={() => onSkip({ muted })} testID="video-skip" /> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  controls: { position: 'absolute', left: 16, right: 80, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
});
