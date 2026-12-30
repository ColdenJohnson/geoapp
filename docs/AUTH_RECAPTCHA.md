# Phone login: why users see reCAPTCHA, and the fix

Investigated 2026-12-22.

## How iOS phone auth decides whether to show reCAPTCHA

`lib/onboarding/phoneAuth.js` calls `auth().signInWithPhoneNumber()` (and `verifyPhoneNumber()` to add a number to an Apple account) from **`@react-native-firebase/auth`**, which runs the **native** FirebaseAuth iOS SDK (11.15). The Firebase JS SDK is not used for phone auth, so a JS reCAPTCHA verifier is not the cause.

The native SDK's flow (`Pods/FirebaseAuth/.../PhoneAuthProvider.swift`, `verifyClient`) works like this:

1. On the **simulator**, it always uses reCAPTCHA. That is expected.
2. If an app credential is cached from an earlier successful silent push, it uses that credential.
3. Otherwise it gets the APNs token and calls `VerifyIosClient`. Firebase then sends a **silent push**, and the SDK waits for it.
4. If the push does not arrive before the server's timeout, the SDK falls back to **reCAPTCHA**. It logs `I-AUT000014 Failed to receive remote notification...`.

## What the data shows

These are Identity Toolkit request counts per hour over the last 30 days (Cloud Monitoring, `serviceruntime.googleapis.com/api/request_count`, read-only):

- Almost every real phone login shows `VerifyIosClient` → 200, followed by `GetProjectConfig` ×2 and `GetRecaptchaParam`. That is the step 3 → step 4 fallback.
- About 31 logins reached `VerifyIosClient`. Only **2** of them (both on 2026-12-15) finished without the reCAPTCHA calls.

So the app gets an APNs token and Firebase accepts it, but the silent push almost never reaches the app in time.

Ruled out:
- **Notification forwarding.** If the Firebase app delegate proxy were broken, the SDK's `checkNotificationForwarding` probe would throw `notificationNotForwarded`, and users would see an error, not reCAPTCHA. Swizzling is on (`FirebaseAppDelegateProxyEnabled` is unset, which means YES).
- **Console abuse settings.** The project's auth subtype is `FIREBASE_AUTH` (not upgraded to Identity Platform). `recaptchaConfig` is unset (no reCAPTCHA Enterprise SMS defense or risk-score threshold), and `smsRegionConfig` is empty (all regions allowed). None of these add challenges.
- **Team ID.** The Firebase iOS app `1:834952308922:ios:ee87…` has team `L54JWF8D54`, which matches `DEVELOPMENT_TEAM`.
- **Entitlement.** `aps-environment` is present (`development` in `SideQuest.entitlements`). Xcode rewrites it to `production` when it exports for App Store or TestFlight.

## Root cause

**`UIBackgroundModes` did not include `remote-notification`.** Silent (`content-available`) pushes go to `application(_:didReceiveRemoteNotification:fetchCompletionHandler:)` reliably only when that background mode is declared. Without it, iOS throttles or drops them, so the SDK times out and shows reCAPTCHA.

A second cause is possible and needs a console check (step 1 below). If Firebase has only an APNs **development certificate**, and not an APNs **auth key (.p8)**, pushes reach only sandbox builds and never reach TestFlight or App Store builds.

## What changed in the app

- `ios/SideQuest/Info.plist`: added `UIBackgroundModes = [remote-notification]`.
- `app.json` → `expo.ios.infoPlist.UIBackgroundModes`: the same value, so a future `expo prebuild` keeps it.

This takes effect only in a **new native build**. A JS/OTA update does not apply it.

The AppDelegate is unchanged. Firebase's swizzling already forwards the APNs token and notifications, and the forwarding probe passes.

## Console steps for you

1. **Firebase console → Project settings (gear) → Cloud Messaging → Apple app configuration → SideQuest (com.coldenjohnson.geode).**
   - Confirm that an **APNs Authentication Key** (.p8) is uploaded, with Key ID and Team ID `L54JWF8D54`.
   - If only "APNs Certificates" are listed, especially only a development certificate, upload a key. Create it in **developer.apple.com → Certificates, IDs & Profiles → Keys → +**, tick "Apple Push Notifications service (APNs)", and download the .p8.
   - One key works for both sandbox and production. You can reuse the key already uploaded to Expo for push.
2. **No change needed:** Firebase console → Authentication → Settings → SMS region policy is "allow all". reCAPTCHA SMS defense isn't enabled (the project isn't on Identity Platform). Leave both as they are; enabling SMS defense would add challenges, not remove them.
3. Optional, for diagnosis: Google Cloud console → Identity Platform → Settings → **Enable request logging** (or `monitoring.requestLogging.enabled`). This logs each auth request, so failures can be attributed per call.

## How to verify (real device, TestFlight)

The **simulator always shows reCAPTCHA**, so test on a phone.

1. Install the new TestFlight build on a real iPhone. Background App Refresh should be on and Low Power Mode off, because both affect silent pushes. Notification permission does *not* matter.
2. Delete and reinstall first, or use a device that has never logged in, so no cached app credential hides the result.
3. Log in with a real (non-test) phone number. Expected: no reCAPTCHA web sheet, and the SMS arrives directly.
4. Optionally, check Cloud Monitoring. A clean login is `VerifyIosClient` + `SendVerificationCode` with **no** `GetRecaptchaParam` / `GetProjectConfig` in the same minute. Use Metrics Explorer with metric `serviceruntime.googleapis.com/api/request_count`, filter `service = identitytoolkit.googleapis.com`, grouped by `method`.

Some users will still see reCAPTCHA, and that is expected. It happens when silent pushes are disabled on their device (Background App Refresh off, Low Power Mode, a bad network to APNs) or when they log in on a simulator.
