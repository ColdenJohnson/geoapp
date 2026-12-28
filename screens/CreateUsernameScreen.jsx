import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import auth from '@react-native-firebase/auth';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import IconButton from '@/components/ui/IconButton';
import PillButton from '@/components/ui/PillButton';
import { createFormStyles } from '@/components/ui/FormStyles';
import { AuthContext } from '@/hooks/AuthContext';
import { usePalette } from '@/hooks/usePalette';
import { searchUserByHandle, setUserHandle, updateUserProfile } from '@/lib/api';
import { trackStep } from '@/lib/analytics';
import {
  findExactHandleMatch,
  getHandleValidationMessage,
  normalizeHandleInput,
} from '@/lib/handleValidation';
import { space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const HANDLE_CHECK_DEBOUNCE_MS = 250;

export default function CreateUsernameScreen() {
  const { user, setUser, setProfile } = useContext(AuthContext);
  const [handleInput, setHandleInput] = useState('');
  const [availabilityState, setAvailabilityState] = useState('idle');
  const [saveError, setSaveError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const availabilityRequestIdRef = useRef(0);

  const colors = usePalette();
  const insets = useSafeAreaInsets();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const formStyles = useMemo(() => createFormStyles(colors), [colors]);

  const normalizedHandle = useMemo(() => normalizeHandleInput(handleInput), [handleInput]);
  const validationMessage = useMemo(() => getHandleValidationMessage(handleInput), [handleInput]);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const handleKeyboardShow = (event) => {
      setKeyboardHeight(event?.endCoordinates?.height ?? 0);
    };

    const handleKeyboardHide = () => {
      setKeyboardHeight(0);
    };

    const showSubscription = Keyboard.addListener(showEvent, handleKeyboardShow);
    const hideSubscription = Keyboard.addListener(hideEvent, handleKeyboardHide);

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    setSaveError('');
  }, [handleInput]);

  useEffect(() => {
    if (!normalizedHandle) {
      setAvailabilityState('idle');
      return undefined;
    }

    if (validationMessage) {
      setAvailabilityState('invalid');
      return undefined;
    }

    const requestId = availabilityRequestIdRef.current + 1;
    availabilityRequestIdRef.current = requestId;
    setAvailabilityState('checking');

    const timer = globalThis.setTimeout(async () => {
      const results = await searchUserByHandle(normalizedHandle);
      if (availabilityRequestIdRef.current !== requestId) {
        return;
      }

      const exactMatch = findExactHandleMatch(results, normalizedHandle);
      if (exactMatch && exactMatch.uid !== user?.uid) {
        setAvailabilityState('taken');
        return;
      }

      setAvailabilityState('available');
    }, HANDLE_CHECK_DEBOUNCE_MS);

    return () => globalThis.clearTimeout(timer);
  }, [normalizedHandle, user?.uid, validationMessage]);

  const handleGoBack = useCallback(async () => {
    if (isSigningOut) {
      return;
    }

    try {
      setIsSigningOut(true);
      setSaveError('');
      await auth().signOut();
      await AsyncStorage.removeItem('user_token');
      setUser(null);
    } catch (error) {
      console.error('Sign out failed from username gate:', error);
      setSaveError('Unable to go back right now. Please try again.');
    } finally {
      setIsSigningOut(false);
    }
  }, [isSigningOut, setUser]);

  const handleContinue = useCallback(async () => {
    if (!user?.uid || !normalizedHandle || validationMessage || availabilityState !== 'available' || isSaving) {
      return;
    }

    try {
      setIsSaving(true);
      setSaveError('');

      const handleResponse = await setUserHandle(normalizedHandle);
      if (!handleResponse?.success) {
        if (typeof handleResponse?.error === 'string' && handleResponse.error.toLowerCase().includes('taken')) {
          setAvailabilityState('taken');
          return;
        }
        setSaveError(handleResponse?.error || 'Unable to save that handle right now.');
        return;
      }

      const updatedProfile = await updateUserProfile(user.uid, { display_name: normalizedHandle });
      if (!updatedProfile) {
        setSaveError('We saved your handle, but could not finish setup. Please try again.');
        return;
      }

      setProfile(updatedProfile);
      trackStep('username_created');
    } catch (error) {
      console.error('Failed to complete username setup:', error);
      setSaveError('Unable to save that handle right now.');
    } finally {
      setIsSaving(false);
    }
  }, [availabilityState, isSaving, normalizedHandle, setProfile, user?.uid, validationMessage]);

  const keyboardOffset = Platform.OS === 'ios'
    ? Math.max(keyboardHeight - insets.bottom, 0)
    : keyboardHeight;
  const actionBarBottom = keyboardOffset > 0 ? keyboardOffset + space.s2 : space.s4;
  const isContinueDisabled = !normalizedHandle
    || !!validationMessage
    || availabilityState !== 'available'
    || isSaving
    || isSigningOut;

  const statusConfig = useMemo(() => {
    if (saveError) {
      return { text: saveError, style: styles.statusTextError };
    }
    if (validationMessage) {
      return { text: validationMessage, style: styles.statusTextError };
    }
    if (availabilityState === 'checking') {
      return { text: 'Checking availability...', style: styles.statusTextMuted };
    }
    if (availabilityState === 'taken') {
      return { text: 'That handle is already taken.', style: styles.statusTextError };
    }
    if (availabilityState === 'available') {
      return { text: 'Handle available.', style: styles.statusTextSuccess };
    }
    return { text: '3-20 letters, numbers, or underscores.', style: styles.statusTextMuted };
  }, [availabilityState, saveError, styles.statusTextError, styles.statusTextMuted, styles.statusTextSuccess, validationMessage]);

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <SafeAreaView style={styles.container}>
        <View style={styles.screen}>
          <View style={styles.header}>
            <View style={styles.headerSide}>
              <IconButton name="chevron.left" accessibilityLabel="Go back" onPress={handleGoBack} />
            </View>
            <Text style={styles.brand}>SideQuest</Text>
            <View style={styles.headerSide}>
              <View style={styles.backButtonPlaceholder} />
            </View>
          </View>

          <View style={styles.content}>
            <View style={[styles.section, styles.usernameSection]}>
              <Text style={styles.title}>Create a username</Text>
              <Text style={styles.subtitle}>This will be your unique handle ID.</Text>

              <TextInput
                testID="create-username-input"
                style={[
                  formStyles.input,
                  (validationMessage || availabilityState === 'taken') ? styles.invalidInput : null,
                  availabilityState === 'available' ? styles.validInput : null,
                ]}
                placeholder="your_handle"
                value={handleInput}
                onChangeText={setHandleInput}
                autoCapitalize="none"
                autoCorrect={false}
                placeholderTextColor={colors.textMuted}
                selectionColor={colors.accent}
                cursorColor={colors.text}
              />
              <Text style={[styles.statusTextBase, statusConfig.style]}>
                {statusConfig.text}
              </Text>
            </View>
          </View>

          <View style={[styles.actionBar, { bottom: actionBarBottom }]}>
            <PillButton
              label="Continue"
              onPress={handleContinue}
              disabled={isContinueDisabled}
              loading={isSaving}
              style={styles.primaryButton}
            />
          </View>
        </View>
      </SafeAreaView>
    </TouchableWithoutFeedback>
  );
}

function createStyles(colors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.canvas,
    },
    screen: {
      flex: 1,
      position: 'relative',
    },
    header: {
      height: 72,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: space.s5,
    },
    headerSide: {
      width: 44,
      alignItems: 'flex-start',
      justifyContent: 'center',
    },
    backButtonPlaceholder: {
      width: 44,
      height: 44,
    },
    brand: {
      ...type.title,
      color: colors.text,
      flex: 1,
      textAlign: 'center',
    },
    content: {
      flex: 1,
      width: '100%',
      maxWidth: 420,
      alignSelf: 'center',
      paddingHorizontal: space.s5,
      paddingTop: space.s4,
      paddingBottom: 132,
      justifyContent: 'flex-start',
    },
    section: {
      width: '100%',
    },
    usernameSection: {
      marginTop: space.s6,
    },
    title: {
      ...type.displayL,
      color: colors.text,
      marginBottom: space.s2,
    },
    subtitle: {
      ...type.meta,
      color: colors.textMuted,
      marginBottom: space.s6,
    },
    invalidInput: {
      borderWidth: 2,
      borderColor: colors.danger,
    },
    validInput: {
      borderWidth: 2,
      borderColor: colors.success,
    },
    statusTextBase: {
      ...type.meta,
      marginTop: space.s2,
    },
    statusTextMuted: {
      color: colors.textMuted,
    },
    statusTextError: {
      color: colors.danger,
    },
    statusTextSuccess: {
      color: colors.success,
    },
    actionBar: {
      position: 'absolute',
      left: space.s5,
      right: space.s5,
    },
    primaryButton: {
      width: '100%',
    },
  });
}
