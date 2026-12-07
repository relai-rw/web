import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

// The cache sits in front of axios's own adapter, which it takes when the module loads.
const ok = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => ({
  data: { url: config.url },
  status: 200,
  statusText: 'OK',
  headers: {},
  config,
});
const network = vi.fn(ok);
vi.spyOn(axios, 'getAdapter').mockReturnValue(network);
const { default: api, clearApiCache } = await import('./api');

beforeEach(() => {
  clearApiCache();
  network.mockClear();
});

describe('the GET cache', () => {
  it('answers a repeated read from the cache, and a write empties it', async () => {
    await api.get('/pumps/live', { params: { stationId: 's1' } });
    await api.get('/pumps/live', { params: { stationId: 's1' } });
    expect(network).toHaveBeenCalledTimes(1);
    await api.post('/pumps', {});
    await api.get('/pumps/live', { params: { stationId: 's1' } });
    expect(network).toHaveBeenCalledTimes(3);
  });

  it('sends every x-no-cache read to the API, without the header, and keeps the cache', async () => {
    await api.get('/pumps/live', { params: { stationId: 's1' } });
    await api.get('/charge-points', { params: { station_id: 's1' }, headers: { 'x-no-cache': '1' } });
    await api.get('/charge-points', { params: { station_id: 's1' }, headers: { 'x-no-cache': '1' } });
    expect(network).toHaveBeenCalledTimes(3);
    for (const [config] of network.mock.calls.slice(1)) {
      expect(config.headers['x-no-cache']).toBeUndefined();
      expect(config.headers.has('x-no-cache')).toBe(false);
    }
    // The fresh reads left the earlier answer cached.
    await api.get('/pumps/live', { params: { stationId: 's1' } });
    expect(network).toHaveBeenCalledTimes(3);
  });
});

describe('keeping the session', () => {
  const refused = (config: InternalAxiosRequestConfig, message = 'Invalid or expired token') => {
    const response = { data: { message }, status: 401, statusText: 'Unauthorized', headers: {}, config } as AxiosResponse;
    return new AxiosError('Request failed with status code 401', 'ERR_BAD_REQUEST', config, null, response);
  };
  const sentWith = (i: number) => String(network.mock.calls[i][0].headers.Authorization);
  const refreshes = () => network.mock.calls.filter(([c]) => c.url === '/auth/refresh');

  /** The API: tokens other than `valid` are expired; the refresh token `r1` buys `t2` and `r2`, once. */
  const apiWith = ({ valid = 't2', refresh = 'ok' as 'ok' | 'refused' | 'down' } = {}) =>
    network.mockImplementation(async (config) => {
      if (config.url === '/auth/refresh') {
        if (refresh === 'down') throw new AxiosError('Network Error', 'ERR_NETWORK', config);
        const body = JSON.parse(String(config.data)) as { refresh_token: string };
        if (refresh === 'refused' || body.refresh_token !== 'r1') throw refused(config, 'Invalid refresh token');
        return { ...(await ok(config)), data: { access_token: 't2', refresh_token: 'r2', expires_at: 0 } };
      }
      if (config.headers.Authorization !== `Bearer ${valid}`) throw refused(config);
      return ok(config);
    });

  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.localStorage.setItem('relai_token', 't1');
    window.localStorage.setItem('relai_refresh_token', 'r1');
    window.localStorage.setItem('relai_user', '{}');
  });
  afterEach(() => network.mockImplementation(ok));

  it('renews an expired token once and sends the request again', async () => {
    apiWith();
    const res = await api.get('/pumps/live');
    expect(res.status).toBe(200);
    expect(refreshes()).toHaveLength(1);
    expect(sentWith(0)).toBe('Bearer t1');
    expect(sentWith(2)).toBe('Bearer t2');
    expect(window.localStorage.getItem('relai_token')).toBe('t2');
    expect(window.localStorage.getItem('relai_refresh_token')).toBe('r2');
  });

  it('renews once for requests that expire together', async () => {
    apiWith();
    const answers = await Promise.all([api.get('/pumps/live'), api.get('/charge-points'), api.get('/notifications')]);
    expect(answers.map((r) => r.status)).toEqual([200, 200, 200]);
    expect(refreshes()).toHaveLength(1);
  });

  it('ends the session when the refresh token is refused', async () => {
    apiWith({ refresh: 'refused' });
    await expect(api.get('/pumps/live')).rejects.toThrow('Invalid or expired token');
    expect(window.localStorage.getItem('relai_token')).toBeNull();
    expect(window.localStorage.getItem('relai_refresh_token')).toBeNull();
  });

  it('keeps the session when the API cannot be asked', async () => {
    apiWith({ refresh: 'down' });
    await expect(api.get('/pumps/live')).rejects.toThrow('Invalid or expired token');
    expect(window.localStorage.getItem('relai_token')).toBe('t1');
    expect(window.localStorage.getItem('relai_refresh_token')).toBe('r1');
  });

  it('ends a session signed in before refresh tokens were kept', async () => {
    window.localStorage.removeItem('relai_refresh_token');
    apiWith();
    await expect(api.get('/pumps/live')).rejects.toThrow();
    expect(refreshes()).toHaveLength(0);
    expect(window.localStorage.getItem('relai_token')).toBeNull();
  });

  it('leaves a refused sign-in alone', async () => {
    network.mockImplementation(async (config) => {
      throw refused(config, 'Invalid email or password');
    });
    await expect(api.post('/auth/login', {})).rejects.toThrow('Invalid email or password');
    expect(refreshes()).toHaveLength(0);
    expect(window.localStorage.getItem('relai_token')).toBe('t1');
  });
});
