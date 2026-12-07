import axios, { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { clearStoredSession, readStoredRefreshToken, readStoredToken, replaceStoredTokens } from './stored-session';

// Trailing slashes are stripped: the value is set by hand in the Vercel
// dashboard, and a stray "/" would otherwise produce "host//api/..." below,
// which does not match the API's `api` global prefix.
const base = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000').replace(/\/+$/, '');
const baseURL = base.endsWith('/api') ? base : `${base}/api`;

const api = axios.create({
  baseURL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
  },
});

/* ------------------------------------------------------------------------- */
/* Short-lived GET cache                                                       */
/*                                                                            */
/* Every read goes to a database several hundred milliseconds away, and the   */
/* same lists (stations, pumps, attendants, notifications) are requested by   */
/* several screens in a row. A fresh response is reused for a few seconds so  */
/* moving between pages is instant, concurrent identical requests share one   */
/* flight, and any write empties the cache so a list never shows stale rows   */
/* after a create, edit or delete.                                            */
/* ------------------------------------------------------------------------- */

const CACHE_TTL_MS = 15_000;
const responseCache = new Map<string, { response: AxiosResponse; expires: number }>();
const inFlight = new Map<string, Promise<AxiosResponse>>();

function cacheKey(config: InternalAxiosRequestConfig): string | null {
  if ((config.method ?? 'get').toLowerCase() !== 'get') return null;
  if (config.responseType && config.responseType !== 'json') return null;
  if (config.headers?.['x-no-cache']) return null;
  const params = config.params ? JSON.stringify(config.params, Object.keys(config.params).sort()) : '';
  return `${config.baseURL ?? ''}${config.url ?? ''}?${params}`;
}

export function clearApiCache(): void {
  responseCache.clear();
}

const networkAdapter = axios.getAdapter(axios.defaults.adapter);

api.defaults.adapter = async (config) => {
  const key = cacheKey(config);
  if (!key) {
    // `x-no-cache` marks a read that must be fresh, such as a 5 second poll. It
    // is a note to this cache, not to the API (whose CORS rules would refuse
    // it), and a read changes nothing, so the cache is kept.
    const fresh = Boolean(config.headers?.['x-no-cache']);
    if (fresh) config.headers.delete('x-no-cache');
    const response = await networkAdapter(config);
    if (!fresh) clearApiCache();
    return response;
  }

  const hit = responseCache.get(key);
  if (hit && hit.expires > Date.now()) {
    return { ...hit.response, config };
  }

  const pending = inFlight.get(key);
  if (pending) {
    const shared = await pending;
    return { ...shared, config };
  }

  const flight = networkAdapter(config).then((response) => {
    responseCache.set(key, { response, expires: Date.now() + CACHE_TTL_MS });
    return response;
  });
  inFlight.set(key, flight);
  try {
    return await flight;
  } finally {
    inFlight.delete(key);
  }
};

api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    if (typeof window !== 'undefined') {
      const token = readStoredToken();
      if (token && config.headers) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error)
);

/* ------------------------------------------------------------------------- */
/* Keeping the session                                                         */
/*                                                                            */
/* The API's access tokens last an hour. When a request comes back 401, the   */
/* tab trades its refresh token for a new pair once and sends the request     */
/* again; only when the API refuses the refresh token is the session over. A  */
/* refresh token works once, so one renewal runs at a time, and the other     */
/* tabs of the session are told the new pair: a tab without "Keep me signed   */
/* in" keeps its own copy, and a spent one would end the session everywhere.  */
/* ------------------------------------------------------------------------- */

type Sent = InternalAxiosRequestConfig & { _renewed?: boolean };

const isAuthRequest = (url?: string) => ['/auth/login', '/auth/refresh'].some((path) => (url ?? '').includes(path));
const bearer = (config?: InternalAxiosRequestConfig) => String(config?.headers?.Authorization ?? '').replace(/^Bearer /, '') || null;

const toError = (error: AxiosError<{ message?: string }>) =>
  Object.assign(new Error(error.response?.data?.message || error.message || 'An unexpected error occurred'), {
    status: error.response?.status,
  });

const sessionChannel =
  typeof window !== 'undefined' && typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('relai-session') : null;
sessionChannel?.addEventListener('message', (event: MessageEvent) => {
  const { spent, token, refreshToken } = (event.data ?? {}) as { spent?: string; token?: string; refreshToken?: string };
  // Only a tab still holding the refresh token another tab spent takes the new pair.
  if (spent && token && refreshToken && readStoredRefreshToken() === spent) replaceStoredTokens(token, refreshToken);
});

let renewing: Promise<string | null> | null = null;

/**
 * A new access token for this tab's session, or null when there is no refresh
 * token or the API refused it: the session is over. Throws when the API could
 * not be asked, which ends nothing.
 */
export function renewSession(): Promise<string | null> {
  renewing ??= (async () => {
    const spent = readStoredRefreshToken();
    if (!spent) return null;
    let pair: { access_token?: string; refresh_token?: string };
    try {
      pair = (await api.post('/auth/refresh', { refresh_token: spent })).data ?? {};
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 400 || status === 401) return null;
      throw err;
    }
    if (!pair.access_token || !pair.refresh_token) return null;
    // Signed out while it was asked: nothing to renew.
    if (!replaceStoredTokens(pair.access_token, pair.refresh_token)) return null;
    sessionChannel?.postMessage({ spent, token: pair.access_token, refreshToken: pair.refresh_token });
    return pair.access_token;
  })().finally(() => {
    renewing = null;
  });
  return renewing;
}

function signOut() {
  clearApiCache();
  clearStoredSession();
  window.location.href = '/login';
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ message?: string }>) => {
    const config = error.config as Sent | undefined;
    if (error.response?.status === 401 && !isAuthRequest(config?.url) && typeof window !== 'undefined') {
      if (config && !config._renewed) {
        config._renewed = true;
        try {
          // Already renewed, by another request or tab: send it again with the new token.
          const stored = readStoredToken();
          const token = stored && stored !== bearer(config) ? stored : await renewSession();
          if (token) return api.request(config);
        } catch {
          // The API could not be asked: this request fails, and the session stays.
          return Promise.reject(toError(error));
        }
      }
      signOut();
    }
    return Promise.reject(toError(error));
  }
);

export default api;
