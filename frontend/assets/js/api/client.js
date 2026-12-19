import { getDhakaToday } from '../lib/utils.js';

// Public screens still work when a browser blocks persistent storage.
function availableStorage(key) {
  try {
    const store = window[key];
    store.setItem('somoy_probe', '1');
    store.removeItem('somoy_probe');
    return store;
  } catch {
    const memory = new Map();
    return { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: k => memory.delete(k) };
  }
}
const storage = availableStorage('localStorage');
const tabStorage = availableStorage('sessionStorage');
const apiBase = document.querySelector('meta[name="somoy-api-base"]')?.content
  || (['127.0.0.1', 'localhost'].includes(location.hostname) && location.port !== '8000' ? 'http://127.0.0.1:8000' : '');
const cookieSession = location.protocol === 'https:' && new URL(apiBase || '/', location.href).origin === location.origin;
// Only the public half of a cookie-bound session may survive closing the tab.
const sessionStore = cookieSession ? storage : tabStorage;
const tokenKey = 'somoy_session';
let activeToken = sessionStore.getItem(tokenKey);
if (storage.getItem('somoy_access_token')) {
  storage.removeItem('somoy_access_token');
  storage.removeItem('somoy_user');
}
const userKey = 'somoy_user';
let account = null;
let profiles = [];
let selectedMember = null;

export function language() {
  return document.documentElement.lang === 'en' ? 'en' : 'bn';
}

export function copy(bn, en) {
  return language() === 'en' ? en : bn;
}

// Recent GET answers stay in memory so moving between screens does not wait on
// the network again. Any write clears the whole cache, and so does signing out.
const CACHE_MS = 30000;
const cache = new Map();

export function clearCache() {
  cache.clear();
}

export function request(path, options = {}) {
  const { method = 'GET', fresh = false } = options;
  if (method !== 'GET') {
    cache.clear();
    return send(path, options).finally(clearCache).then(data => {
      if (/\/reports(?:$|\?|\/[^/]+(?:\/confirm)?$)/.test(path)) notify();
      if (path.startsWith('/api/profiles/')) window.somoyAndroid?.changed(path, method);
      return data;
    });
  }
  const hit = cache.get(path);
  if (!fresh && hit && Date.now() - hit.at < CACHE_MS) return hit.data.then(copyOf);
  const data = send(path, options);
  const entry = { at: Date.now(), data };
  cache.set(path, entry);
  data.then(result => {
    if (result instanceof Blob && cache.get(path) === entry) cache.delete(path);
  }, () => {
    if (cache.get(path) === entry) cache.delete(path);
  });
  return data.then(copyOf);
}

// Callers may change what they get back, so each one receives its own copy.
function copyOf(data) {
  return data instanceof Blob ? data : structuredClone(data);
}

// Started by the inline script in index.html before the app's modules load.
function takeEarlyAccount() {
  const early = window.__somoyEarlyAccount;
  window.__somoyEarlyAccount = null;
  return early && early.token === sessionStore.getItem(tokenKey) ? early.response : null;
}

async function send(path, { method = 'GET', body, headers, early } = {}) {
  const outgoing = new Headers(headers);
  const token = activeToken;
  if (token !== sessionStore.getItem(tokenKey)) {
    resetTab();
    throw new Error(copy('আবার সাইন ইন করুন।', 'Please sign in again.'));
  }
  if (cookieSession && path === '/api/auth/firebase-session') outgoing.set('Authorization', 'Session cookie');
  if (token && !path.startsWith('/api/auth/firebase-')) outgoing.set('Authorization', `Bearer ${token}`);
  if (body !== undefined && !(body instanceof Blob)) {
    outgoing.set('Content-Type', 'application/json');
    body = JSON.stringify(body);
  }
  const response = await (early || fetch(`${apiBase}${path}`, { method, body, headers: outgoing }));
  const json = response.headers.get('content-type')?.includes('application/json');
  const data = json ? await response.json() : await response.blob();
  if (token !== activeToken || token !== sessionStore.getItem(tokenKey)) throw new Error(copy('সেশন বদলেছে।', 'Session changed.'));
  if (!response.ok) {
    const detail = data?.detail;
    const error = new Error(Array.isArray(detail) ? detail.map(item => item.msg).join('. ')
      : detail?.message || detail || `HTTP ${response.status}`);
    if (token && response.status === 401 && !path.startsWith('/api/auth/firebase-') && sessionStore.getItem(tokenKey) === token) {
      clearSession();
      notify();
    }
    error.status = response.status;
    error.code = detail?.code;
    throw error;
  }
  return data;
}

export function profilePath(id) {
  return `/api/profiles/${encodeURIComponent(id)}`;
}

export function member(id) {
  const profile = profiles.find(item => item.id === id);
  if (!profile) throw new Error(copy('পরিবারের সদস্য পাওয়া যায়নি।', 'Family member not found.'));
  return profile;
}

function toMember(profile) {
  return { ...profile, dob: profile.date_of_birth || '', role: profile.access };
}

async function refreshProfiles() {
  profiles = (await request('/api/profiles')).map(toMember);
}

const prefKey = key => `somoy_${key}`;
function readPreference(key, alternatives, fallback) {
  const value = storage.getItem(prefKey(key));
  return alternatives.includes(value) ? value : fallback;
}

function preferences() {
  return {
    lang: readPreference('language', ['bn', 'en'], language()),
    theme: readPreference('theme', ['light', 'dark'], document.documentElement.dataset.theme || 'light'),
    activeMemberId: selectedMember,
  };
}

let expiryTimer;
function expireOnTime() {
  clearTimeout(expiryTimer);
  if (!activeToken || activeToken !== sessionStore.getItem(tokenKey)) return;
  const remaining = Date.parse(account?.expiresAt) - Date.now();
  if (!Number.isFinite(remaining)) return;
  if (remaining > 0) {
    expiryTimer = setTimeout(expireOnTime, Math.min(remaining, 86400000));
  } else {
    clearSession();
    notify();
  }
}

function resetTab() {
  // Drop private UI and in-flight work without deleting another tab's new session.
  document.getElementById('app')?.replaceChildren();
  document.getElementById('modal-root')?.replaceChildren();
  location.reload();
}
function reconcileSession() {
  if (activeToken !== sessionStore.getItem(tokenKey)) resetTab();
  else expireOnTime();
}
window.addEventListener('storage', event => {
  if (event.key === tokenKey || event.key === null) {
    reconcileSession();
    return;
  }
  if (event.key === 'somoy_logout' && activeToken && event.newValue === account?.id) {
    clearSession();
    resetTab();
  }
});
window.addEventListener('pageshow', reconcileSession);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) reconcileSession();
});

async function clearBrowserReminders() {
  if (window.somoyAndroid || !navigator.serviceWorker) return;
  const registration = await navigator.serviceWorker.getRegistration('/assets/js/reminders-worker.js');
  if (!registration?.active?.scriptURL.endsWith('/assets/js/reminders-worker.js')) return;
  const subscription = await registration.pushManager?.getSubscription();
  const [unsubscribed] = await Promise.all([
    subscription ? subscription.unsubscribe() : true,
    registration.getNotifications?.().then(notices => notices.forEach(notice => notice.close())),
  ]);
  return unsubscribed;
}

function clearSession() {
  // Native reminder cleanup must never prevent clearing the signed-in UI.
  let nativeCleared = true;
  try { window.somoyAndroid?.clear(); } catch { nativeCleared = false; }
  cache.clear();
  // Assistant chats hold health details: never leave them behind after sign-out.
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith('somoy_assistant_chat')) window.sessionStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted sessionStorage
  }
  clearTimeout(expiryTimer);
  activeToken = null;
  sessionStore.removeItem(tokenKey);
  sessionStore.removeItem(userKey);
  workspace.clearPrivateData?.();
  account = null;
  profiles = [];
  selectedMember = null;
  return nativeCleared && clearBrowserReminders().catch(() => false);
}

async function firebase(action, payload) {
  const config = await request('/api/auth/firebase-config');
  if (!config.api_key) throw new Error(copy('সাইন ইন সাময়িকভাবে বন্ধ আছে।', 'Sign-in is temporarily unavailable.'));
  const query = new URLSearchParams({ key: config.api_key });
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:${action}?${query}`, {
    method: 'POST',
    credentials: 'omit',
    headers: { 'Content-Type': 'application/json', 'X-Firebase-Locale': language() },
    body: JSON.stringify(payload),
  });
  const data = await response.json();
  if (!response.ok) {
    const code = data.error?.message?.split(' : ')[0];
    const messages = {
      INVALID_LOGIN_CREDENTIALS: copy('ইমেইল বা পাসওয়ার্ড ভুল।', 'Email or password is incorrect.'),
      INVALID_PASSWORD: copy('ইমেইল বা পাসওয়ার্ড ভুল।', 'Email or password is incorrect.'),
      EMAIL_NOT_FOUND: copy('ইমেইল বা পাসওয়ার্ড ভুল।', 'Email or password is incorrect.'),
      EMAIL_EXISTS: copy('এই ইমেইল দিয়ে আগেই অ্যাকাউন্ট খোলা হয়েছে।', 'An account with this email already exists.'),
      WEAK_PASSWORD: copy('পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', 'Password must be at least 6 characters.'),
      INVALID_EMAIL: copy('ইমেইল ঠিকানাটি সঠিক নয়।', 'The email address is not valid.'),
      OPERATION_NOT_ALLOWED: copy('ইমেইল দিয়ে অ্যাকাউন্ট খোলা এখন বন্ধ আছে।', 'Email sign-up is currently disabled.'),
      TOO_MANY_ATTEMPTS_TRY_LATER: copy('পরে আবার চেষ্টা করুন।', 'Try again later.'),
    };
    const error = new Error(messages[code] || copy('অনুরোধটি সম্পন্ন হয়নি।', 'The request could not be completed.'));
    error.code = code;
    throw error;
  }
  return data;
}

const listeners = new Set();
function notify() {
  for (const listener of listeners) listener();
}

export const workspace = {
  subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  async initFromServer() {
    storage.removeItem('somoy_demo_state_v1');
    tabStorage.removeItem('somoy_workspace_demo');
    if (!sessionStore.getItem(tokenKey)) return;
    try {
      const saved = JSON.parse(sessionStore.getItem(userKey) || 'null');
      const identity = await request('/api/account?include_profiles=true', { early: takeEarlyAccount() });
      account = { ...saved, id: identity.id };
      if (Array.isArray(identity.profiles)) profiles = identity.profiles.map(toMember);
      else await refreshProfiles();
      window.somoyAndroid?.reconcile(profiles);
      expireOnTime();
    } catch (error) {
      if ([401, 403].includes(error.status)) clearSession();
      else {
        account = null;
        throw error;
      }
    }
  },
  async getBootstrap() {
    const remembered = account && storage.getItem(`somoy_last_member:${account.id}`);
    const active = profiles.find(profile => profile.id === (selectedMember || remembered))
      || profiles.find(profile => profile.is_self && profile.role === 'owner')
      || profiles.find(profile => profile.role === 'owner') || profiles[0] || null;
    selectedMember = active?.id || null;
    return {
      preferences: preferences(),
      session: { signedIn: Boolean(account), account },
      members: profiles,
      activeMember: active,
    };
  },
  async updatePreferences(patch) {
    if (['bn', 'en'].includes(patch.lang)) storage.setItem(prefKey('language'), patch.lang);
    if (['light', 'dark'].includes(patch.theme)) storage.setItem(prefKey('theme'), patch.theme);
    if (account && patch.activeMemberId) {
      selectedMember = member(patch.activeMemberId).id;
      storage.setItem(`somoy_last_member:${account.id}`, selectedMember);
    }
    return preferences();
  },
  async signIn({ email, password, previousPassword }) {
    const { idToken } = await firebase('signInWithPassword', { email: email.trim(), password, returnSecureToken: true });
    return exchangeSession(idToken, previousPassword, email.trim());
  },
  async signUp({ name, email, password, careMode }) {
    const address = email.trim();
    const { idToken } = await firebase('signUp', { email: address, password, returnSecureToken: true });
    try { await firebase('update', { idToken, displayName: name.trim(), returnSecureToken: true }); }
    catch { /* The display name is also sent with the first session. */ }
    await firebase('sendOobCode', { requestType: 'VERIFY_EMAIL', idToken });
    storage.setItem(pendingSignupKey(address), JSON.stringify({ name: name.trim(), careMode }));
  },
  async setCareMode(mode) {
    await request('/api/auth/preferences', { method: 'PUT', body: { care_mode: mode } });
    await refreshProfiles();
    notify();
  },
  prepareGoogleSignIn() {
    if (!googleAuth) {
      googleAuth = loadGoogleAuth().catch(error => {
        googleAuth = null;
        throw error;
      });
    }
    return googleAuth;
  },
  async signInWithGoogle() {
    if (window.somoyAndroid) {
      const token = await window.somoyAndroid.googleSignIn();
      const result = await firebase('signInWithIdp', {
        postBody: new URLSearchParams({ id_token: token, providerId: 'google.com' }).toString(),
        requestUri: location.origin + '/', returnSecureToken: true,
      });
      if (!result.idToken || !result.email) {
        throw new Error(copy('Google সাইন ইন ব্যর্থ হয়েছে।', 'Google sign-in failed.'));
      }
      return exchangeSession(result.idToken, '', result.email);
    }
    const { auth, sdk } = await workspace.prepareGoogleSignIn();
    auth.languageCode = language();
    const provider = new sdk.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const { user } = await sdk.signInWithPopup(auth, provider);
    let idToken;
    try { idToken = await user.getIdToken(); }
    finally { await sdk.signOut(auth); }
    return exchangeSession(idToken, '', user.email);
  },
  async signOut() {
    workspace.cancelAccountLink();
    const id = account?.id;
    const token = activeToken;
    const revoke = token && fetch(apiBase + '/api/auth/logout', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token }, keepalive: true,
      signal: AbortSignal.timeout?.(5000),
    }).then(response => response.ok || response.status === 401).catch(() => false);
    const cleanup = clearSession();
    if (id) {
      storage.setItem('somoy_logout', id);
      storage.removeItem('somoy_logout');
    }
    notify();
    const [revoked, cleaned] = await Promise.all([revoke, cleanup]);
    return (!token || revoked) && cleaned !== false;
  },
  cancelAccountLink() {
    pendingFirebaseToken = null;
    pendingEmail = '';
  },
  async createMember({ name, relationship, dob }) {
    const result = await request('/api/profiles', { method: 'POST', body: { name, relationship, date_of_birth: dob || null } });
    const item = toMember(result);
    profiles = [...profiles, item];
    notify();
    return item;
  },
  async updateMember(id, { name, relationship, dob }) {
    const { gender } = member(id);
    const result = await request(profilePath(id), {
      method: 'PUT', body: { name, relationship, date_of_birth: dob || null, gender },
    });
    const item = toMember(result);
    profiles = profiles.map(profile => profile.id === id ? item : profile);
    notify();
    return item;
  },
  async deleteMember(id) {
    await request(profilePath(id), { method: 'DELETE' });
    profiles = profiles.filter(profile => profile.id !== id);
    notify();
  },
  async getMemberAccess(id) {
    const profile = member(id);
    if (profile.role !== 'owner') return [];
    const viewers = await request(`${profilePath(id)}/viewers`);
    return [
      { id: account.id, accountId: account.id, label: account.name, role: 'owner' },
      ...viewers.map(viewer => ({
        id: viewer.account_id, accountId: viewer.account_id, label: viewer.name, role: 'viewer',
      })),
    ];
  },
  async addMemberShare(id, { accountId }) {
    await request(`${profilePath(id)}/viewers`, { method: 'POST', body: { account_id: accountId.trim() } });
    return workspace.getMemberAccess(id);
  },
  async revokeMemberShare(id, shareId) {
    await request(`${profilePath(id)}/viewers/${encodeURIComponent(shareId)}`, { method: 'DELETE' });
    return workspace.getMemberAccess(id);
  },
  async getDashboard(id, date = getDhakaToday()) {
    const today = getDhakaToday();
    const data = await request(`${profilePath(id)}/dashboard?${new URLSearchParams({ on: date })}`);
    const docs = workspace.documentsFrom(id, data.documents);
    const medicines = workspace.medicinesViewFrom(id, date, data.schedule);
    return {
      member: member(id), today, doses: Object.values(medicines.groups).flat(),
      awaitingReview: docs.filter(doc => doc.status === 'draft'), recentUploads: docs.slice(0, 5),
      confirmedCount: docs.filter(doc => doc.status === 'confirmed').length,
      refillAlerts: medicines.schedules.filter(plan => plan.refillDue),
    };
  },
};

let googleAuth = null;
async function loadGoogleAuth() {
  const { api_key: apiKey, auth_domain: authDomain, project_id: projectId } = await request('/api/auth/firebase-config');
  if (!apiKey || !authDomain) throw new Error(copy('Google সাইন ইন পাওয়া যাচ্ছে না।', 'Google sign-in is unavailable.'));
  const [{ initializeApp, getApps }, sdk] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
  ]);
  const app = getApps().find(candidate => candidate.name === 'somoy')
    || initializeApp({ apiKey, authDomain, projectId }, 'somoy');
  let auth;
  try {
    auth = sdk.initializeAuth(app, { persistence: sdk.inMemoryPersistence, popupRedirectResolver: sdk.browserPopupRedirectResolver });
  } catch (error) {
    if (error.code !== 'auth/already-initialized') throw error;
    auth = sdk.getAuth(app);
  }
  return { auth, sdk };
}

const pendingSignupKey = email => `somoy_pending_signup:${String(email || '').trim().toLowerCase()}`;
function readPendingSignup(email) {
  if (!email) return null;
  try {
    const value = JSON.parse(storage.getItem(pendingSignupKey(email)) || 'null');
    return value && ['self', 'family', 'both'].includes(value.careMode) ? value : null;
  } catch {
    return null;
  }
}

let pendingFirebaseToken = null;
let pendingEmail = '';
async function exchangeSession(idToken, previousPassword, email) {
  if (!idToken && !pendingFirebaseToken) throw new Error(copy('আবার সাইন ইন করুন।', 'Sign in again to link your account.'));
  if (idToken) {
    pendingFirebaseToken = idToken;
    pendingEmail = email || '';
  }
  const signup = readPendingSignup(pendingEmail);
  try {
    const body = { id_token: pendingFirebaseToken, previous_password: previousPassword || '' };
    if (signup) {
      if (signup.name) body.name = signup.name;
      body.preferences = { care_mode: signup.careMode };
    }
    const result = await request('/api/auth/firebase-session', { method: 'POST', body });
    if (signup) storage.removeItem(pendingSignupKey(pendingEmail));
    pendingFirebaseToken = null;
    if (cookieSession && !result.access_token?.startsWith('web.')) {
      throw new Error(copy('আবার চেষ্টা করুন।', 'Secure sign-in is unavailable. Please retry.'));
    }
    account = { ...result.user, email: pendingEmail, expiresAt: result.expires_at };
    pendingEmail = '';
    activeToken = result.access_token;
    sessionStore.setItem(userKey, JSON.stringify(account));
    sessionStore.setItem(tokenKey, activeToken);
    expireOnTime();
    try { await refreshProfiles(); }
    catch (error) { clearSession(); throw error; }
  } catch (error) {
    if (error.code !== 'previous_password_required') workspace.cancelAccountLink();
    throw error;
  }
}

workspace.linkPreviousAccount = password => exchangeSession(null, password);
