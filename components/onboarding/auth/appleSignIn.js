import auth from '@react-native-firebase/auth';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';

// onName(name): Apple gives the name only the first time ever, so it is handed over before anything else can fail.
export async function signInWithApple({ onName }) {
  const rawNonce = Crypto.randomUUID();
  const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
    nonce: hashedNonce,
  });
  const name = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ');
  if (name) onName(name);
  if (!credential.identityToken) throw new Error('Apple returned no identity token');
  await auth().signInWithCredential(auth.AppleAuthProvider.credential(credential.identityToken, rawNonce));
}
