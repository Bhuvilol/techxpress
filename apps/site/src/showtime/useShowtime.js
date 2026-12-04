import { useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { CURTAIN_MS, SHRINK_MS } from './phase.js';

// The API base: '' in dev (the Vite proxy), the Cloud Run URL in production.
const BASE = import.meta.env.VITE_API_URL ?? '';
const REFRESH_MS = 60_000;

const OFF = { enabled: false, countdownSeconds: 600, startedAt: null, offsetMs: 0 };

// Stores the server state with the offset between the server's clock and this
// device's clock, so every countdown reads the same time.
function withOffset(state) {
  const serverNow = Date.parse(state.serverNow);
  const offsetMs = Number.isFinite(serverNow) ? serverNow - Date.now() : 0;
  return {
    enabled: Boolean(state.enabled),
    countdownSeconds: state.countdownSeconds,
    startedAt: state.startedAt ? Date.parse(state.startedAt) : null,
    offsetMs,
  };
}

// Live show state. Pushed over the API's socket (the showtime room, no login);
// also fetched on load and once a minute, so a missed push heals itself.
// If the API cannot be reached, the show stays off: the site never waits on it.
export function useShowtime() {
  const [state, setState] = useState(OFF);

  useEffect(() => {
    let alive = true;
    const apply = (raw) => {
      if (alive && raw) setState(withOffset(raw));
    };
    const fetchState = () =>
      fetch(`${BASE}/api/showtime`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then(apply)
        .catch(() => {});

    fetchState();
    const timer = setInterval(fetchState, REFRESH_MS);

    const socket = io(BASE || undefined, {
      path: '/socket.io',
      auth: { showtime: true },
      transports: ['websocket', 'polling'],
    });
    socket.on('showtime:state', apply);

    return () => {
      alive = false;
      clearInterval(timer);
      socket.disconnect();
    };
  }, []);

  return state;
}

// True once the show has run its course (countdown, shrink and curtain are
// over). The station's board then switches to its pink theme, until an admin
// goes back to idle. One timer, set for the moment the show ends.
export function useShowFinished(show) {
  const endMs = show.enabled && show.startedAt
    ? show.startedAt + show.countdownSeconds * 1000 + SHRINK_MS + CURTAIN_MS
    : null;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endMs === null) return undefined;
    const delay = endMs - (Date.now() + show.offsetMs);
    const id = setTimeout(() => setNow(Date.now()), Math.max(0, delay) + 50);
    return () => clearTimeout(id);
  }, [endMs, show.offsetMs]);

  return endMs !== null && now + show.offsetMs >= endMs;
}
