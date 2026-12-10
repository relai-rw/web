import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { usePolled } from '@/components/overview/data';
import {
  LIVE_HIDDEN_MS,
  LIVE_LINGER_MS,
  LIVE_SIGNED_OUT_RETRY_MS,
  LiveClient,
  live,
  liveUrl,
  useLive,
  type LiveListener,
  type LiveReason,
  type LiveSocket,
} from './live';

/** A socket the test drives: what the tab sent, and the server's side. */
class FakeSocket implements LiveSocket {
  readyState = 0;
  sent: Array<Record<string, unknown>> = [];
  closedWith: number | null = null;
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  constructor(readonly url: string) {}
  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }
  close(code = 1000) {
    this.closedWith = code;
    this.readyState = 3;
  }
  open() {
    this.readyState = 1;
    this.onopen?.();
  }
  say(message: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
  drop(code = 1006) {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

let sockets: FakeSocket[];
let token: string | null;
let visible: boolean;
let onVisible: ((visible: boolean) => void) | null;

const client = () =>
  new LiveClient({
    url: 'wss://api.test/api/live',
    token: () => token,
    open: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    visible: () => visible,
    onVisible: (listener) => {
      onVisible = listener;
      return () => {
        onVisible = null;
      };
    },
  });

/** Connected, signed in and watching station st-1. */
function liveOn(c: LiveClient, heard: LiveReason[] = []) {
  const off = c.watch('st-1', (r) => heard.push(r));
  const s = sockets[sockets.length - 1];
  s.open();
  s.say({ type: 'ready' });
  s.say({ type: 'subscribed', stationId: 'st-1' });
  return { off, s, heard };
}

beforeEach(() => {
  vi.useFakeTimers();
  sockets = [];
  token = 'token-1';
  visible = true;
  onVisible = null;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('liveUrl', () => {
  it("turns the API's address into its live socket's", () => {
    expect(liveUrl('https://api.relai.rw/api')).toBe('wss://api.relai.rw/api/live');
    expect(liveUrl('https://api.staging.relai.rw')).toBe('wss://api.staging.relai.rw/api/live');
    expect(liveUrl('http://localhost:3000/')).toBe('ws://localhost:3000/api/live');
    expect(liveUrl('')).toBeNull();
  });
});

describe('LiveClient', () => {
  it('signs in, subscribes, says when it is live and passes changes on', () => {
    const c = client();
    const status = vi.fn();
    c.onStatus(status);
    const { s, heard } = liveOn(c);
    expect(s.sent).toEqual([
      { type: 'auth', token: 'token-1' },
      { type: 'subscribe', stationId: 'st-1' },
    ]);
    expect(c.isLive('st-1')).toBe(true);
    expect(status).toHaveBeenCalledTimes(1);
    s.say({ type: 'changed', stationId: 'st-1', topic: 'chargers' });
    s.say({ type: 'changed', stationId: 'st-2', topic: 'chargers' });
    expect(heard).toEqual(['subscribed', 'changed']);
  });

  it('says what changed, when the API names it', () => {
    const c = client();
    const topics: Array<string | undefined> = [];
    c.watch('st-1', (_r, topic) => topics.push(topic));
    const s = sockets[0];
    s.open();
    s.say({ type: 'ready' });
    s.say({ type: 'subscribed', stationId: 'st-1' });
    s.say({ type: 'changed', stationId: 'st-1', topic: 'stock' });
    s.say({ type: 'changed', stationId: 'st-1' });
    expect(topics).toEqual([undefined, 'stock', undefined]);
  });

  it('says live is lost when the socket drops, and connects again, waiting longer each time', async () => {
    const c = client();
    const { s, heard } = liveOn(c);
    s.drop();
    expect(heard).toEqual(['subscribed', 'lost']);
    expect(c.isLive('st-1')).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    sockets[1].drop();
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sockets).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(3);
  });

  it('waits a minute after the API refuses the token, and does not connect signed out', async () => {
    const c = client();
    const { s } = liveOn(c);
    s.drop(4401);
    token = null;
    await vi.advanceTimersByTimeAsync(LIVE_SIGNED_OUT_RETRY_MS);
    expect(sockets).toHaveLength(1);
    token = 'token-2';
    await vi.advanceTimersByTimeAsync(LIVE_SIGNED_OUT_RETRY_MS);
    expect(sockets).toHaveLength(2);
  });

  it('acts on the API saying it is closing, without waiting for a close frame the proxy drops', async () => {
    const c = client();
    const { s, heard } = liveOn(c);
    s.say({ type: 'closing', code: 4401, reason: 'Token expired' });
    expect(s.closedWith).toBe(1000);
    expect(heard).toEqual(['subscribed', 'lost']);
    expect(c.isLive('st-1')).toBe(false);
    // Still the refused token: wait for a newer one.
    await vi.advanceTimersByTimeAsync(LIVE_SIGNED_OUT_RETRY_MS);
    expect(sockets).toHaveLength(1);
  });

  it('connects again soon after an expired token once there is a newer one', async () => {
    const c = client();
    const { s } = liveOn(c);
    token = 'token-2';
    s.say({ type: 'closing', code: 4401, reason: 'Token expired' });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sockets).toHaveLength(2);
    sockets[1].open();
    expect(sockets[1].sent[0]).toEqual({ type: 'auth', token: 'token-2' });
  });

  it('keeps the socket through a quick look at another tab, and closes it a minute after the tab is hidden', async () => {
    const c = client();
    const { s } = liveOn(c);
    visible = false;
    onVisible?.(false);
    await vi.advanceTimersByTimeAsync(10_000);
    visible = true;
    onVisible?.(true);
    await vi.advanceTimersByTimeAsync(LIVE_HIDDEN_MS);
    expect(s.closedWith).toBeNull();

    visible = false;
    onVisible?.(false);
    await vi.advanceTimersByTimeAsync(LIVE_HIDDEN_MS);
    expect(s.closedWith).toBe(1000);
    visible = true;
    onVisible?.(true);
    expect(sockets).toHaveLength(2);
  });

  it('unsubscribes when the last view stops watching, and closes a little later', async () => {
    const c = client();
    const { off, s } = liveOn(c);
    off();
    expect(s.sent[s.sent.length - 1]).toEqual({ type: 'unsubscribe', stationId: 'st-1' });
    await vi.advanceTimersByTimeAsync(LIVE_LINGER_MS);
    expect(s.closedWith).toBe(1000);
    expect(onVisible).toBeNull();
  });
});

describe('useLive with usePolled', () => {
  /** A view of station st-1's chargers, as the pumps page has one. */
  function View({ load }: { load: () => Promise<string> }) {
    const l = useLive('st-1');
    const data = usePolled('st-1', load, l.on ? 30_000 : 5_000, l.nudge);
    return <p>{`${l.on ? 'live' : 'polling'}: ${data.data ?? ''}`}</p>;
  }

  it('loads at once when told of a change, and polls slowly while live', async () => {
    let listener: LiveListener = () => undefined;
    let on = false;
    vi.spyOn(live, 'watch').mockImplementation((_id, l) => {
      listener = l;
      return () => undefined;
    });
    vi.spyOn(live, 'isLive').mockImplementation(() => on);
    let n = 0;
    const load = vi.fn(async () => `answer ${++n}`);

    render(<View load={load} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('polling: answer 1')).toBeTruthy();

    on = true;
    await act(async () => {
      listener('subscribed');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(screen.getByText('live: answer 2')).toBeTruthy();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(29_000);
    });
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => {
      listener('changed');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(load).toHaveBeenCalledTimes(3);
    expect(screen.getByText('live: answer 3')).toBeTruthy();
  });

  it('with topics, loads again only for a change to one of them', async () => {
    let listener: LiveListener = () => undefined;
    vi.spyOn(live, 'watch').mockImplementation((_id, l) => {
      listener = l;
      return () => undefined;
    });
    vi.spyOn(live, 'isLive').mockImplementation(() => true);
    function Stock({ load }: { load: () => Promise<string> }) {
      const l = useLive('st-1', ['stock']);
      const data = usePolled('st-1', load, 30_000, l.nudge);
      return <p>{data.data ?? ''}</p>;
    }
    let n = 0;
    const load = vi.fn(async () => `answer ${++n}`);
    render(<Stock load={load} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      listener('changed', 'chargers');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(load).toHaveBeenCalledTimes(1);
    await act(async () => {
      listener('changed', 'stock');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(load).toHaveBeenCalledTimes(2);
    // Live updates lost: load at once, whatever the topics.
    await act(async () => {
      listener('lost');
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(load).toHaveBeenCalledTimes(3);
  });
});
