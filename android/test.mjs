import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const base = pathToFileURL(resolve(process.argv[2], 'assets/assets') + '/');
const shell = readFileSync(new URL('../index.html', base), 'utf8');
assert.match(shell, /app\.css[\s\S]*design\.css[\s\S]*android\.css[\s\S]*reminders\.js[\s\S]*mobile\.js[\s\S]*app\.js/);
const templates = await import(new URL('templates.js', base));
assert.equal((templates.frame.match(/<button/g) || []).length, 7);
assert.equal((templates.home.match(/class="ring-seg"/g) || []).length, 4);
assert.doesNotMatch(templates.home, /Farhana|Abdul Karim|Metformin/);
const id = '123456789012345678901234';
const saved = new Map();
let permission = 'yes';
const local = new Map();
globalThis.window = {
  addEventListener() {},
  localStorage: { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value), removeItem: key => local.delete(key) },
  prompt(message, data) {
    if (message === 'somoy-google') return 'pending';
    assert.equal(message, 'somoy-reminders');
    const { action, id, times } = JSON.parse(data);
    if (action === 'permission') return permission;
    if (action === 'profiles') return JSON.stringify([...saved.keys()]);
    if (action === 'save') saved.set(id, times);
    if (action === 'remove') saved.delete(id);
    if (action === 'clear') saved.clear();
    return 'ok';
  },
};
globalThis.location = new URL('https://shomoy.tech/');
globalThis.document = { querySelector: () => null, documentElement: { lang: 'en' }, addEventListener() {} };
globalThis.setInterval = () => {};
const today = '2035-01-02';
const snooze = '2035-01-02T07:10:00+06:00';
Date.now = () => Date.parse('2035-01-02T07:01:00+06:00');
globalThis.fetch = async url => {
  assert.ok(url.startsWith('/api/profiles/' + id + '/medicine-schedule'));
  const day = new URL(url, location).searchParams.get('on') || today;
  return Response.json({ today, plans: [
    { active: true, starts_on: today, ends_on: '2035-01-05', label: 'Metformin', value: '500 mg', dosage: '1 tablet', doses: day === today ? [
      { at: '07:00', status: 'due', snoozed_until: snooze },
      { at: '08:00', status: 'taken' }, { at: '09:00', status: 'skipped' },
      { at: '20:00', status: 'upcoming' },
    ] : [{ at: '10:00' }] },
    { active: true, starts_on: '2035-01-04', ends_on: '2035-01-05',
      doses: day >= '2035-01-04' ? [{ at: '11:00' }] : [] },
    { active: false, doses: [{ at: '19:00', status: 'upcoming' }] },
  ] });
};
await import(new URL('reminders.js', base));
const { medicines } = await import(new URL('js/api/medicines.js', base));
const set = remindersEnabled => medicines.updateReminderSettings(id, { remindersEnabled });
await set(true);
// Each alarm time carries the medicine's name, strength and dose; plans without a label stay [first, last].
const label = 'Metformin 500 mg · 1 tablet';
assert.deepEqual(saved.get(id), [
  [Date.parse(snooze), Date.parse(snooze), label],
  [Date.UTC(2035, 0, 2, 14), Date.UTC(2035, 0, 2, 14), label],
  [Date.UTC(2035, 0, 3, 4), Date.UTC(2035, 0, 5, 4), label],
  [Date.UTC(2035, 0, 4, 5), Date.UTC(2035, 0, 5, 5)],
]);
await medicines.updateReminderSettings(id, { calendarAction: 'connect' });
await set(false);
assert.equal(saved.size, 0);
permission = 'no';
await assert.rejects(set(true), /Allow SHOMOY/);
permission = 'yes';
const syncing = set(true);
window.somoyAndroid.clear();
await syncing;
assert.equal(saved.size, 0);
console.log('Android reminder checks passed');

const { workspace } = await import(new URL('js/api/client.js', base));
const cancelled = workspace.signInWithGoogle();
window.somoyAndroid.googleResult(null, true);
await assert.rejects(cancelled, { code: 'auth/popup-closed-by-user' });
let exchanged = false;
globalThis.fetch = async (url, options) => {
  if (url === '/api/auth/firebase-config') return Response.json({ api_key: 'test' });
  if (url === 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=test') {
    const body = JSON.parse(options.body);
    assert.equal(body.postBody, 'id_token=google-test&providerId=google.com');
    assert.equal(body.requestUri, 'https://shomoy.tech/');
    return Response.json({ idToken: 'firebase-test', email: 'test@example.org' });
  }
  if (url === '/api/auth/firebase-session') {
    assert.equal(JSON.parse(options.body).id_token, 'firebase-test');
    exchanged = true;
    assert.equal(options.headers.get('Authorization'), 'Session cookie');
    return Response.json({ user: { id }, access_token: 'web.test' });
  }
  assert.equal(url, '/api/profiles');
  return Response.json([]);
};
const signedIn = workspace.signInWithGoogle();
window.somoyAndroid.googleResult('google-test', false);
await signedIn;
assert.ok(exchanged);
console.log('Google sign-in exchange and cancellation checks passed');

// Exercise the same callback the system Back button and gesture invoke in the packaged WebView.
window.CSSScopeRule = class {};
window.location = location;
globalThis.PopStateEvent = Event;
const visits = [];
window.dispatchEvent = event => {
  assert.equal(event.type, 'popstate');
  visits.push(location.pathname);
};
window.history = {
  pushState(_, title, target) { location.href = new URL(target, location); },
  replaceState(_, title, target) { location.href = new URL(target, location); },
  back() { assert.fail('System Back must skip WebView history'); },
};
await import(new URL('mobile.js', base));
const { navigate } = await import(new URL('js/router.js', base));
const back = window.somoyAndroid.back;
for (const path of ['/dashboard', '/medicines', '/timeline', '/assistant', '/timeline']) navigate(path);
const before = visits.length;
assert.equal(back(), true);
assert.equal(back(), false);
assert.deepEqual(visits.slice(before), ['/dashboard']);
for (const path of ['/documents', '/reports/123/review', '/assistant', '/medicines?id=123&take=07:00', '/family', '/account']) {
  navigate(path);
  assert.equal(back(), true);
  assert.equal(location.pathname + location.search, '/dashboard');
  assert.equal(back(), false);
}
navigate('/sign-in');
assert.equal(back(), true);
assert.equal(location.pathname, '/');
assert.equal(back(), false);
navigate('/welcome');
assert.equal(back(), false);
console.log('Android Back checks passed');
