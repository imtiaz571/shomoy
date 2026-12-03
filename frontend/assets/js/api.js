const somoyPageUrl = (() => {
  const paths = JSON.parse(document.querySelector("#somoy-page-paths").textContent);
  return (page, params = {}) => {
    const query = new URLSearchParams(params).toString();
    return query ? `${paths[page]}?${query}` : paths[page];
  };
})();

/**
 * SOMOY API Fetch Wrapper
 * Centralizes base URL, JWT Authorization header, and JSON error handling.
 */
const SOMOY_API = (() => {
  const BASE_URL = window.SOMOY_API_BASE || document.querySelector('meta[name="somoy-api-base"]')?.content || "";
  const TOKEN_KEY = "somoy_access_token";
  const USER_KEY = "somoy_user";

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setSession(accessToken, user) {
    localStorage.setItem(TOKEN_KEY, accessToken);
    if (user) {
      localStorage.setItem(USER_KEY, JSON.stringify(user));
    }
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  async function request(path, options = {}) {
    const headers = new Headers(options.headers || {});
    const token = getToken();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
    });

    const isJson = response.headers.get("content-type")?.includes("application/json");
    const data = isJson ? await response.json() : null;

    if (!response.ok) {
      const message = data?.detail || `Request failed (${response.status})`;
      const error = new Error(Array.isArray(message) ? message.map(item => item.msg).join(". ") : message);
      error.status = response.status;
      throw error;
    }
    return response.ok && !isJson ? response.blob() : data;
  }

  return {
    getToken,
    setSession,
    clearSession,
    request,
  };
})();
