import { request, profilePath, language, copy, member } from './js/api/client.js';
import { shiftIsoDate } from './js/lib/utils.js';
import { showToast } from './js/components/ui.js';

function native(action, id, extra) {
  const result = window.prompt('somoy-reminders', JSON.stringify({ action, id, ...extra }));
  if (result == null) throw new Error(copy('রিমাইন্ডার চালু হয়নি।', 'Could not update reminders.'));
  return result;
}

const pending = new Map();
const subscriptions = () => JSON.parse(native('profiles')).filter(id => /^[a-f0-9]{24}$/i.test(id));

function remove(id) {
  pending.delete(id);
  native('remove', id);
}

async function sync(id) {
  const revision = Symbol();
  pending.set(id, revision);
  const path = profilePath(id) + '/medicine-schedule';
  const today = await request(path, { fresh: true });
  const tomorrow = shiftIsoDate(today.today, 1);
  const plans = today.plans.filter(plan => plan.active);
  const times = [];
  const at = (day, time) => Date.parse(day + 'T' + time + ':00+06:00');
  // [first, last, label]: the alarm lists every medicine due at the same minute by name.
  const entry = (plan, first, last) => {
    const label = [[plan.label, plan.value].filter(Boolean).join(' '), plan.dosage].filter(Boolean).join(' · ');
    return label ? [first, last, label.slice(0, 120)] : [first, last];
  };
  const starts = new Set();
  for (const plan of plans) {
    for (const dose of plan.doses) {
      if (!['upcoming', 'due'].includes(dose.status)) continue;
      const when = dose.snoozed_until ? Date.parse(dose.snoozed_until) : at(today.today, dose.at);
      if (when > Date.now()) times.push(entry(plan, when, when));
    }
    if (plan.ends_on >= tomorrow) starts.add(plan.starts_on > tomorrow ? plan.starts_on : tomorrow);
  }
  // Slots are returned only for the requested day. A new meal routine starts tomorrow.
  for (const day of starts) {
    const future = await request(path + '?on=' + day, { fresh: true });
    for (const plan of future.plans) {
      if (!plan.active || (plan.starts_on > tomorrow ? plan.starts_on : tomorrow) !== day) continue;
      for (const dose of plan.doses) times.push(entry(plan, at(day, dose.at), at(plan.ends_on, dose.at)));
    }
  }
  let name = '';
  try { name = member(id).name || ''; } catch { /* The alarm then says "your medicine". */ }
  if (pending.get(id) === revision) native('save', id, { times, english: language() === 'en', name: name.slice(0, 60) });
}

function refresh(ids = subscriptions()) {
  for (const id of ids) sync(id).catch(error => {
    if ([403, 404].includes(error.status)) remove(id);
    else showToast(copy('রিমাইন্ডার আপডেট হয়নি।', 'Could not refresh reminders. Reopen SHOMOY to retry.'), 'error');
  });
}

window.somoyAndroid = {
  googleSignIn() {
    return new Promise((resolve, reject) => {
      this.googleResult = (token, cancelled) => {
        delete this.googleResult;
        if (token) return resolve(token);
        const error = new Error(copy('Google সাইন ইন ব্যর্থ হয়েছে।', 'Google sign-in failed. Try again or use email.'));
        if (cancelled) error.code = 'auth/popup-closed-by-user';
        reject(error);
      };
      if (window.prompt('somoy-google') !== 'pending') this.googleResult(null, false);
    });
  },
  exact: () => native('exact') === 'yes',
  // Android 14+ asks the user before an app may show alarms over the lock screen.
  fullScreen: () => native('fullscreen') === 'yes',
  fullScreenSettings: () => native('fullscreen-settings'),
  settings: () => native('settings'),
  enabled: id => native('enabled', id) === 'yes',
  async set(id, enabled) {
    if (!enabled) return remove(id);
    const status = native('permission');
    const allowed = status === 'pending'
      ? await new Promise(resolve => { this.permissionResult = resolve; })
      : status === 'yes';
    if (!allowed) throw new Error(copy('সেটিংসে নোটিফিকেশন চালু করুন।', 'Allow SHOMOY notifications in Android settings.'));
    await sync(id);
  },
  clear() {
    pending.clear();
    native('clear');
  },
  reconcile(profiles) {
    const owners = new Set(profiles.filter(p => p.role === 'owner').map(p => p.id));
    for (const id of subscriptions()) if (!owners.has(id)) remove(id);
    refresh();
  },
  changed(path, method) {
    const id = path.split('/')[3];
    if (!subscriptions().includes(id)) return;
    if (method === 'DELETE' && path === profilePath(id)) remove(id);
    else refresh([id]);
  },
};

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (sessionStorage.getItem('somoy_session') || localStorage.getItem('somoy_session'))) refresh();
});
