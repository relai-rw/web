'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { readStoredToken } from './stored-session';

/**
 * Why a watcher is told:
 *  - subscribed: the API now tells this tab of the station's changes; load
 *    once now, for anything that changed before it did.
 *  - changed: something at the station changed; load now.
 *  - lost: no more live updates until the tab reconnects; poll faster.
 */
export type LiveReason = 'subscribed' | 'changed' | 'lost';
/** `topic` comes with a change: what changed, such as "chargers" or "stock". */
export type LiveListener = (reason: LiveReason, topic?: string) => void;

/** The part of a WebSocket this uses: the browser's, or a test's. */
export interface LiveSocket {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export interface LiveDeps {
  /** wss://<api>/api/live; null turns live updates off. */
  url: string | null;
  token: () => string | null;
  open: (url: string) => LiveSocket;
  /** The tab is on screen. */
  visible: () => boolean;
  /** Told when the tab is shown (true) or hidden (false). */
  onVisible: (listener: (visible: boolean) => void) => () => void;
}

const OPEN = 1;
/** Waits between attempts to connect, the last repeated. */
export const LIVE_RETRY_MS = [1_000, 2_000, 5_000, 10_000, 30_000] as const;
/** After the API refused the token (or there is none), the next try with that same token. */
export const LIVE_SIGNED_OUT_RETRY_MS = 60_000;
/** How often the tab checks the socket is still there. */
export const LIVE_PING_MS = 25_000;
/** Nothing heard for this long: the socket is dead. */
export const LIVE_SILENT_MS = 60_000;
/** The socket stays this long after the last view stops watching, so moving between pages keeps it. */
export const LIVE_LINGER_MS = 10_000;
/** A hidden tab keeps its socket this long, so a quick look at another tab does not drop it. */
export const LIVE_HIDDEN_MS = 60_000;

/** The API's close codes (see the API's LIVE_CLOSE) after which it refuses the same token again. */
const SIGNED_OUT_CODES = new Set([4401, 4409]);

/** "https://api.relai.rw/api" → "wss://api.relai.rw/api/live". */
export function liveUrl(apiUrl: string | null | undefined): string | null {
  const m = /^(https?):\/\/([^/]+)(\/.*)?$/i.exec(String(apiUrl ?? '').trim());
  if (!m) return null;
  const path = (m[3] ?? '').replace(/\/+$/, '').replace(/\/api$/, '');
  return `${m[1].toLowerCase() === 'https' ? 'wss' : 'ws'}://${m[2]}${path}/api/live`;
}

/**
 * Live updates from the API: the moment something changes at a station (a
 * charger reports a status or a meter reading, a charge starts, stops or is
 * paid), the views watching it load again at once. The socket says only that
 * something changed; the figures still come from the HTTP API.
 *
 * One socket for the tab, open while a view watches a station. It is closed a
 * minute after the tab is hidden and opened again when it is shown, and it
 * connects again on its own, waiting longer each time. While it is down,
 * `isLive` is false and views poll faster instead.
 */
export class LiveClient {
  private socket: LiveSocket | null = null;
  private readonly watchers = new Map<string, Set<LiveListener>>();
  private readonly subscribed = new Set<string>();
  private readonly statusListeners = new Set<() => void>();
  private attempt = 0;
  private lastHeard = 0;
  /** The token the socket signed in with, and the last one the API refused. */
  private socketToken: string | null = null;
  private refusedToken: string | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private lingerTimer: ReturnType<typeof setTimeout> | undefined;
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;
  private pingTimer: ReturnType<typeof setInterval> | undefined;
  private stopVisible: (() => void) | null = null;

  constructor(private readonly deps: LiveDeps) {}

  /** Tells `listener` of the station's changes; returns the way to stop. */
  watch(stationId: string, listener: LiveListener): () => void {
    let set = this.watchers.get(stationId);
    const first = !set;
    if (!set) {
      set = new Set();
      this.watchers.set(stationId, set);
    }
    set.add(listener);
    clearTimeout(this.lingerTimer);
    this.lingerTimer = undefined;
    if (!this.stopVisible) this.stopVisible = this.deps.onVisible((visible) => this.visibility(visible));
    if (first && this.socket?.readyState === OPEN) this.send({ type: 'subscribe', stationId });
    this.connect();

    const watched = set;
    return () => {
      if (!watched.delete(listener) || watched.size) return;
      this.watchers.delete(stationId);
      if (this.subscribed.delete(stationId)) this.statusChanged();
      if (this.socket?.readyState === OPEN) this.send({ type: 'unsubscribe', stationId });
      if (!this.watchers.size) {
        clearTimeout(this.lingerTimer);
        this.lingerTimer = setTimeout(() => this.stop(), LIVE_LINGER_MS);
      }
    };
  }

  /** The API tells this tab of the station's changes right now. */
  isLive(stationId: string | null | undefined): boolean {
    return Boolean(stationId) && this.socket?.readyState === OPEN && this.subscribed.has(stationId!);
  }

  /** Told whenever a station becomes live or stops being live; for useSyncExternalStore. */
  readonly onStatus = (listener: () => void): (() => void) => {
    this.statusListeners.add(listener);
    return () => {
      this.statusListeners.delete(listener);
    };
  };

  private connect(): void {
    if (this.socket || !this.watchers.size || !this.deps.url || !this.deps.visible()) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    const token = this.deps.token();
    // Signed out, or still the token the API refused: wait for a new one.
    if (!token || token === this.refusedToken) return this.retry(LIVE_SIGNED_OUT_RETRY_MS);

    let socket: LiveSocket;
    try {
      socket = this.deps.open(this.deps.url);
    } catch {
      return this.retry();
    }
    this.socket = socket;
    this.socketToken = token;
    socket.onopen = () => {
      if (this.socket !== socket) return;
      this.lastHeard = Date.now();
      // The API handles messages in order, so the subscriptions wait for the sign-in.
      this.send({ type: 'auth', token });
      for (const stationId of this.watchers.keys()) this.send({ type: 'subscribe', stationId });
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.check(socket), LIVE_PING_MS);
    };
    socket.onmessage = (event) => {
      if (this.socket === socket) this.onMessage(event.data);
    };
    socket.onclose = (event) => {
      if (this.socket === socket) this.lost(event?.code ?? 1006);
    };
    // A close always follows an error.
    socket.onerror = () => undefined;
  }

  private onMessage(data: unknown): void {
    this.lastHeard = Date.now();
    let message: { type?: unknown; stationId?: unknown; code?: unknown; topic?: unknown } | null = null;
    try {
      message = JSON.parse(String(data)) as { type?: unknown; stationId?: unknown; code?: unknown; topic?: unknown };
    } catch {
      return;
    }
    const stationId = typeof message?.stationId === 'string' ? message.stationId : null;
    switch (message?.type) {
      case 'ready':
        this.attempt = 0;
        this.refusedToken = null;
        return;
      case 'closing': {
        // The API closes the socket next, but Render's proxy drops its close
        // frame (the tab would only see the connection cut, much later), so the
        // tab closes it and acts on the code now.
        const socket = this.socket;
        this.lost(typeof message?.code === 'number' ? message.code : 1006);
        try {
          socket?.close(1000, 'Closing');
        } catch {
          // Gone already.
        }
        return;
      }
      case 'subscribed':
        if (stationId && this.watchers.has(stationId)) {
          this.subscribed.add(stationId);
          this.statusChanged();
          this.tell(stationId, 'subscribed');
        }
        return;
      case 'changed':
        if (stationId && this.subscribed.has(stationId)) {
          this.tell(stationId, 'changed', typeof message?.topic === 'string' ? message.topic : undefined);
        }
        return;
      case 'error':
        // Refused (a station outside the account's): that station is polled instead.
        if (stationId && this.subscribed.delete(stationId)) {
          this.statusChanged();
          this.tell(stationId, 'lost');
        }
        return;
      default:
    }
  }

  /** Pings, or gives the socket up when nothing came back for LIVE_SILENT_MS. */
  private check(socket: LiveSocket): void {
    if (this.socket !== socket) return;
    if (Date.now() - this.lastHeard > LIVE_SILENT_MS) {
      try {
        socket.close();
      } catch {
        // Gone already.
      }
      this.lost(1006);
      return;
    }
    this.send({ type: 'ping' });
  }

  private lost(code: number): void {
    // Refused (expired, say): the next try waits for a newer token, and goes at once with one.
    if (SIGNED_OUT_CODES.has(code)) this.refusedToken = this.socketToken;
    this.forgetSocket();
    if (!this.watchers.size || !this.deps.visible()) return;
    this.retry();
  }

  private retry(ms?: number): void {
    clearTimeout(this.retryTimer);
    const wait = ms ?? LIVE_RETRY_MS[Math.min(this.attempt, LIVE_RETRY_MS.length - 1)];
    this.attempt += 1;
    this.retryTimer = setTimeout(() => this.connect(), wait);
  }

  private visibility(visible: boolean): void {
    clearTimeout(this.hiddenTimer);
    this.hiddenTimer = undefined;
    if (visible) this.connect();
    else this.hiddenTimer = setTimeout(() => this.disconnect(), LIVE_HIDDEN_MS);
  }

  private disconnect(): void {
    clearTimeout(this.retryTimer);
    this.retryTimer = undefined;
    this.attempt = 0;
    const socket = this.socket;
    this.forgetSocket();
    try {
      socket?.close(1000, 'Not watching');
    } catch {
      // Gone already.
    }
  }

  /** Nobody watches any more. */
  private stop(): void {
    this.lingerTimer = undefined;
    if (this.watchers.size) return;
    clearTimeout(this.hiddenTimer);
    this.stopVisible?.();
    this.stopVisible = null;
    this.disconnect();
  }

  private forgetSocket(): void {
    this.socket = null;
    this.socketToken = null;
    clearInterval(this.pingTimer);
    this.pingTimer = undefined;
    const were = [...this.subscribed];
    this.subscribed.clear();
    if (were.length) this.statusChanged();
    for (const stationId of were) this.tell(stationId, 'lost');
  }

  private send(message: Record<string, unknown>): void {
    try {
      this.socket?.send(JSON.stringify(message));
    } catch {
      // The close that follows deals with it.
    }
  }

  private statusChanged(): void {
    for (const listener of [...this.statusListeners]) listener();
  }

  private tell(stationId: string, reason: LiveReason, topic?: string): void {
    for (const listener of [...(this.watchers.get(stationId) ?? [])]) {
      try {
        if (topic === undefined) listener(reason);
        else listener(reason, topic);
      } catch {
        // One view's failure is not the others'.
      }
    }
  }
}

const browser = typeof window !== 'undefined';

/** The dashboard's live updates, from the API it talks to. */
export const live = new LiveClient({
  url: browser && typeof WebSocket !== 'undefined' ? liveUrl(process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000') : null,
  token: () => (browser ? readStoredToken() : null),
  open: (url) => new WebSocket(url) as unknown as LiveSocket,
  visible: () => !browser || document.visibilityState !== 'hidden',
  onVisible: (listener) => {
    if (!browser) return () => undefined;
    const onChange = () => listener(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  },
});

/**
 * A station's live updates for a view: `on` while the API tells this tab of
 * its changes (poll slowly then), and `nudge`, a number that goes up each
 * time the view should load again (a change, live updates starting, or live
 * updates lost). Pass `nudge` to usePolled.
 *
 * With `topics`, only a change to one of them nudges (a change without a topic
 * still does); live updates starting or lost always do.
 */
export function useLive(
  stationId: string | null | undefined,
  topics?: readonly string[],
): { on: boolean; nudge: number } {
  const on = useSyncExternalStore(
    live.onStatus,
    () => live.isLive(stationId),
    () => false,
  );
  const [nudge, setNudge] = useState(0);
  // A list written inline is new each render; its words are what matter.
  const wanted = topics ? topics.join('|') : null;
  useEffect(() => {
    if (!stationId) return;
    const only = wanted === null ? null : new Set(wanted.split('|'));
    return live.watch(stationId, (reason, topic) => {
      if (reason === 'changed' && only && topic !== undefined && !only.has(topic)) return;
      setNudge((n) => n + 1);
    });
  }, [stationId, wanted]);
  return { on, nudge };
}
