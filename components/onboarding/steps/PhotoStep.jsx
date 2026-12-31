// The profile photo: examples of real people pass by, then pick, fit in the circle, and done. The photo shows at once; the small copy
// is made and uploaded in the background, so nobody waits for it.
import React, { useCallback, useContext, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import Arrive from '@/components/onboarding/Arrive';
import PhotoCircle from '@/components/onboarding/PhotoCircle';
import ExamplePhotos from '@/components/onboarding/photo/ExamplePhotos';
import PhotoCropper, { EFFECTS_ROOM } from '@/components/onboarding/photo/PhotoCropper';
import SourceButton from '@/components/onboarding/photo/SourceButton';
import usePhotoPicker, { BAD_PHOTO } from '@/components/onboarding/photo/usePhotoPicker';
import QuietButton from '@/components/onboarding/profile/QuietButton';
import StepTitle from '@/components/onboarding/profile/StepTitle';
import RingButton from '@/components/onboarding/RingButton';
import StepScreen from '@/components/onboarding/StepScreen';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { light } from '@/lib/onboarding/feel';
import { cropPhoto, sendProfilePhoto } from '@/lib/profilePhoto';
import { trackStep } from '@/lib/analytics';
import { FLOW_VERSION } from '@/lib/onboarding/steps';
import { sizes, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const NO_EFFECT = 'The effect didn’t work. Try again, or turn it off.';

const TITLES = {
  examples: { heading: 'Put a face to it', accentWord: 'face', sub: 'So friends know it’s really you.' },
  fit: { heading: 'Put a face to it', accentWord: 'face' },
  done: { heading: 'There you are', accentWord: 'are' },
};

export default function PhotoStep({ active, onNext, onSkip, flow, reduceMotion }) {
  const colors = usePalette();
  const { fontScale } = useWindowDimensions();
  const { user, profile, patchProfile } = useContext(AuthContext);
  const [mode, setMode] = useState(flow.get('photoUri') ? 'done' : 'examples'); // 'done' at once: resumed after a kill
  const [photo, setPhoto] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [stage, setStage] = useState(null);
  const source = useRef('library');
  const cropper = useRef(null);
  const saving = useRef(true); // resolves to whether the photo could be saved

  const onPicked = useCallback((picked, from) => {
    source.current = from;
    setPhoto(picked);
    setMode('fit');
  }, []);
  const { pick, busy, error, setError } = usePhotoPicker(onPicked);

  const reject = useCallback(() => {
    setPhoto(null);
    setMode('examples');
    setError(BAD_PHOTO);
  }, [setError]);

  const confirm = () => {
    if (mode !== 'fit' || !cropper.current) return;
    const { rect, bake } = cropper.current.confirm();
    setError('');
    setMode('done');
    saving.current = cropPhoto(user.uid, photo, rect, bake)
      .then((uri) => {
        flow.set('photoUri', uri);
        // Apart from the step's result, which keeps the first answer: someone may skip, come back and add one.
        trackStep('onb_photo_added', { flow: FLOW_VERSION, source: source.current });
        sendProfilePhoto(user.uid, uri, patchProfile);
        return true;
      })
      .catch((cause) => {
        console.warn('Could not crop the photo', cause?.message);
        if (bake) {
          setMode('fit');
          setError(NO_EFFECT);
        } else {
          reject();
        }
        return false;
      });
  };
  // The effect is drawn on this screen, so the next one waits for it. That takes a moment at most.
  const goOn = async () => { if (await saving.current) onNext('added'); };

  // From the examples, and from a photo chosen before a restart, back goes to the step before.
  const goBack = {
    fit: () => { setPhoto(null); setMode('examples'); },
    done: photo ? async () => { if (await saving.current) setMode('fit'); } : undefined, // one save at a time
  };

  const size = stage ? Math.round(Math.min(stage.width * 0.68, Math.max(160, stage.height - EFFECTS_ROOM * 2))) : 0;
  const name = flow.get('name') || profile?.display_name;
  const handle = flow.get('handle') || profile?.handle;
  // The title and the footer are as tall in every state, so the photo stays where it is.

  return (
    <StepScreen
      testID="step-photo"
      onBack={goBack[mode]}
      footer={(
        <View style={styles.footer}>
          {error ? <Text accessibilityLiveRegion="polite" style={[type.meta, styles.error, { color: colors.danger }]}>{error}</Text> : null}
          {mode === 'examples' ? (
            <>
              <SourceButton isOpen={isOpen} onOpen={() => { light(); setIsOpen(true); }} onPick={pick} busy={busy} reduceMotion={reduceMotion} />
              <QuietButton label="Later" onPress={() => onSkip()} testID="photo-skip" />
            </>
          ) : null}
          {mode === 'fit' ? (
            <>
              <RingButton label="Looks good" onPress={confirm} haptic={null} testID="photo-confirm" />
              <QuietButton label="Pick another" onPress={() => pick(source.current)} testID="photo-another" />
            </>
          ) : null}
          {mode === 'done' ? (
            <>
              <RingButton label="Continue" onPress={goOn} testID="photo-next" />
              {photo ? <View style={styles.noButton} /> : <QuietButton label="Pick another" onPress={() => pick(source.current)} testID="photo-another" />}
            </>
          ) : null}
        </View>
      )}
    >
      <StepTitle {...TITLES[mode]} style={{ minHeight: 76 * fontScale }} />
      <View
        testID="photo-stage"
        style={styles.stage}
        onLayout={(event) => {
          const { width, height } = event.nativeEvent.layout;
          // Once: the photo must not jump when the title or the buttons change height.
          setStage((now) => now ?? { width, height });
        }}
      >
        <View style={[styles.box, stage]}>
          {stage && mode === 'examples' ? <ExamplePhotos size={size} active={active} reduceMotion={reduceMotion} /> : null}
          {stage && photo && mode !== 'examples' ? (
            <PhotoCropper
              key={photo.uri}
              ref={cropper}
              photo={photo}
              size={size}
              width={stage.width}
              height={stage.height}
              locked={mode === 'done'}
              reduceMotion={reduceMotion}
              onError={reject}
            />
          ) : null}
          {stage && !photo && mode === 'done' ? <PhotoCircle uri={flow.get('photoUri')} size={size} pop /> : null}
          {stage && mode === 'done' ? (
            <Arrive delay={260} rise={12} duration={260} style={[styles.person, { top: (stage.height + size) / 2 + space.s4 }]}>
              <Text numberOfLines={1} style={[type.displayL, { color: colors.text }]}>{name || handle}</Text>
              {handle ? <Text numberOfLines={1} style={[type.body, { color: colors.textMuted }]}>{`@${handle}`}</Text> : null}
            </Arrive>
          ) : null}
        </View>
      </View>
    </StepScreen>
  );
}

const styles = StyleSheet.create({
  footer: { gap: space.s2, minHeight: 172, justifyContent: 'flex-end' }, // room for the two sources and "Later"
  error: { position: 'absolute', left: 0, right: 0, bottom: '100%', textAlign: 'center' },
  box: { alignItems: 'center', justifyContent: 'center' },
  // Out to the edges of the screen, past StepScreen's padding.
  stage: { flex: 1, minHeight: 240, marginHorizontal: -space.s6, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  person: { position: 'absolute', left: space.s6, right: space.s6, alignItems: 'center' },
  noButton: { height: sizes.iconButton },
});
