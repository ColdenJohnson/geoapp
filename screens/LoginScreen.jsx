import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
// import * as SecureStore from 'expo-secure-store';
// do this: https://docs.expo.dev/versions/latest/sdk/auth-session/
import {
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import auth from '@react-native-firebase/auth';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import CountryPicker, { DARK_THEME, DEFAULT_THEME } from 'react-native-country-picker-modal';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import AsyncStorage from '@react-native-async-storage/async-storage';
import IconButton from '@/components/ui/IconButton';
import { IconSymbol } from '@/components/ui/IconSymbol';
import PillButton from '@/components/ui/PillButton';
import { createFormStyles } from '@/components/ui/FormStyles';
import { useIsDarkMode, usePalette } from '@/hooks/usePalette';
import { trackStep } from '@/lib/analytics';
import { isAccountDisabledError, setBanned } from '@/lib/banned';
import { showTerms } from '@/lib/terms';
import { radii, space } from '@/theme/tokens';
import { type } from '@/theme/typography';

const PHONE_DIGIT_MIN_LENGTH = 7;
const CODE_LENGTH = 6;
// Firebase test number for e2e_tester (no SMS, code 123456).
const E2E_TEST_PHONE_NUMBER = '+16505553434';

export default function LoginScreen() {
  const [step, setStep] = useState('phone');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [smsCode, setSmsCode] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [cooldownSeconds, setCooldownSeconds] = useState(0);
  const [countryCode, setCountryCode] = useState('US');
  const [callingCode, setCallingCode] = useState('1');
  const [countryPickerVisible, setCountryPickerVisible] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [isSendingSms, setIsSendingSms] = useState(false);
  const [isConfirmingCode, setIsConfirmingCode] = useState(false);
  const [isEmailLoading, setIsEmailLoading] = useState(false);
  const [isAppleLoading, setIsAppleLoading] = useState(false);
  const [isAppleAuthAvailable, setIsAppleAuthAvailable] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [agreedToTerms, setAgreedToTerms] = useState(true);
  const codeInputRef = useRef(null);
  const lastAutoSubmittedCodeRef = useRef('');

  const colors = usePalette();
  const isDarkMode = useIsDarkMode();
  const insets = useSafeAreaInsets();
  const countryPickerTheme = useMemo(() => (
    isDarkMode ? DARK_THEME : DEFAULT_THEME
  ), [isDarkMode]);
  const styles = useMemo(() => createStyles(colors), [colors]);
  const formStyles = useMemo(() => createFormStyles(colors), [colors]);

  useEffect(() => { trackStep('login_viewed'); }, []);

  useEffect(() => {
    if (cooldownSeconds <= 0) return undefined;
    const timer = globalThis.setInterval(() => {
      setCooldownSeconds((prev) => {
        if (prev <= 1) {
          globalThis.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => globalThis.clearInterval(timer);
  }, [cooldownSeconds]);

  useEffect(() => {
    const syncNetworkState = (state) => {
      setIsOffline(state?.isConnected === false);
    };

    NetInfo.fetch()
      .then(syncNetworkState)
      .catch((error) => {
        console.warn('Failed to inspect network state on login screen', error);
      });

    const unsubscribe = NetInfo.addEventListener(syncNetworkState);
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    let cancelled = false;

    if (Platform.OS !== 'ios') {
      setIsAppleAuthAvailable(false);
      return undefined;
    }

    AppleAuthentication.isAvailableAsync()
      .then((available) => {
        if (!cancelled) {
          setIsAppleAuthAvailable(Boolean(available));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setIsAppleAuthAvailable(false);
        }
        console.warn('Failed to determine Apple authentication availability', error);
      });

    return () => {
      cancelled = true;
    };
  }, []);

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
    if (step !== 'verify') {
      return undefined;
    }

    const timer = globalThis.setTimeout(() => {
      codeInputRef.current?.focus();
    }, 150);

    return () => globalThis.clearTimeout(timer);
  }, [step]);

  useEffect(() => {
    if (smsCode.length < CODE_LENGTH) {
      lastAutoSubmittedCodeRef.current = '';
    }
  }, [smsCode]);

  const normalizedPhoneNumber = phoneNumber.replace(/\D/g, '');
  const hasValidPhoneNumber = normalizedPhoneNumber.length >= PHONE_DIGIT_MIN_LENGTH;
  const hasCompleteCode = smsCode.length === CODE_LENGTH;
  const hasEmailCredentials = email.trim().length > 0 && password.length > 0;
  const formattedVerificationPhone = useMemo(() => {
    const e164 = normalizedPhoneNumber ? `+${callingCode}${normalizedPhoneNumber}` : '';
    if (!e164) {
      return '';
    }

    try {
      const parsed = parsePhoneNumberFromString(e164);
      return parsed?.formatInternational() || e164;
    } catch {
      return e164;
    }
  }, [callingCode, normalizedPhoneNumber]);
  const isPrimaryLoading = step === 'phone'
    ? isSendingSms
    : step === 'verify'
      ? isConfirmingCode
      : isEmailLoading;

  const resetPhoneVerification = ({ clearCooldown = false } = {}) => {
    setConfirmation(null);
    setSmsCode('');
    lastAutoSubmittedCodeRef.current = '';
    if (clearCooldown) {
      setCooldownSeconds(0);
    }
  };

  const persistCurrentUserToken = async (missingUserMessage) => {
    const user = auth().currentUser;
    if (!user) {
      throw new Error(missingUserMessage);
    }

    const token = await user.getIdToken();
    await AsyncStorage.setItem('user_token', token);
  };

  const requestPhoneVerification = async () => {
    if (!hasValidPhoneNumber || isSendingSms) {
      return;
    }

    try {
      setErrorMsg('');
      setIsSendingSms(true);
      setSmsCode('');

      // This triggers app verification (silent APNs / reCAPTCHA) and sends the SMS.
      const e164 = `+${callingCode}${normalizedPhoneNumber}`;
      // Dev builds skip that verification for the e2e test number: on a fresh simulator it is a
      // reCAPTCHA challenge, which blocks scripted logins (docs/NEW_USER_TESTING.md).
      auth().settings.appVerificationDisabledForTesting = __DEV__ && e164 === E2E_TEST_PHONE_NUMBER;
      const confirm = await auth().signInWithPhoneNumber(e164);
      setConfirmation(confirm);
      trackStep('code_requested');
      setCooldownSeconds(30);
      setStep('verify');
    } catch (err) {
      setConfirmation(null);
      if (isAccountDisabledError(err)) setBanned(true);
      setErrorMsg(err?.message || String(err));
    } finally {
      setIsSendingSms(false);
    }
  };

  const handleEmailLogin = async () => {
    if (!hasEmailCredentials || isEmailLoading) {
      return;
    }

    try {
      setErrorMsg('');
      setIsEmailLoading(true);
      await auth().signInWithEmailAndPassword(email.trim(), password);
      await persistCurrentUserToken('Email login succeeded, but we could not finish signing you in. Please try again.');
      // AuthContext is sourced from Firebase listeners; avoid writing a partial user object here.
    } catch (err) {
      if (isAccountDisabledError(err)) setBanned(true);
      setErrorMsg(err?.message || String(err));
    } finally {
      setIsEmailLoading(false);
    }
  };

  const handleConfirmCode = useCallback(async () => {
    if (!hasCompleteCode || isConfirmingCode) {
      return;
    }

    try {
      setErrorMsg('');
      setIsConfirmingCode(true);
      if (!confirmation || typeof confirmation.confirm !== 'function') {
        throw new Error('We could not finish setting up phone verification. Please request a new text.');
      }

      await confirmation.confirm(smsCode);
      await persistCurrentUserToken('Verification succeeded, but we could not finish signing you in. Please try again.');
      // AuthContext is sourced from Firebase listeners; avoid writing a partial user object here.
    } catch (err) {
      if (isAccountDisabledError(err)) setBanned(true);
      setErrorMsg(err?.message || String(err));
    } finally {
      setIsConfirmingCode(false);
    }
  }, [confirmation, hasCompleteCode, isConfirmingCode, smsCode]);

  const handleBackFromVerify = () => {
    setErrorMsg('');
    resetPhoneVerification({ clearCooldown: true });
    setStep('phone');
  };

  const handleBackFromEmail = () => {
    setErrorMsg('');
    setStep('phone');
  };

  const handleAppleLogin = async () => {
    if (Platform.OS !== 'ios' || !isAppleAuthAvailable || isAppleLoading) {
      return;
    }

    if (isOffline) {
      setErrorMsg('No network connection. Reconnect to continue.');
      return;
    }

    try {
      setErrorMsg('');
      setIsAppleLoading(true);

      const rawNonce = Crypto.randomUUID();
      const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
      const appleCredential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: hashedNonce,
      });

      if (!appleCredential?.identityToken) {
        throw new Error('Apple sign-in did not return an identity token. Please try again.');
      }

      const firebaseCredential = auth.AppleAuthProvider.credential(
        appleCredential.identityToken,
        rawNonce,
      );

      await auth().signInWithCredential(firebaseCredential);
      await persistCurrentUserToken('Apple sign-in succeeded, but we could not finish signing you in. Please try again.');
    } catch (err) {
      if (err?.code === 'ERR_REQUEST_CANCELED') {
        return;
      }
      if (isAccountDisabledError(err)) setBanned(true);
      setErrorMsg(err?.message || String(err));
    } finally {
      setIsAppleLoading(false);
    }
  };

  useEffect(() => {
    if (step !== 'verify' || smsCode.length !== CODE_LENGTH || isConfirmingCode) {
      return;
    }
    if (lastAutoSubmittedCodeRef.current === smsCode) {
      return;
    }

    lastAutoSubmittedCodeRef.current = smsCode;
    handleConfirmCode();
  }, [handleConfirmCode, isConfirmingCode, smsCode, step]);

  const renderHeader = () => (
    <View style={styles.header}>
      <View style={styles.headerSide}>
        {step === 'phone' ? (
          <View style={styles.backButtonPlaceholder} />
        ) : (
          <IconButton
            name="chevron.left"
            accessibilityLabel="Go back"
            onPress={step === 'verify' ? handleBackFromVerify : handleBackFromEmail}
          />
        )}
      </View>
      <Text style={styles.brand}>SideQuest</Text>
      <View style={styles.headerSide}>
        <View style={styles.backButtonPlaceholder} />
      </View>
    </View>
  );

  const renderPhoneStep = () => (
    <View style={[styles.section, styles.phoneSection]}>
      <Text style={styles.title}>What&apos;s your phone number?</Text>
      <View>
        <View style={styles.phoneRow}>
          <Pressable
            onPress={() => setCountryPickerVisible(true)}
            style={styles.countryButton}
          >
            <CountryPicker
              withFilter
              withFlag
              withCallingCode
              withCallingCodeButton
              countryCode={countryCode}
              theme={countryPickerTheme}
              visible={countryPickerVisible}
              onClose={() => setCountryPickerVisible(false)}
              onSelect={(country) => {
                setCountryCode(country.cca2);
                const nextCallingCode = country.callingCode?.[0];
                if (nextCallingCode) {
                  setCallingCode(nextCallingCode);
                }
                setCountryPickerVisible(false);
              }}
            />
          </Pressable>
          <TextInput
            testID="phone-number-input"
            placeholder="Phone number"
            value={phoneNumber}
            onChangeText={(text) => {
              setPhoneNumber(text.replace(/\D/g, ''));
              if (errorMsg) {
                setErrorMsg('');
              }
            }}
            autoCapitalize="none"
            keyboardType="phone-pad"
            style={[formStyles.input, styles.phoneInput]}
            placeholderTextColor={colors.textMuted}
            selectionColor={colors.accent}
            cursorColor={colors.text}
          />
        </View>
        {isAppleAuthAvailable ? (
          <View style={styles.appleAuthBlock}>
            <Text style={styles.altAuthLabel}>or</Text>
            <View
              pointerEvents={isAppleLoading || isOffline || !agreedToTerms ? 'none' : 'auto'}
              style={[
                styles.appleButtonWrap,
                (isAppleLoading || isOffline || !agreedToTerms) && styles.appleButtonWrapDisabled,
              ]}
            >
              <AppleAuthentication.AppleAuthenticationButton
                testID="apple-sign-in-button"
                buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={isDarkMode
                  ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                  : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={radii.full}
                style={styles.appleButton}
                onPress={handleAppleLogin}
              />
            </View>
          </View>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setErrorMsg('');
            setStep('email');
          }}
          style={styles.emailLink}
        >
          <Text style={styles.emailLinkText}>I need to log in with email</Text>
        </Pressable>
      </View>
    </View>
  );

  const renderVerifyStep = () => {
    const codeDigits = Array.from({ length: CODE_LENGTH }, (_, index) => smsCode[index] ?? '');

    return (
      <View style={[styles.section, styles.verifySection]}>
        <Text style={styles.title}>Verify your number</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => codeInputRef.current?.focus()}
          style={styles.codeSlots}
        >
          {codeDigits.map((digit, index) => {
            const isFilled = Boolean(digit);
            const isActive = smsCode.length < CODE_LENGTH && index === smsCode.length;
            return (
              <View
                key={`code-slot-${index}`}
                style={[
                  styles.codeSlot,
                  index < CODE_LENGTH - 1 && styles.codeSlotGap,
                  isFilled && styles.codeSlotFilled,
                  isActive && styles.codeSlotActive,
                ]}
              >
                <Text style={[styles.codeDigit, !isFilled && styles.codePlaceholder]}>
                  {isFilled ? digit : '•'}
                </Text>
              </View>
            );
          })}
          <TextInput
            ref={codeInputRef}
            testID="sms-code-input"
            value={smsCode}
            onChangeText={(text) => {
              setSmsCode(text.replace(/\D/g, '').slice(0, CODE_LENGTH));
              if (errorMsg) {
                setErrorMsg('');
              }
            }}
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
            maxLength={CODE_LENGTH}
            selectionColor={colors.accent}
            cursorColor={colors.accent}
            style={styles.hiddenCodeInput}
          />
        </Pressable>
        {cooldownSeconds <= 0 ? (
          <Pressable
            accessibilityRole="button"
            disabled={isSendingSms}
            onPress={requestPhoneVerification}
            style={styles.resendLink}
          >
            <Text style={styles.resendText}>Resend code</Text>
          </Pressable>
        ) : null}
        {formattedVerificationPhone ? (
          <Text style={styles.verificationSentText}>
            Verification code sent to {formattedVerificationPhone}
          </Text>
        ) : null}
      </View>
    );
  };

  const renderEmailStep = () => (
    <View style={styles.section}>
      <Text style={styles.title}>Log in with email</Text>
      <View>
        <TextInput
          testID="email-input"
          placeholder="Email"
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            if (errorMsg) {
              setErrorMsg('');
            }
          }}
          autoCapitalize="none"
          keyboardType="email-address"
          style={[formStyles.input, styles.emailField]}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          cursorColor={colors.text}
        />
        <TextInput
          testID="password-input"
          placeholder="Password"
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            if (errorMsg) {
              setErrorMsg('');
            }
          }}
          secureTextEntry
          style={formStyles.input}
          placeholderTextColor={colors.textMuted}
          selectionColor={colors.accent}
          cursorColor={colors.text}
        />
      </View>
    </View>
  );

  const primaryLabel = step === 'email' ? 'Log In' : 'Continue';
  const primaryAction = step === 'phone' ? requestPhoneVerification : step === 'verify' ? handleConfirmCode : handleEmailLogin;
  const primaryDisabled = !agreedToTerms || (step === 'phone'
    ? !hasValidPhoneNumber || isSendingSms
    : step === 'verify'
      ? !hasCompleteCode || isConfirmingCode || isSendingSms
      : !hasEmailCredentials || isEmailLoading);
  const keyboardOffset = Platform.OS === 'ios'
    ? Math.max(keyboardHeight - insets.bottom, 0)
    : keyboardHeight;
  const actionBarBottom = keyboardOffset > 0 ? keyboardOffset + space.s2 : space.s4;

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
      <SafeAreaView style={styles.container}>
        <View style={styles.screen}>
          {renderHeader()}
          <View style={styles.content}>
            {isOffline ? (
              <View style={styles.offlineBanner}>
                <Text style={styles.offlineBannerText}>
                  No network connection. Reconnect to continue.
                </Text>
              </View>
            ) : null}

            {step === 'phone' ? renderPhoneStep() : null}
            {step === 'verify' ? renderVerifyStep() : null}
            {step === 'email' ? renderEmailStep() : null}

            {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}
          </View>

          <View style={[styles.actionBar, { bottom: actionBarBottom }]}>
            <PillButton
              label={primaryLabel}
              onPress={primaryAction}
              disabled={primaryDisabled}
              loading={isPrimaryLoading}
              style={styles.primaryButton}
            />
            {step !== 'verify' ? (
              <View style={styles.termsRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: agreedToTerms }}
                  accessibilityLabel="Agree to the Terms of Use"
                  hitSlop={12}
                  onPress={() => setAgreedToTerms((prev) => !prev)}
                  testID="terms-checkbox"
                >
                  <IconSymbol name={agreedToTerms ? 'checkmark.square.fill' : 'square'} size={12} color={colors.textMuted} />
                </Pressable>
                <Text style={styles.termsText} onPress={showTerms}>
                  I agree to the <Text style={styles.termsLink}>Terms of Use</Text>
                </Text>
              </View>
            ) : null}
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
    brand: {
      ...type.title,
      color: colors.text,
      flex: 1,
      textAlign: 'center',
    },
    section: {
      width: '100%',
    },
    phoneSection: {
      marginTop: space.s6,
    },
    verifySection: {
      marginTop: space.s6,
    },
    title: {
      ...type.displayL,
      color: colors.text,
      marginBottom: space.s6,
    },
    phoneRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    countryButton: {
      height: 52,
      paddingHorizontal: space.s3,
      borderRadius: radii.media,
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: space.s2,
    },
    phoneInput: {
      flex: 1,
    },
    emailLink: {
      alignSelf: 'center',
      marginTop: space.s4,
      paddingVertical: space.s1,
    },
    appleAuthBlock: {
      marginTop: space.s4,
      alignItems: 'center',
    },
    altAuthLabel: {
      ...type.meta,
      color: colors.textMuted,
      marginBottom: space.s2,
    },
    appleButtonWrap: {
      width: '100%',
      height: 52,
    },
    appleButtonWrapDisabled: {
      opacity: 0.55,
    },
    appleButton: {
      width: '100%',
      height: '100%',
    },
    emailLinkText: {
      ...type.meta,
      color: colors.textMuted,
    },
    codeSlots: {
      position: 'relative',
      flexDirection: 'row',
      justifyContent: 'space-between',
    },
    codeSlot: {
      flex: 1,
      minHeight: 64,
      borderRadius: radii.media,
      borderWidth: 2,
      borderColor: 'transparent',
      backgroundColor: colors.surface,
      alignItems: 'center',
      justifyContent: 'center',
    },
    codeSlotGap: {
      marginRight: space.s2,
    },
    codeSlotFilled: {
      backgroundColor: colors.surfaceRaised,
    },
    codeSlotActive: {
      borderColor: colors.accent,
    },
    codeDigit: {
      ...type.displayM,
      color: colors.text,
      textAlign: 'center',
    },
    codePlaceholder: {
      color: colors.textMuted,
    },
    hiddenCodeInput: {
      position: 'absolute',
      opacity: 0.01,
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
    },
    resendLink: {
      alignSelf: 'center',
      marginTop: space.s4,
      paddingVertical: space.s1,
    },
    resendText: {
      ...type.label,
      color: colors.text,
    },
    verificationSentText: {
      ...type.meta,
      color: colors.textMuted,
      textAlign: 'center',
      marginTop: space.s4,
    },
    emailField: {
      marginBottom: space.s3,
    },
    offlineBanner: {
      marginBottom: space.s4,
      paddingHorizontal: space.s4,
      paddingVertical: space.s3,
      borderRadius: radii.media,
      backgroundColor: colors.surface,
    },
    offlineBannerText: {
      ...type.label,
      color: colors.warning,
      textAlign: 'center',
    },
    actionBar: {
      position: 'absolute',
      left: space.s5,
      right: space.s5,
      maxWidth: 420,
      alignSelf: 'center',
    },
    primaryButton: {
      width: '100%',
    },
    termsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: space.s1,
      marginTop: space.s2,
    },
    termsText: {
      ...type.meta,
      fontSize: 11,
      color: colors.textMuted,
    },
    termsLink: {
      textDecorationLine: 'underline',
    },
    error: {
      ...type.label,
      color: colors.danger,
      marginTop: space.s4,
      textAlign: 'center',
    },
  });
}
