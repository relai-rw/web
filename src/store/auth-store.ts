import { create } from 'zustand';
import api, { clearApiCache } from '@/lib/api';
import {
  clearStoredSession,
  readStoredToken,
  readStoredUser,
  replaceStoredUser,
  storeSession,
} from '@/lib/stored-session';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'SUPERADMIN' | 'ADMIN' | 'MANAGER' | 'ATTENDANT';
  stationId?: string;
  companyId?: string;
  avatarUrl?: string;
}

interface AuthState {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  initialized: boolean;

  /** `remember` keeps the session after the browser closes ("Keep me signed in"). */
  login: (email: string, password: string, remember?: boolean) => Promise<AuthUser>;
  logout: () => void;
  initialize: () => void;
  /** After a profile save, so the new name shows everywhere without signing in again. */
  updateUser: (patch: Partial<Pick<AuthUser, 'name'>>) => void;

  isAdmin: () => boolean;
  isManager: () => boolean;
}

function readStoredSession(): Pick<AuthState, 'user' | 'token'> {
  if (typeof window === 'undefined') {
    return { user: null, token: null };
  }

  const token = readStoredToken();
  const userStr = readStoredUser();

  if (!token || !userStr) {
    return { user: null, token: null };
  }

  try {
    const user = JSON.parse(userStr) as AuthUser;
    return { user, token };
  } catch {
    clearStoredSession();
    return { user: null, token: null };
  }
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  token: null,
  loading: false,
  initialized: false,

  login: async (email: string, password: string, remember = true) => {
    set({ loading: true });
    try {
      const response = await api.post('/auth/login', { email, password });
      const { user: raw, session } = response.data as {
        user: Record<string, unknown>;
        session?: { access_token: string; refresh_token?: string };
      };
      const token = session?.access_token;
      if (!token) throw new Error('No token in response');
      const roleMap: Record<string, AuthUser['role']> = {
        superadmin: 'SUPERADMIN',
        company_admin: 'ADMIN',
        station_manager: 'MANAGER',
        attendant: 'ATTENDANT',
      };
      const user: AuthUser = {
        id: raw.id as string,
        email: (raw.email as string) ?? '',
        name: (raw.name as string) ?? '',
        role: roleMap[String(raw.role ?? '').toLowerCase()] ?? 'ATTENDANT',
        stationId: raw.station_id as string | undefined,
        companyId: raw.company_id as string | undefined,
      };
      // This console is the management portal. Attendants belong on the mobile
      // app (phone + PIN) and have no screens here, so refuse the session
      // outright rather than handing them a manager dashboard they cannot use.
      if (user.role === 'ATTENDANT') {
        set({ loading: false });
        throw new Error(
          'Attendant accounts sign in on the Relai mobile app, not the web portal.',
        );
      }

      clearApiCache();
      storeSession(token, JSON.stringify(user), remember, session?.refresh_token);
      set({ user, token, loading: false, initialized: true });
      return user;
    } catch (error) {
      set({ loading: false });
      throw error;
    }
  },

  logout: () => {
    clearApiCache();
    clearStoredSession();
    set({ user: null, token: null, initialized: true });
    window.location.href = '/login';
  },

  initialize: () => {
    // Several layouts call this on mount. Re-reading storage would create a new
    // user object each time and re-run every effect keyed on it, which used to
    // fetch the station and notification lists three times per navigation.
    if (get().initialized) return;
    const { user, token } = readStoredSession();
    set({ user, token, initialized: true });
  },

  updateUser: (patch) => {
    const user = get().user;
    if (!user) return;
    const next = { ...user, ...patch };
    replaceStoredUser(JSON.stringify(next));
    set({ user: next });
  },

  isAdmin: () => {
    const r = get().user?.role;
    return r === 'ADMIN' || r === 'SUPERADMIN';
  },
  isManager: () => get().user?.role === 'MANAGER',
}));
