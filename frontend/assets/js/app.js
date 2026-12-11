/**
 * SOMOY (সময়) Application Entry Point
 * Vanilla ES module bootstrap — zero build step. Served from the static frontend/index.html.
 */

import { SOMOY_API } from './api/index.js';
import { t } from './i18n/index.js';
import { currentPath, interceptLinks, legacyHashPath, navigate, parseRoute, replaceRoute } from './router.js';
import { closeModal, renderNotFoundView, renderPublicShell, renderWorkspaceShell, showToast } from './components/ui.js';

const screenCache = new Map();
function loadScreen(path) {
  if (!screenCache.has(path)) {
    screenCache.set(path, import(path));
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
      ? 'সময় (SOMOY) — পরিবারের স্বাস্থ্য নথি ও ওষুধের রুটিন'
      : 'SOMOY (সময়) — Family Healthcare Records & Medicine Schedule';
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
      return bootstrapState.pendingReviewCount || 0;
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
      showToast(`${t(this.lang, 'activeMemberLabel')}: ${this.activeMember?.name || ''}`);
    },
    async finishSignIn() {
      await this.refreshBootstrap();
      navigate(returnTo);
      returnTo = '/dashboard';
    },
    rerender() {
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
let lastBadgeCount = null;
let renderSeq = 0;

function getTransitionClass(prevName, nextName) {
  if (!prevName || prevName === nextName) return 'screen-enter-tab';
  const prevRoot = ROOT_TABS.has(prevName);
  const nextRoot = ROOT_TABS.has(nextName);
  if (prevRoot && nextRoot) return 'screen-enter-tab';
  if (!nextRoot) return 'screen-enter-push';
  return 'screen-enter-pop';
}

async function renderCurrentRoute() {
  if (!appRoot || !bootstrapState) return;
  const seq = ++renderSeq;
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
  if (route.name === 'home' && ctx.session.signedIn) {
    replaceRoute('/dashboard');
    return;
  }

  if (route.scope === 'workspace' && !bootstrapState.session.signedIn) {
    returnTo = currentPath();
    replaceRoute('/sign-in');
    return;
  }

  if (route.scope === 'workspace' && !ctx.activeMember && !['family', 'account', 'welcome'].includes(route.name)) {
    navigate('/welcome');
    return;
  }

  if (route.scope === 'workspace' && route.query.id && route.query.id !== ctx.activeMember?.id
    && ctx.members.some(member => member.id === route.query.id)) {
    SOMOY_API.updatePreferences({ activeMemberId: route.query.id }).then(async () => {
      await ctx.refreshBootstrap();
      renderCurrentRoute();
    });
    return;
  }

  if (route.name === 'documents' && route.query.record && ctx.activeMember) {
    SOMOY_API.getDocument(ctx.activeMember.id, route.query.record, { includePreview: false }).then(({ document: record }) => {
      navigate(`/${record.type === 'report' ? 'reports' : 'prescriptions'}/${record.id}`);
    }).catch(error => {
      showToast(error.message, 'error');
      navigate('/documents');
    });
    return;
  }

  const screenResult = await renderScreenForRoute(ctx, route);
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
      activeWorkspaceShell.dataset.shellLang === ctx.lang &&
      activeWorkspaceShell.dataset.shellTheme === ctx.theme &&
      activeWorkspaceShell.dataset.shellMember === (ctx.activeMember?.id || '');

    if (canReuseShell && typeof activeWorkspaceShell.updateRoute === 'function') {
      activeWorkspaceShell.updateRoute(route, screenNode, transitionClass);
      window.scrollTo({ top: 0, behavior: 'instant' });
      prefetchPrimaryScreens();
      return;
    }

    const shell = renderWorkspaceShell({ ctx, route, content: screenNode });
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
  const chars = ['S', 'O', 'M', 'O', 'Y']
    .map((ch, idx) => `<span class="splash-char" style="--char-i:${idx}">${ch}</span>`)
    .join('');
  const subtitle = lang === 'bn' ? 'সময় · পারিবারিক স্বাস্থ্য' : 'SOMOY · Family Health';
  overlay.innerHTML = `
    <div class="splash-wordmark-stage">
      <span class="splash-pebble-dot"></span>
      <span class="splash-wordmark">${chars}</span>
    </div>
    <span class="boot-text">${subtitle}</span>
  `;
  document.body.appendChild(overlay);

  const dismiss = () => {
    if (overlay.classList.contains('is-leaving')) return;
    overlay.classList.add('is-leaving');
    overlay.addEventListener('animationend', event => {
      if (event.target === overlay) overlay.remove();
    });
    window.setTimeout(() => overlay.remove(), 600);
  };
  overlay.addEventListener('click', dismiss, { once: true });
  window.setTimeout(dismiss, 8000);
  return dismiss;

}

async function boot() {
  const dismissSplash = playAtomsSplash(document.documentElement.lang === 'en' ? 'en' : 'bn');
  try { await SOMOY_API.initFromServer(); }
  catch (error) { showToast(error.message, 'error'); }
  bootstrapState = await SOMOY_API.getBootstrap();
  applyDocumentMeta(bootstrapState.preferences.lang, bootstrapState.preferences.theme);
  lastBadgeCount = bootstrapState.pendingReviewCount || 0;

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
    const badge = document.getElementById('tab-pending-badge');
    if (badge) {
      const count = bootstrapState.pendingReviewCount || 0;
      const changed = count !== lastBadgeCount;
      lastBadgeCount = count;
      badge.textContent = String(count);
      badge.hidden = count <= 0;
      if (changed && count > 0) {
        badge.classList.remove('is-popping');
        void badge.offsetWidth;
        badge.classList.add('is-popping');
      }
    }
  });
  try { await renderCurrentRoute(); }
  finally { dismissSplash(); }
}

boot();
