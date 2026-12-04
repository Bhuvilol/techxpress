import { useEffect, useState } from 'react';
import ledboardUrl from '../assets/stage/ledboard.webp';
import { LED } from '../content/station.js';
import { showtimePhase, boardRestRect, boardCentreRect, CURTAIN_MS, TALL_QUERY } from './phase.js';
import '../styles/showtime.css';

const RUNNING = new Set(['countdown', 'shrink', 'curtain']);
const GLYPHS = '0123456789ABCDEFGHJKLMNPRSTUVWXYZ';

// After the countdown the board's text grows from the 5 characters of "00:00"
// to the station's own headline, so the handover to the station is seamless.
const TARGET = [...LED.headline];
const START_LEN = 5;
const randomGlyphs = () =>
  TARGET.map(() => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]);

// Shown on the top board from zero until the station takes over the scrambling.
// `grow` runs 0 -> 1 across the shrink, then stays at 1 through the curtain.
function growingText(glyphs, grow) {
  const len = Math.round(START_LEN + (TARGET.length - START_LEN) * grow);
  return TARGET.slice(0, len).map((ch, i) => (ch === ' ' ? ' ' : glyphs[i])).join('');
}

function viewport() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  return { w, h, tall: window.matchMedia(TALL_QUERY).matches };
}

// mm:ss, or h:mm:ss from an hour up.
function clock(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

// The opening show, drawn over the station. Shows nothing unless the show is
// running. Phases are derived from the server's clock on every render, so a
// visitor who joins late, or refreshes, lands on the right phase.
export default function ShowtimeOverlay({ show }) {
  const [now, setNow] = useState(() => Date.now());
  const [glyphs, setGlyphs] = useState(randomGlyphs);
  const [vp, setVp] = useState(viewport);

  useEffect(() => {
    const onResize = () => setVp(viewport());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const { phase, remainingMs, progress } = showtimePhase({ ...show, nowMs: now + show.offsetMs });
  const running = RUNNING.has(phase);

  // Only the running show needs a clock tick (about 10 times a second).
  useEffect(() => {
    if (!running) return undefined;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);

  // After zero, the top board fluctuates until the station's own scramble takes over.
  useEffect(() => {
    if (phase !== 'shrink' && phase !== 'curtain') return undefined;
    const id = setInterval(() => setGlyphs(randomGlyphs()), 70);
    return () => clearInterval(id);
  }, [phase]);

  if (phase === 'waiting') {
    return (
      <div className="showtime showtime--waiting" role="status" aria-live="polite">
        <p className="showtime-incoming" data-text="TechXpress Incoming!!!">TechXpress Incoming!!!</p>
      </div>
    );
  }
  if (!running) return null;

  const rest = boardRestRect(vp.w, vp.h, vp.tall);
  const centre = boardCentreRect(vp.w, vp.h, rest);
  const board = phase === 'countdown' ? centre : rest;
  const label = phase === 'countdown' ? 'THE SHOW BEGINS IN' : phase === 'shrink' ? 'NOW BOARDING' : '';
  // Shrink: the text lengthens from 5 to the headline's length. Curtain: held at
  // the full headline.
  const grow = phase === 'shrink' ? progress : phase === 'curtain' ? 1 : 0;
  const digits = phase === 'countdown' ? clock(remainingMs) : growingText(glyphs, grow);
  // Sized in the board's own units (cqi), so it always fits the board at its
  // current size, including mid-shrink. The countdown keeps its full size.
  const digitSize = phase === 'countdown' ? undefined : { fontSize: `${Math.min(25, 86 / (digits.length * 0.55))}cqi` };


  return (
    <div
      className={`showtime showtime--${phase}`}
      style={{ '--curtain-delay': `${-(progress * CURTAIN_MS)}ms` }}
    >
      <div className="showtime-curtain showtime-curtain--left" aria-hidden="true" />
      <div className="showtime-curtain showtime-curtain--right" aria-hidden="true" />
      <div
        className="showtime-board"
        role="status"
        aria-live="polite"
        style={{ left: board.x, top: board.y, width: board.w, height: board.h, backgroundImage: `url(${ledboardUrl})` }}
      >
        <p className="showtime-label">{label}</p>
        <div className="showtime-screen">
          <p className="showtime-digits" style={digitSize}>{digits}</p>
        </div>
      </div>
    </div>
  );
}
