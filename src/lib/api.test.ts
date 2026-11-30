import { beforeEach, describe, expect, it, vi } from 'vitest';
import axios, { type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

// The cache sits in front of axios's own adapter, which it takes when the module loads.
const network = vi.fn(
  async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => ({
    data: { url: config.url },
    status: 200,
    statusText: 'OK',
    headers: {},
    config,
  }),
);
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
