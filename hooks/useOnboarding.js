// The onboarding state machine (SPEC 1). OnboardingProvider sits above both the signed-out and the signed-in app, so one flow
// can span login. Screens use useOnboarding(); only OnboardingHost uses useOnboardingControls().
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import auth from '@react-native-firebase/auth';
import { AuthContext } from '@/hooks/AuthContext';
import { trackStep } from '@/lib/analytics';
import { completeOnboarding, getSuggestions } from '@/lib/onboarding/api';
import { claimPendingInvite, forgetPendingInvite, watchInviteLinks } from '@/lib/onboarding/pendingInvite';
import { getContacts, getNotifications } from '@/lib/onboarding/permissions';
import { loadDevice, loadProgress, saveDevice, saveProgress, sawOldIntro } from '@/lib/onboarding/progress';
import {
  canGoBack, FLOW_VERSION, getStep, isBefore, REPORTS_OWN_VIEW, resolvePhase, startOfPost, startOfPre, stepAfter, stepBefore,
} from '@/lib/onboarding/steps';

const noop = () => {};
// The default is what screens see in tests, without a provider: onboarding is over.
const OnboardingContext = createContext({ phase: 'off', step: null, guideStep: null, setGuideStep: noop, finishGuide: noop });
const ControlsContext = createContext(null);
export const useOnboarding = () => useContext(OnboardingContext);
export const useOnboardingControls = () => useContext(ControlsContext);

const WHO_ELSE_WAIT_MS = 4000; // "who else" is a bonus: never hold the flow for it
const LOGIN_RESULTS = { 'apple.com': 'apple', password: 'email' };
const track = (name, props) => trackStep(name, { flow: FLOW_VERSION, ...props });

export function OnboardingProvider({ children }) {
  const { user, profile, loadingAuth, loadingProfile, patchProfile } = useContext(AuthContext);
  const uid = user?.uid ?? null;
  const [device, setDeviceState] = useState(null); // { step }
  const [progress, setProgressState] = useState(null); // { uid, step, flow, guideUploaded, done }
  const [replay, setReplay] = useState(null); // dev only: { step }, shown whatever the account says
  const [guideStep, setGuideStepState] = useState('card');
  const [whoElse, setWhoElse] = useState(null);

  // Async work below reads the latest values from here.
  const latest = useRef({});
  Object.assign(latest.current, { user, profile });
  const preFlowRef = useRef({}); // `flow` values set before login (e.g. Apple's name), in memory only

  const setDevice = useCallback((next) => { setDeviceState(next); saveDevice(next); }, []);
  const setProgress = useCallback((next) => {
    latest.current.progress = next;
    setProgressState(next);
    if (next) saveProgress(next);
  }, []);

  const { phase, step } = resolvePhase({ loadingAuth, device, replay, user, loadingProfile, profile, progress });
  latest.current.step = step;
  latest.current.replay = replay;

  const flow = useMemo(() => {
    const read = () => latest.current.progress?.flow ?? preFlowRef.current;
    return {
      get: (key) => read()[key],
      set: (key, value) => {
        const current = latest.current.progress;
        if (current) setProgress({ ...current, flow: { ...current.flow, [key]: value } });
        else preFlowRef.current = { ...preFlowRef.current, [key]: value };
      },
    };
  }, [setProgress]);

  // The first step from `id` on that should show. Reports steps that are done without showing.
  const settle = useCallback(async (id) => {
    let current = id;
    let found = null;
    for (;;) {
      const definition = getStep(current);
      if (!definition.needs) break;
      const permissions = {};
      /* eslint-disable no-await-in-loop */
      if (current === 'notif') permissions.notif = (await getNotifications().catch(() => ({}))).status;
      if (current === 'contacts') {
        const { status } = await getContacts().catch(() => ({}));
        permissions.contacts = status;
        if (status === 'denied') flow.set('contacts', 'none');
      }
      if (current === 'who_else') {
        const added = flow.get('addedUids') || [];
        const result = added.length ? await Promise.race([
          getSuggestions({ basedOn: added }),
          new Promise((resolve) => { globalThis.setTimeout(() => resolve({ ok: false }), WHO_ELSE_WAIT_MS); }),
        ]) : { ok: false };
        found = result.ok ? result.data : null;
      }
      /* eslint-enable no-await-in-loop */
      if (definition.needs({ permissions, user: latest.current.user, profile: latest.current.profile, whoElse: found })) break;
      if (definition.autoDone) track(`onb_${current}_done`, { result: 'already' });
      current = stepAfter(current);
    }
    setWhoElse(current === 'who_else' ? found : null);
    return current;
  }, [flow]);

  // Only for people who are signing up: others get the friends hub, and must not leave an invite behind for the next account.
  latest.current.phase = phase;
  useEffect(() => watchInviteLinks(() => latest.current.phase !== 'off'), []);
  useEffect(() => { if (phase === 'off') forgetPendingInvite(); }, [phase]);

  // Launch: where to start before login.
  useEffect(() => {
    (async () => {
      const [saved, seen] = await Promise.all([loadDevice(), sawOldIntro()]);
      setDevice({ step: await settle(startOfPre(saved, seen)) });
    })();
  }, [setDevice, settle]);

  // Signing in: the auth listener, not the step, moves the flow on, and may be faster than the step's own onNext.
  const deviceReady = Boolean(device);
  useEffect(() => {
    if (!uid || !deviceReady) return;
    if (latest.current.sawSignedOut) {
      const provider = auth().currentUser?.providerData?.[0]?.providerId;
      if (latest.current.deviceStep === 'code') track('onb_code_done', { result: 'verified' });
      else track('onb_login_done', { result: LOGIN_RESULTS[provider] || 'phone' });
    }
    setDevice({ step: 'login' }); // after any sign-out, start at login
  }, [uid, deviceReady, setDevice]);
  latest.current.deviceStep = device?.step;
  if (!replay && phase === 'pre') latest.current.sawSignedOut = true;

  // Signed in and still onboarding: resume.
  const isOnboarding = Boolean(uid && !loadingProfile && !(profile?.handle && profile.onboarding?.state !== 'active'));
  useEffect(() => {
    if (!uid) {
      latest.current.progress = null;
      setProgressState(null);
      return undefined;
    }
    if (!isOnboarding || latest.current.progress?.uid === uid) return undefined;
    let cancelled = false;
    (async () => {
      const saved = await loadProgress(uid);
      if (cancelled) return;
      const next = { ...saved, uid, flow: { ...saved?.flow, ...preFlowRef.current } };
      preFlowRef.current = {};
      latest.current.progress = next; // so settle() can already read and write `flow`
      const start = await settle(startOfPost(saved, latest.current.profile));
      if (cancelled) {
        latest.current.progress = null;
        return;
      }
      // Killed after the photo was queued: the upload queue delivers it, so the guide is over.
      const guideOver = start === 'first_quest' && saved?.guideUploaded && !saved.done;
      setGuideStepState('card');
      setProgress({ ...latest.current.progress, step: start, ...(guideOver ? { done: 'finished' } : null) });
      if (guideOver) track('onb_done', { result: 'finished' });
    })();
    return () => { cancelled = true; };
  }, [uid, isOnboarding, setProgress, settle]);

  // Finished here but not yet on the server: tell it, and try again at each launch until it works.
  const outcome = progress?.uid === uid ? progress?.done : null;
  const serverState = profile?.onboarding?.state;
  useEffect(() => {
    if (!outcome || serverState !== 'active') return;
    completeOnboarding(outcome).then((result) => {
      if (result.ok) patchProfile({ onboarding: { ...latest.current.profile?.onboarding, state: 'done' } });
    });
  }, [outcome, serverState, patchProfile]);

  const show = useCallback((from, next) => {
    if (latest.current.step !== from) return; // the flow moved on meanwhile, e.g. signed out
    if (latest.current.replay) {
      setReplay({ step: next });
    } else if (getStep(next).phase === 'pre') {
      setDevice({ step: next });
    } else {
      setGuideStepState('card');
      setProgress({ ...latest.current.progress, step: next });
    }
  }, [setDevice, setProgress]);
  const goTo = useCallback(async (from, to) => show(from, await settle(to)), [settle, show]);

  // A step is done. Ignored once that step isn't current.
  const advance = useCallback((from, result, props) => {
    if (latest.current.step !== from) return;
    track(`onb_${from}_done`, { result, ...props });
    if (from === 'handle' && result === 'claimed' && !latest.current.replay) {
      patchProfile({ handle: flow.get('handle'), onboarding: { version: 1, state: 'active' } });
      trackStep('username_created');
    }
    if (from === 'name' && flow.get('name')) patchProfile({ display_name: flow.get('name') });
    if (getStep(from).phase === 'post' && isBefore('phone_link', from)) claimPendingInvite();

    if (from === 'login') {
      if (result === 'phone') {
        preFlowRef.current = {}; // a name from an Apple sign-in that wasn't finished
        goTo(from, 'number');
      }
      else if (latest.current.replay) setReplay(null);
      return; // Apple and email: the auth listener takes over
    }
    if (from === 'code') {
      if (latest.current.replay) setReplay(null);
      return;
    }
    goTo(from, stepAfter(from));
  }, [flow, goTo, patchProfile]);

  const goBack = useCallback(async (from) => {
    if (latest.current.step !== from || !canGoBack(from)) return;
    if (from === 'handle') {
      auth().signOut().catch((error) => console.warn('Sign out failed during onboarding', error)); // the step has asked first
      return;
    }
    const permissions = from === 'add_friends' ? { contacts: (await getContacts().catch(() => ({}))).status } : {};
    show(from, stepBefore(from, { permissions, profile: latest.current.profile, flow }));
  }, [flow, show]);

  const reportView = useCallback((id, props) => track(`onb_${id}_viewed`, props), []);

  const setGuideStep = useCallback((id) => {
    setGuideStepState(id);
    const current = latest.current.progress;
    if (['vote', 'page'].includes(id) && current && !current.guideUploaded) setProgress({ ...current, guideUploaded: true });
  }, [setProgress]);

  // reason: why a tour was skipped, for the dashboard (BE journeySteps SKIP_REASONS)
  const finishGuide = useCallback((result, reason) => {
    setReplay(null);
    const current = latest.current.progress;
    if (!current || current.done) return;
    track('onb_done', { result, ...(reason ? { reason } : null) });
    setProgress({ ...current, done: result });
  }, [setProgress]);

  const value = useMemo(() => ({
    phase, step, guideStep: phase === 'guide' ? guideStep : null, setGuideStep, finishGuide,
  }), [phase, step, guideStep, setGuideStep, finishGuide]);
  const controls = useMemo(() => ({
    flow, advance, goBack, reportView, whoElse,
    replayStep: (id) => { setGuideStepState('card'); setReplay({ step: id }); },
    skipToLogin: () => setDevice({ step: 'login' }),
    reportsOwnView: (id) => REPORTS_OWN_VIEW.includes(id),
  }), [flow, advance, goBack, reportView, whoElse, setDevice]);

  return (
    <ControlsContext.Provider value={controls}>
      <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>
    </ControlsContext.Provider>
  );
}
