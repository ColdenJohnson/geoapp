// The onboarding steps, in order, and the rules that decide which one shows (SPEC 1.1 and 1.4). Pure logic: no storage, no network.
export const FLOW_VERSION = 1; // sent as `flow` on every onb_ event

// needs(ctx): is the step shown? ctx = { permissions: { notif, contacts }, user, profile, flow, whoElse }.
// autoDone: when it isn't shown, report it as done with 'already'. Other steps that aren't shown send nothing.
export const STEPS = [
  { id: 'notif', phase: 'pre', needs: (ctx) => ctx.permissions.notif === 'undetermined', autoDone: true },
  { id: 'video', phase: 'pre' },
  { id: 'login', phase: 'pre' },
  { id: 'number', phase: 'pre' },
  { id: 'code', phase: 'pre' },
  { id: 'phone_link', phase: 'post', needs: (ctx) => !ctx.user?.phoneNumber },
  { id: 'handle', phase: 'post', needs: (ctx) => !ctx.profile?.handle },
  { id: 'name', phase: 'post' },
  { id: 'photo', phase: 'post', needs: (ctx) => !ctx.profile?.photo_url },
  { id: 'how', phase: 'post' },
  // Also when contacts are already allowed: that was for an older text, which didn't say that numbers are stored.
  { id: 'contacts', phase: 'post', needs: (ctx) => ctx.permissions.contacts !== 'denied', autoDone: true },
  { id: 'add_friends', phase: 'post' },
  { id: 'who_else', phase: 'post', needs: (ctx) => Boolean(ctx.whoElse?.items?.length) },
  { id: 'invite', phase: 'post' },
  { id: 'first_quest', phase: 'guide' },
];

const IDS = STEPS.map((step) => step.id);
export const getStep = (id) => STEPS[IDS.indexOf(id)];
export const isBefore = (a, b) => IDS.indexOf(a) < IDS.indexOf(b);
export const stepAfter = (id) => IDS[IDS.indexOf(id) + 1];

// Where the back button goes; on the login page it is a replay button. Never across a login or a claimed handle; from the handle it logs out, after asking.
// "Who else" is only about the people just added, so back passes it.
const BACK_TO = {
  login: 'video', number: 'login', code: 'number', photo: 'name', how: 'photo', contacts: 'how', add_friends: 'contacts', who_else: 'add_friends', invite: 'add_friends',
};
export const canGoBack = (id) => id === 'handle' || id in BACK_TO;
// ctx as for needs(). A photo picked in this sign-up can be changed.
export function stepBefore(id, ctx) {
  const to = BACK_TO[id];
  if (to === 'contacts' && !getStep(to).needs(ctx)) return stepBefore(to, ctx);
  if (to === 'photo' && !getStep(to).needs(ctx) && !ctx.flow.get('photoUri')) return stepBefore(to, ctx);
  return to;
}

// These report what they show (how many people, which tier), so they call onViewed(props) themselves.
export const REPORTS_OWN_VIEW = ['add_friends', 'who_else'];

// Where a launch starts for someone signed out.
export function startOfPre(device, sawOldIntro) {
  if (!device) return sawOldIntro ? 'login' : 'notif'; // an older build's user who signed out
  return ['notif', 'video'].includes(device.step) ? device.step : 'login'; // number and code aren't stored
}

// Where a launch starts for a signed-in user who is still onboarding.
export function startOfPost(saved, profile) {
  const known = getStep(saved?.step);
  if (!profile?.handle) return saved?.step === 'handle' ? 'handle' : 'phone_link';
  return known && known.phase !== 'pre' ? saved.step : 'photo'; // no local progress: a reinstall
}

// Who sees what, checked in this order (SPEC 1.4).
export function resolvePhase({ loadingAuth, device, replay, user, loadingProfile, profile, progress }) {
  if (loadingAuth || !device) return { phase: 'loading', step: null };
  if (replay) return { phase: getStep(replay.step).phase, step: replay.step };
  if (!user?.uid) return { phase: 'pre', step: device.step };
  // Not loaded, which includes a failed load. It never means "no handle".
  if (loadingProfile) return { phase: 'resolving', step: null };
  // Existing users have no onboarding record. The profile alone decides it, so they wait for nothing.
  if (profile?.handle && profile.onboarding?.state !== 'active') return { phase: 'off', step: null };
  if (progress?.uid !== user.uid || !progress.step) return { phase: 'resolving', step: null };
  if (progress.done) return { phase: 'off', step: null };
  return { phase: getStep(progress.step).phase, step: progress.step };
}
