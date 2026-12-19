/**
 * SHOMOY (সময়) Application Entry Point
 * Vanilla ES module bootstrap — zero build step. Served from the static frontend/index.html.
 */

import { el } from './lib/utils.js';
import { SOMOY_API } from './api/index.js';
import { t } from './i18n/index.js';
import { currentPath, interceptLinks, legacyHashPath, navigate, parseRoute, replaceRoute } from './router.js';
import { closeModal, renderNotFoundView, renderPublicShell, renderWorkspaceShell, showToast } from './components/ui.js';

const screenCache = new Map();
function loadScreen(path) {
  if (!screenCache.has(path)) {
    screenCache.set(path, import(path).catch(error => {
      screenCache.delete(path);
      throw error;
    }));
  }
  return screenCache.get(path);
}

let prefetchedPrimary = false;
function prefetchPrimaryScreens() {
  if (prefetchedPrimary) return;
  prefetchedPrimary = true;
  const run = () => {
    for (const path of [
      './screens/dashboard.js',
      './screens/medicines.js',
      './screens/assistant.js',
      './screens/timeline.js',
      './screens/family.js',
    ]) {
      loadScreen(path).catch(() => {});
    }
  };
  if (typeof window.requestIdleCallback === 'function') {
    window.requestIdleCallback(run, { timeout: 1500 });
  } else {
    window.setTimeout(run, 400);
  }
}

const appRoot = document.getElementById('app');

let bootstrapState = null;
let activeCleanup = null;
let returnTo = '/dashboard';

function applyDocumentMeta(lang, theme) {
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = theme;
  document.title =
    lang === 'bn'
      ? 'সময় (SHOMOY) — পরিবারের স্বাস্থ্য নথি ও ওষুধের রুটিন'
      : 'SHOMOY (সময়) — Family Healthcare Records & Medicine Schedule';
}

function createContext() {
  return {
    get lang() {
      return bootstrapState.preferences.lang;
    },
    get theme() {
      return bootstrapState.preferences.theme;
    },
    get session() {
      return bootstrapState.session;
    },
    get members() {
      return bootstrapState.members;
    },
    get activeMember() {
      return bootstrapState.activeMember;
    },
    get pendingReviewCount() {
      return badgeMember === bootstrapState.activeMember?.id ? badgeCount : 0;
    },
    async refreshBootstrap() {
      bootstrapState = await SOMOY_API.getBootstrap();
      applyDocumentMeta(bootstrapState.preferences.lang, bootstrapState.preferences.theme);
    },
    async setLang(nextLang) {
      await SOMOY_API.updatePreferences({ lang: nextLang });
      await this.refreshBootstrap();
      renderCurrentRoute();
    },
    async toggleLang() {
      const next = bootstrapState.preferences.lang === 'bn' ? 'en' : 'bn';
      await this.setLang(next);
    },
    async setTheme(nextTheme) {
      await SOMOY_API.updatePreferences({ theme: nextTheme });
      await this.refreshBootstrap();
      renderCurrentRoute();
    },
    async toggleTheme() {
      const next = bootstrapState.preferences.theme === 'dark' ? 'light' : 'dark';
      await this.setTheme(next);
    },
    async setActiveMember(memberId) {
      await SOMOY_API.updatePreferences({ activeMemberId: memberId });
      await this.refreshBootstrap();
      const currentRoute = parseRoute();
      // If currently viewing a specific document belonging to another member, land cleanly on Documents
      if (
        currentRoute.name === 'report-detail' ||
        currentRoute.name === 'report-review' ||
        currentRoute.name === 'rx-detail' ||
        currentRoute.name === 'rx-review' ||
        currentRoute.name === 'rx-proposals'
      ) {
        navigate('/documents');
      } else {
        renderCurrentRoute();
      }
      // The Android shell shows the selection on the avatar row and ring instead.
      if (!window.somoyAndroid?.ui) showToast(`${t(this.lang, 'activeMemberLabel')}: ${this.activeMember?.name || ''}`);
    },
    async finishSignIn() {
      await this.refreshBootstrap();
      navigate(returnTo);
      returnTo = '/dashboard';
    },
    rerender() {
      activeWorkspaceShell = null;
      renderCurrentRoute();
    },
    // Reloads the current screen's data and keeps the workspace shell.
    refresh() {
      renderCurrentRoute();
    },
  };
}

async function renderScreenForRoute(ctx, route) {
  switch (route.name) {
    case 'home':
      return (await loadScreen('./screens/public.js')).renderHomePage(ctx);
    case 'about':
      return (await loadScreen('./screens/public.js')).renderAboutPage(ctx);
    case 'privacy':
      return (await loadScreen('./screens/public.js')).renderPrivacyPage(ctx);
    case 'terms':
      return (await loadScreen('./screens/public.js')).renderTermsPage(ctx);
    case 'auth-signin':
      return (await loadScreen('./screens/auth.js')).renderAuthPage(ctx);

    case 'auth-register':
      return (await loadScreen('./screens/auth.js')).renderRegisterPage(ctx);
    case 'welcome':
      return (await loadScreen('./screens/welcome.js')).renderWelcomeScreen(ctx);

    case 'dashboard':
      return (await loadScreen('./screens/dashboard.js')).renderDashboardScreen(ctx);
    case 'documents':
      return (await loadScreen('./screens/documents.js')).renderDocumentsScreen(ctx);
    case 'report-upload':
      return (await loadScreen('./screens/reports.js')).renderReportUploadScreen(ctx);
    case 'report-review':
      return (await loadScreen('./screens/reports.js')).renderReportReviewScreen(ctx, route.params.id);
    case 'report-detail':
      return (await loadScreen('./screens/reports.js')).renderReportDetailScreen(ctx, route.params.id);
    case 'rx-upload':
      return (await loadScreen('./screens/prescriptions.js')).renderPrescriptionUploadScreen(ctx);
    case 'rx-review':
      return (await loadScreen('./screens/prescriptions.js')).renderPrescriptionReviewScreen(ctx, route.params.id);
    case 'rx-proposals':
      return (await loadScreen('./screens/prescriptions.js')).renderPrescriptionProposalsScreen(ctx, route.params.id);
    case 'rx-detail':
      return (await loadScreen('./screens/prescriptions.js')).renderPrescriptionDetailScreen(ctx, route.params.id);
    case 'medicines':
      return (await loadScreen('./screens/medicines.js')).renderMedicinesScreen(ctx);
    case 'timeline':
      return (await loadScreen('./screens/timeline.js')).renderTimelineScreen(ctx);
    case 'assistant':
      return (await loadScreen('./screens/assistant.js')).renderAssistantScreen(ctx);
    case 'family':
      return (await loadScreen('./screens/family.js')).renderFamilyScreen(ctx);
    case 'account':
      return (await loadScreen('./screens/auth.js')).renderAccountScreen(ctx);

    default:
      return renderNotFoundView(ctx.lang, route.scope === 'workspace');
  }
}

const ROOT_TABS = new Set(['dashboard', 'medicines', 'assistant', 'timeline', 'family']);

let activeWorkspaceShell = null;
let previousRouteName = null;
let badgeMember = null;
let badgeCount = 0;
let lastPath = null;

async function updateBadge() {
  const member = bootstrapState?.activeMember;
  if (!member || member.role !== 'owner') return;
  const seq = renderSeq;
  try {
    const drafts = await SOMOY_API.listDocuments(member.id, { status: 'draft' });
    if (seq !== renderSeq || member.id !== bootstrapState.activeMember?.id) return;
    const changed = badgeMember === member.id && badgeCount !== drafts.length;
    badgeMember = member.id;
    badgeCount = drafts.length;
    const badge = document.querySelector('#tab-pending-badge, .phone .nav .badge');
    if (!badge) return;
    badge.hidden = !badgeCount;
    badge.textContent = String(badgeCount);
    badge.setAttribute('aria-label', bootstrapState.preferences.lang === 'bn'
      ? badgeCount + 'টি যাচাই বাকি' : badgeCount + ' pending reviews');
    if (changed && badgeCount) {
      badge.classList.remove('is-popping');
      void badge.offsetWidth;
      badge.classList.add('is-popping');
    }
  } catch {
    // An unavailable count must not block navigation.
    if (seq === renderSeq) document.getElementById('tab-pending-badge')?.setAttribute('hidden', '');
  }
}
let renderSeq = 0;

function getTransitionClass(prevName, nextName) {
  if (!prevName || prevName === nextName) return 'screen-enter-tab';
  const prevRoot = ROOT_TABS.has(prevName);
  const nextRoot = ROOT_TABS.has(nextName);
  if (prevRoot && nextRoot) return 'screen-enter-tab';
  if (!nextRoot) return 'screen-enter-push';
  return 'screen-enter-pop';
}

function showLoadError() {
  const bn = document.documentElement.lang === 'bn';
  const retry = el('button', { type: 'button', className: 'btn btn-primary', onClick: () => location.reload() },
    bn ? 'আবার চেষ্টা করুন' : 'Retry');
  appRoot.replaceChildren(el('main', { id: 'main-content', className: 'public-container stack' },
    el('h1', { className: 'page-title', role: 'alert' }, bn ? 'পাতাটি খোলা যায়নি' : 'This page couldn’t load'),
    el('p', {}, bn ? 'ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।' : 'Check your connection and try again.'), retry));
  retry.focus();
}

async function renderCurrentRoute() {
  if (!appRoot || !bootstrapState) return;
  const seq = ++renderSeq;
  try {
    await drawRoute(seq);
    if (seq !== renderSeq) return;
    const main = appRoot.querySelector('main');
    const heading = main?.querySelector('h1');
    if (lastPath !== currentPath()) {
      if (lastPath !== null && main && !main.contains(document.activeElement)) {
        const target = heading || main;
        target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
      const announcer = document.getElementById('sr-announcer');
      if (announcer) announcer.textContent = heading?.textContent || document.title;
      lastPath = currentPath();
    }
    if (parseRoute().scope === 'workspace') updateBadge();
  } catch {
    if (seq === renderSeq) showLoadError();
  }
}

async function drawRoute(seq) {
  closeModal(true);
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }

  const route = parseRoute();
  const ctx = createContext();

  if (['auth-signin', 'auth-register'].includes(route.name) && ctx.session.signedIn) {
    replaceRoute('/dashboard');
    return;
  }

  // Signed-in people opening the site go straight to their dashboard. Replacing the history entry keeps
  // Back from returning to the home page, which would only redirect again.
  if (route.name === 'home' && ctx.session.signedIn && route.query.preview !== '1') {
    replaceRoute('/dashboard');
    return;
  }

  if (route.scope === 'workspace' && !bootstrapState.session.signedIn) {
    returnTo = currentPath();
    replaceRoute('/sign-in');
    return;
  }

  if (route.scope === 'workspace' && !ctx.activeMember && !['family', 'account', 'welcome'].includes(route.name)) {
    replaceRoute('/welcome');
    return;
  }

  if (route.scope === 'workspace' && route.query.id && route.query.id !== ctx.activeMember?.id
    && ctx.members.some(member => member.id === route.query.id)) {
    await SOMOY_API.updatePreferences({ activeMemberId: route.query.id });
    await ctx.refreshBootstrap();
    if (seq === renderSeq) await renderCurrentRoute();
    return;
  }

  if (route.name === 'documents' && route.query.record && ctx.activeMember) {
    try {
      const { document: record } = await SOMOY_API.getDocument(ctx.activeMember.id, route.query.record, { includePreview: false });
      if (seq === renderSeq) navigate('/' + (record.type === 'report' ? 'reports' : 'prescriptions') + '/' + record.id);
    } catch (error) {
      if (seq !== renderSeq) return;
      showToast(error.message, 'error');
      navigate('/documents');
    }
    return;
  }

  const mobile = route.scope === 'workspace' && window.somoyAndroid?.ui;
  const screenResult = mobile?.screen?.(ctx, route) ?? await renderScreenForRoute(ctx, route);
  if (seq !== renderSeq) return;
  let screenNode;
  if (screenResult && !(screenResult instanceof Node) && screenResult.node instanceof Node) {
    screenNode = screenResult.node;
    activeCleanup = typeof screenResult.destroy === 'function' ? screenResult.destroy : null;
  } else {
    screenNode = screenResult;
  }

  const transitionClass = getTransitionClass(previousRouteName, route.name);
  previousRouteName = route.name;

  if (route.scope === 'workspace') {
    const canReuseShell =
      activeWorkspaceShell &&
      document.body.contains(activeWorkspaceShell) &&
      activeWorkspaceShell.dataset.shellTheme === ctx.theme &&
      // The Android shell updates its language and member-dependent controls on every route change.
      (mobile || (activeWorkspaceShell.dataset.shellLang === ctx.lang &&
        activeWorkspaceShell.dataset.shellMember === (ctx.activeMember?.id || '')));

    if (canReuseShell && typeof activeWorkspaceShell.updateRoute === 'function') {
      activeWorkspaceShell.updateRoute(route, screenNode, transitionClass);
      window.scrollTo({ top: 0, behavior: 'instant' });
      prefetchPrimaryScreens();
      return;
    }

    const shell = mobile ? mobile.shell(ctx, route, screenNode) : renderWorkspaceShell({ ctx, route, content: screenNode });
    activeWorkspaceShell = shell;
    appRoot.innerHTML = '';
    appRoot.appendChild(shell);
    window.scrollTo({ top: 0, behavior: 'instant' });
    prefetchPrimaryScreens();
    return;
  }

  activeWorkspaceShell = null;
  const publicShell = renderPublicShell({ ctx, route, content: screenNode });
  appRoot.innerHTML = '';
  appRoot.appendChild(publicShell);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// Covers the first load only, and leaves as soon as the first screen is drawn.
// Returns the function that dismisses it.
function playAtomsSplash(lang) {
  const sp = new URLSearchParams(window.location.search);
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const none = () => {};
  if (reduced || sp.get('nosplash') === '1') return none;
  try {
    if (window.sessionStorage.getItem('somoy_splash_seen') === '1') return none;
    window.sessionStorage.setItem('somoy_splash_seen', '1');
  } catch {
    // Ignore restricted sessionStorage
  }

  const overlay = document.createElement('div');
  overlay.className = 'somoy-splash-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  const chars = ['S', 'H', 'O', 'M', 'O', 'Y']
    .map((ch, idx) => `<span class="splash-char" style="--char-i:${idx}">${ch}</span>`)
    .join('');
  const subtitle = lang === 'bn' ? 'সময় · পারিবারিক স্বাস্থ্য' : 'SHOMOY · Family Health';
  overlay.innerHTML = `
    <div class="splash-wordmark-stage">
      <span class="splash-pebble-dot"></span>
      <span class="splash-wordmark">${chars}</span>
    </div>
    <span class="boot-text">${subtitle}</span>
  `;
  document.body.appendChild(overlay);

  // The Android app draws its first screen almost at once, which cut the wordmark off before it
  // finished. There the splash plays to its end (last letter and dot land by ~1.6 s) unless tapped.
  const started = Date.now();
  const minimum = window.somoyAndroid?.ui ? 1800 : 0;
  const leave = () => {
    if (overlay.classList.contains('is-leaving')) return;
    overlay.classList.add('is-leaving');
    // Replay the first screen's entrance, which ran unseen under the splash.
    const first = minimum && document.querySelector('.somoy-app .viewport > .screen.active');
    if (first && !first.classList.contains('stay')) {
      first.classList.remove('active');
      void first.offsetWidth;
      first.classList.add('active');
    }
    overlay.addEventListener('animationend', event => {
      if (event.target === overlay) overlay.remove();
    });
    window.setTimeout(() => overlay.remove(), 600);
  };
  const dismiss = () => {
    const wait = minimum - (Date.now() - started);
    if (wait > 0) window.setTimeout(leave, wait);
    else leave();
  };
  overlay.addEventListener('click', leave, { once: true });
  window.setTimeout(dismiss, 8000);
  return dismiss;

}

async function boot() {
  const dismissSplash = playAtomsSplash(document.documentElement.lang === 'en' ? 'en' : 'bn');
  try { await SOMOY_API.initFromServer(); }
  catch { dismissSplash(); showLoadError(); return; }
  bootstrapState = await SOMOY_API.getBootstrap();
  applyDocumentMeta(bootstrapState.preferences.lang, bootstrapState.preferences.theme);

  // Old #/app/… bookmarks and links move to their clean address before the first screen is drawn.
  const legacy = legacyHashPath(window.location.hash);
  if (legacy) window.history.replaceState(null, '', legacy);
  window.addEventListener('popstate', renderCurrentRoute);
  interceptLinks();
  SOMOY_API.subscribe(async () => {
    const wasSignedIn = bootstrapState.session.signedIn;
    bootstrapState = await SOMOY_API.getBootstrap();
    if (wasSignedIn && !bootstrapState.session.signedIn) {
      renderCurrentRoute();
      return;
    }
    updateBadge();
  });
  try { await renderCurrentRoute(); }
  finally { dismissSplash(); }
}

boot().catch(showLoadError);
