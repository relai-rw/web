/**
 * Where the signed-in session is kept in the browser.
 *
 * "Keep me signed in" keeps it in localStorage, which survives closing the
 * browser; without it, sessionStorage, which a closed tab forgets. Readers
 * look in both, so the choice only matters at sign-in.
 *
 * The access token lasts an hour; the refresh token beside it gets a new pair
 * (see lib/api.ts), so a session lasts until sign-out or, without "Keep me
 * signed in", until the browser closes.
 */
export const TOKEN_KEY = 'relai_token';
export const USER_KEY = 'relai_user';
export const REFRESH_KEY = 'relai_refresh_token';

function stores(): Storage[] {
  if (typeof window === 'undefined') return [];
  return [window.localStorage, window.sessionStorage];
}

function read(key: string): string | null {
  for (const s of stores()) {
    try {
      const v = s.getItem(key);
      if (v !== null) return v;
    } catch {
      // Storage can be blocked (private mode, site settings): treat as signed out.
    }
  }
  return null;
}

export const readStoredToken = () => read(TOKEN_KEY);
export const readStoredUser = () => read(USER_KEY);
export const readStoredRefreshToken = () => read(REFRESH_KEY);

export function storeSession(token: string, userJson: string, remember: boolean, refreshToken?: string | null) {
  clearStoredSession();
  const target = remember ? window.localStorage : window.sessionStorage;
  target.setItem(TOKEN_KEY, token);
  target.setItem(USER_KEY, userJson);
  if (refreshToken) target.setItem(REFRESH_KEY, refreshToken);
}

/** A renewed pair, written where the session already lives. False when there is no session to renew. */
export function replaceStoredTokens(token: string, refreshToken: string): boolean {
  for (const s of stores()) {
    try {
      if (s.getItem(TOKEN_KEY) !== null) {
        s.setItem(TOKEN_KEY, token);
        s.setItem(REFRESH_KEY, refreshToken);
        return true;
      }
    } catch {
      // Storage blocked: try the other one.
    }
  }
  return false;
}

/** Rewrites the stored user where the session already lives, keeping "Keep me signed in" as chosen. */
export function replaceStoredUser(userJson: string) {
  for (const s of stores()) {
    try {
      if (s.getItem(USER_KEY) !== null) {
        s.setItem(USER_KEY, userJson);
        return;
      }
    } catch {
      // Storage blocked: the change still shows until the tab closes.
    }
  }
}

export function clearStoredSession() {
  for (const s of stores()) {
    try {
      s.removeItem(TOKEN_KEY);
      s.removeItem(USER_KEY);
      s.removeItem(REFRESH_KEY);
    } catch {
      // Nothing stored, or storage blocked: nothing to clear.
    }
  }
}
