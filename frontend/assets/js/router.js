/**
 * Path-based router for SHOMOY.
 * Pages live at clean addresses such as /dashboard or /prescriptions/<id>. The server answers every page
 * address with the app shell (see vercel.json and api/site.php), and the History API moves between them.
 */

const ROUTE_DEFINITIONS = [
  { name: 'home', pattern: /^\/$/, scope: 'public' },
  { name: 'about', pattern: /^\/about$/, scope: 'public' },
  { name: 'privacy', pattern: /^\/privacy$/, scope: 'public' },
  { name: 'terms', pattern: /^\/terms$/, scope: 'public' },
  { name: 'auth-signin', pattern: /^\/sign-in$/, scope: 'public' },
  { name: 'auth-register', pattern: /^\/register$/, scope: 'public' },

  { name: 'dashboard', pattern: /^\/dashboard$/, scope: 'workspace' },
  { name: 'documents', pattern: /^\/documents$/, scope: 'workspace' },
  { name: 'report-upload', pattern: /^\/reports\/upload$/, scope: 'workspace' },
  { name: 'report-review', pattern: /^\/reports\/([^/]+)\/review$/, scope: 'workspace', paramNames: ['id'] },
  { name: 'report-detail', pattern: /^\/reports\/([^/]+)$/, scope: 'workspace', paramNames: ['id'] },
  { name: 'rx-upload', pattern: /^\/prescriptions\/upload$/, scope: 'workspace' },
  { name: 'rx-review', pattern: /^\/prescriptions\/([^/]+)\/review$/, scope: 'workspace', paramNames: ['id'] },
  { name: 'rx-proposals', pattern: /^\/prescriptions\/([^/]+)\/schedules$/, scope: 'workspace', paramNames: ['id'] },
  { name: 'rx-detail', pattern: /^\/prescriptions\/([^/]+)$/, scope: 'workspace', paramNames: ['id'] },
  { name: 'medicines', pattern: /^\/medicines$/, scope: 'workspace' },
  { name: 'timeline', pattern: /^\/timeline$/, scope: 'workspace' },
  { name: 'assistant', pattern: /^\/assistant$/, scope: 'workspace' },
  { name: 'family', pattern: /^\/family$/, scope: 'workspace' },
  { name: 'account', pattern: /^\/account$/, scope: 'workspace' },
  { name: 'welcome', pattern: /^\/welcome$/, scope: 'workspace' },
];

// Older addresses that still arrive from bookmarks, emails and notifications.
const ALIASES = { '/auth/signin': '/sign-in', '/auth/register': '/register', '/auth/reset': '/sign-in' };

/** The current page address: path plus query. */
export function currentPath() {
  return window.location.pathname + window.location.search;
}

function normalizePath(path) {
  let clean = path || '/';
  if (!clean.startsWith('/')) clean = `/${clean}`;
  if (clean.length > 1 && clean.endsWith('/')) clean = clean.slice(0, -1);
  return ALIASES[clean] || clean;
}

/**
 * Turns a pre-2026-12 hash address (#/app/medicines, #/auth/signin) into its clean form, or returns
 * null when the hash is not an old route.
 * @param {string} hash
 */
export function legacyHashPath(hash) {
  const raw = String(hash || '');
  if (!raw.startsWith('#/')) return null;
  const [pathPart, queryPart] = raw.slice(1).split('?');
  const path = normalizePath(pathPart.replace(/^\/app(?=\/|$)/, '') || '/');
  return queryPart ? `${path}?${queryPart}` : path;
}

/**
 * Parses a page address (defaults to the current one) into a matched route object.
 * @param {string} [address]
 */
export function parseRoute(address = currentPath()) {
  const [pathPart, queryPart] = String(address).split('?');
  const path = normalizePath(pathPart);

  const query = {};
  if (queryPart) {
    const sp = new URLSearchParams(queryPart);
    for (const [k, v] of sp.entries()) query[k] = v;
  }

  for (const def of ROUTE_DEFINITIONS) {
    const match = path.match(def.pattern);
    if (match) {
      const params = {};
      if (def.paramNames) {
        def.paramNames.forEach((name, idx) => {
          params[name] = decodeURIComponent(match[idx + 1]);
        });
      }
      return { name: def.name, scope: def.scope, path, params, query };
    }
  }

  return { name: 'not-found', scope: 'public', path, params: {}, query };
}

function announce() {
  window.dispatchEvent(new PopStateEvent('popstate'));
}

/**
 * Moves to a page, adding it to the browser history.
 * @param {string} path e.g. '/dashboard'
 */
export function navigate(path) {
  const target = path.startsWith('/') ? path : `/${path}`;
  if (target !== currentPath()) {
    const upload = target === '/reports/upload' || target === '/prescriptions/upload';
    window.history.pushState(upload ? { fromWorkspace: parseRoute().scope === 'workspace' } : null, '', target);
  }
  announce();
}

export function leaveUpload() {
  if (window.history.state?.fromWorkspace) window.history.back();
  else replaceRoute('/documents');
}

/**
 * Moves to a page in place of the current history entry, so Back skips the page being left.
 * @param {string} path
 */
export function replaceRoute(path) {
  window.history.replaceState(null, '', path.startsWith('/') ? path : `/${path}`);
  announce();
}

/**
 * Builds an href value for a route path.
 * @param {string} path
 */
export function routeHref(path) {
  return path.startsWith('/') ? path : `/${path}`;
}

/**
 * Keeps clicks on in-app links inside the app instead of reloading the page. Links that open elsewhere
 * (new tab, download, another site, a server path such as /api/…) are left to the browser.
 */
export function interceptLinks() {
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
    if (!link || link.target && link.target !== '_self' || link.hasAttribute('download')) return;
    const url = new URL(link.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    const address = url.pathname + url.search;
    if (parseRoute(address).name === 'not-found') return;
    event.preventDefault();
    navigate(address);
  });
}
