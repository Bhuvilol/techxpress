import { useEffect, useState } from 'react';
import { Play, RotateCcw, Power } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { CardSkeleton } from '../../components/ui/Skeleton.jsx';

// The train site's opening show. The countdown runs on the station's board;
// after it, the board shrinks to the top and the curtains open (about 4 s).
// Keep SHOW_TAIL_MS in step with apps/site/src/showtime/phase.js.
const SHOW_TAIL_MS = 4000;
const MAX_SECONDS = 7200;

const isEditable = (el) =>
  el instanceof HTMLElement &&
  (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));

const formatClock = (ms) => {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

// Works out where the show is, on the server's clock.
function describe(show, nowMs) {
  if (!show.enabled) return { key: 'off', label: 'Switched off', tone: 'dim' };
  if (!show.startedAt) return { key: 'idle', label: 'Idle, waiting for GO', tone: 'dim' };
  const sinceGo = nowMs - Date.parse(show.startedAt);
  const countdownMs = show.countdownSeconds * 1000;
  if (sinceGo < countdownMs) {
    return { key: 'countdown', label: 'Counting down', tone: 'warn', remainingMs: countdownMs - sinceGo };
  }
  if (sinceGo < countdownMs + SHOW_TAIL_MS) {
    return { key: 'show', label: 'Show running', tone: 'live' };
  }
  return { key: 'done', label: 'Show finished', tone: 'dim' };
}

const panelClass = 'rounded-[3px] border border-border-mid bg-bg-surface-1 p-5';
const buttonBase = 'inline-flex items-center gap-3 rounded-[4px] border px-7 py-4 font-cond text-[20px] font-bold uppercase tracking-wider transition disabled:cursor-not-allowed disabled:opacity-40';

export const AdminShowtimePage = () => {
  const toast = useToast();
  const { data, loading, refetch } = useApi(
    () =>
      api.get('/api/admin/showtime').then((r) => ({
        ...r,
        // The server's clock minus this device's clock, measured when the page loads.
        offsetMs: Date.parse(r.showtime.serverNow) - Date.now(),
      })),
    [],
    { refetchOnFocus: true, pollMs: 4000 },
  );

  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  // Null means "show the saved length"; typing sets a draft.
  const [draftSeconds, setDraftSeconds] = useState(null);

  // Keep the countdown on screen moving.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);

  const show = data?.showtime;
  const offsetMs = data?.offsetMs ?? 0;
  const status = show ? describe(show, now + offsetMs) : null;
  const canGo = Boolean(show?.enabled) && status && (status.key === 'idle' || status.key === 'done') && !busy;

  // Runs one admin action. Returns true when it worked.
  async function run(label, action) {
    if (busy) return false;
    setBusy(true);
    try {
      await action();
      toast.success(label);
      await refetch();
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const go = () => run('Show started. Every open station is counting down.', () => api.post('/api/admin/showtime/go'));
  const backToIdle = () => run('Back to idle. Stations show the normal opening.', () => api.post('/api/admin/showtime/reset'));
  const setEnabled = (enabled) =>
    run(enabled ? 'Showtime switched on' : 'Showtime switched off', () => api.put('/api/admin/showtime', { enabled }));

  // The spacebar is the GO key. It is ignored while a text field has focus,
  // and key repeats never count as a second press.
  useEffect(() => {
    const onKey = (event) => {
      if (event.code !== 'Space' || event.repeat || isEditable(event.target)) return;
      event.preventDefault();
      if (canGo) go();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // go closes over canGo and busy; re-bind when they change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canGo, busy]);

  function saveLength(event) {
    event.preventDefault();
    const sec = Number(draftSeconds ?? show.countdownSeconds);
    if (!Number.isInteger(sec) || sec < 1 || sec > MAX_SECONDS) {
      toast.error(`Enter whole seconds from 1 to ${MAX_SECONDS}`);
      return;
    }
    run(`Countdown set to ${sec} second${sec === 1 ? '' : 's'}`, () =>
      api.put('/api/admin/showtime', { countdownSeconds: sec }),
    ).then((ok) => ok && setDraftSeconds(null));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        kicker="Opening show"
        title="Showtime"
        description="Press GO (or the spacebar, with no text box focused) and every open train site counts down together, then the board shrinks to the top and the curtains open. Anyone who opens the site later sees the show at the right moment; anyone who refreshes mid-show resumes it."
      />

      {loading && !show && <CardSkeleton />}

      {show && (
        <>
          <section className={panelClass}>
            <div className="flex flex-wrap items-center gap-4">
              <Badge tone={status.tone}>{status.label}</Badge>
              {status.key === 'countdown' && (
                <span className="font-mono text-[28px] font-black tabular-nums text-txp-yellow">
                  {formatClock(status.remainingMs)}
                </span>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={go}
                disabled={!canGo}
                className={`${buttonBase} border-txp-yellow bg-txp-yellow px-16 py-8 text-[36px] text-txp-ink shadow-[0_6px_0_#000] hover:brightness-110`}
              >
                <Play size={32} /> GO <span className="ml-3 rounded border border-txp-ink/40 px-3 py-1 text-[16px]">Space</span>
              </button>
              <button
                type="button"
                onClick={backToIdle}
                disabled={busy || !show.startedAt}
                className={`${buttonBase} border-border-mid text-text-primary hover:border-txp-pink`}
              >
                <RotateCcw size={22} /> Back to idle
              </button>
            </div>
            {!show.enabled && (
              <p className="mt-3 text-sm text-text-secondary">Switch the showtime on below before pressing GO.</p>
            )}
          </section>

          <section className={panelClass}>
            <h2 className="font-cond text-[18px] font-black uppercase tracking-wider text-text-primary">Settings</h2>

            <div className="mt-4 flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={() => setEnabled(!show.enabled)}
                disabled={busy}
                className={`${buttonBase} ${show.enabled ? 'border-status-live text-status-live' : 'border-border-mid text-text-secondary'}`}
                aria-pressed={show.enabled}
              >
                <Power size={22} /> {show.enabled ? 'On' : 'Off'}
              </button>
              <p className="text-sm text-text-secondary">
                When off, the station never shows the show, whatever happens with GO.
              </p>
            </div>

            <form onSubmit={saveLength} className="mt-6 flex flex-wrap items-end gap-3">
              <label className="flex flex-col gap-1 text-sm text-text-secondary">
                Countdown length (seconds)
                <input
                  type="number"
                  min={1}
                  max={MAX_SECONDS}
                  value={draftSeconds ?? (show ? show.countdownSeconds : '')}
                  onChange={(e) => setDraftSeconds(e.target.value)}
                  className="w-56 rounded border border-border-mid bg-bg-surface-2 px-4 py-4 text-[20px] text-text-primary"
                />
              </label>
              <button type="submit" disabled={busy} className={`${buttonBase} border-txp-yellow/50 text-txp-yellow`}>
                Save length
              </button>
            </form>
          </section>
        </>
      )}
    </div>
  );
};
