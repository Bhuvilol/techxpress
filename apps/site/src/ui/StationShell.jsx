import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import Station from '../scene/Station.jsx';
import { BOOT_MIN_MS, INTRO_TOTAL_MS } from '../scene/stage.js';
import { LED, UI } from '../content/station.js';
import { applyMotionPref, readMotionOff } from '../lib/station.js';
import { useLedStatus, usePanelRoute, usePresence } from './hooks.js';
import Panel from './Panel.jsx';
import Menu from './Menu.jsx';
import BookButton from './BookButton.jsx';
import LoginButton from './LoginButton.jsx';
import Hints from './Hints.jsx';
import DoorTransition from './DoorTransition.jsx';
import Guide from '../guide/Guide.jsx';
import ShowtimeOverlay from '../showtime/ShowtimeOverlay.jsx';
import { useShowFinished, useShowtime } from '../showtime/useShowtime.js';
import About from './panels/About.jsx';
import Timetable from './panels/Timetable.jsx';
import Prizes from './panels/Prizes.jsx';
import Faq from './panels/Faq.jsx';
import Countdown from './panels/Countdown.jsx';
import PnrStatus from './panels/PnrStatus.jsx';
import '../styles/ui.css';
import logoUrl from '../assets/stage/logo.webp';
import soaLogoUrl from '../assets/stage/sun.webp';

const loadCounter = () => import('./panels/ReservationCounter.jsx');
const ReservationCounter = lazy(loadCounter);

// Apply the saved motion preference before the stage first renders.
applyMotionPref(readMotionOff());

const EXIT_MS = 240;
// If the stage never reports the end of its opening, show the UI anyway.
// Boarding + art loading (preload gives up after 4 s) + the opening + slack.
const INTRO_FALLBACK_MS = BOOT_MIN_MS + 4000 + INTRO_TOTAL_MS + 1500;

const PANEL_VIEWS = {
  about: About,
  timetable: Timetable,
  prizes: Prizes,
  faq: Faq,
  countdown: Countdown,
  pnr: PnrStatus,
};

// Announces the departure board's status line to screen readers.
function LiveStatus({ ready }) {
  const key = useLedStatus();
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {ready ? `${UI.liveStatusPrefix} ${LED.status[key]}` : ''}
    </p>
  );
}

// The landing page: the station stage plus everything on top of it.
export default function StationShell() {
  const { panel, open, close } = usePanelRoute();
  const [shown, leaving] = usePresence(panel, EXIT_MS);
  const [introDone, setIntroDone] = useState(() => Boolean(panel));
  const [pnrPrefill, setPnrPrefill] = useState(null);
  const [opener, setOpener] = useState(null);
  const dirtyRef = useRef(false);
  const show = useShowtime();
  const showDone = useShowFinished(show);
  // While a show is switched on and until its curtains have opened, the station
  // holds at its scrambling board; its opening plays after the reveal.
  const showHold = show.enabled && !showDone;
  // A new GO rebuilds the station under the countdown (the curtains hide it),
  // so it starts from the boot state, not from its finished scene.
  const [seenShow, setSeenShow] = useState(() => (showHold ? show.startedAt : null));
  const [stationRun, setStationRun] = useState(0);
  if (showHold && seenShow !== show.startedAt) {
    setSeenShow(show.startedAt);
    setStationRun((n) => n + 1);
    setIntroDone(false);
  }

  // Fallback in case the stage never calls onIntroDone.
  useEffect(() => {
    if (introDone || showHold) return undefined;
    const t = setTimeout(() => setIntroDone(true), INTRO_FALLBACK_MS);
    return () => clearTimeout(t);
  }, [introDone, showHold]);

  const onIntroDone = useCallback(() => setIntroDone(true), []);

  // Fetch the booking counter's chunk once the browser is idle.
  useEffect(() => {
    const idle = window.requestIdleCallback ?? ((cb) => setTimeout(cb, 2000));
    const cancel = window.cancelIdleCallback ?? clearTimeout;
    const id = idle(() => loadCounter().catch(() => {}), { timeout: 6000 });
    return () => cancel(id);
  }, []);

  // open(name, pnrPrefill?, opener?)
  const openPanel = useCallback(
    (name, prefill = null, openerEl = null) => {
      if (!panel) setOpener(openerEl ?? document.activeElement);
      if (name === 'pnr') setPnrPrefill(prefill);
      setIntroDone(true);
      open(name);
    },
    [open, panel],
  );

  const onDirtyChange = useCallback((dirty) => {
    dirtyRef.current = dirty;
  }, []);
  const shouldConfirm = useCallback(() => shown === 'book' && dirtyRef.current, [shown]);

  const panelOpen = Boolean(panel);
  const titleId = shown ? `panel-title-${shown}` : undefined;
  const View = shown ? PANEL_VIEWS[shown] : null;

  return (
    <div className={`txp-shell${introDone ? ' is-ready' : ''}${panelOpen ? ' has-panel' : ''}`}>
      <div className="txp-stage" inert={panelOpen}>
        <Station key={stationRun} onHotspot={(name) => openPanel(name)} dimmed={panelOpen} onIntroDone={onIntroDone} showDone={showDone} hold={showHold} />
      </div>

      {introDone && (
        <div className="txp-chrome" inert={panelOpen}>
          {/* On phones the SOA logo sits exactly below the TechXpress logo
              (on wide screens it stays in the sky, as a scene piece). */}
          <div className="txp-brand">
            <img className="txp-logo" src={logoUrl} alt="TechXpress Hackathon" />
            <img className="txp-soa" src={soaLogoUrl} alt="Siksha 'O' Anusandhan" />
          </div>
          <Menu onOpen={openPanel} />
          <div className="book-tickets-wrap">
            <LoginButton />
            <BookButton onOpen={openPanel} />
          </div>
          <Hints />
        </div>
      )}

      {shown && (
        <Panel
          key={shown}
          name={shown}
          titleId={titleId}
          leaving={leaving}
          onClose={close}
          shouldConfirm={shouldConfirm}
          returnFocus={opener}
        >
          {shown === 'book' ? (
            <Suspense fallback={<p className="panel-loading" id={titleId} tabIndex={-1}>{UI.loadingCounter}</p>}>
              <ReservationCounter titleId={titleId} onOpen={openPanel} onDirtyChange={onDirtyChange} />
            </Suspense>
          ) : shown === 'pnr' ? (
            <PnrStatus titleId={titleId} prefill={pnrPrefill} onOpen={openPanel} />
          ) : (
            <View titleId={titleId} onOpen={openPanel} />
          )}
        </Panel>
      )}

      <ShowtimeOverlay show={show} />
      <Guide panel={panel} onOpen={openPanel} onClose={close} ready={introDone} />
      <LiveStatus ready={introDone} />
      <DoorTransition />
    </div>
  );
}
