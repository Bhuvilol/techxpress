// The opening show, as a pure function of time. Every visitor works out the
// same phase from the same server moment (startedAt), so devices stay in step,
// and a refresh lands on the right phase. Nothing is stored per visitor.
//
//   waiting    switched on, no GO yet: a black screen with the incoming notice
//   countdown  the board is enlarged in the middle; curtains closed
//   shrink     the board slides to its usual place at the top
//   curtain    the pink curtains part and reveal the station
//   live       the show is over: the normal station, nothing on top

// Portrait screens get the tall composition, as in scene/layout.js.
export const TALL_QUERY = '(max-aspect-ratio: 1/1)';

export const SHRINK_MS = 1400;
export const CURTAIN_MS = 2600;

export function showtimePhase({ enabled, startedAt, countdownSeconds, nowMs }) {
  if (!enabled) return { phase: 'idle', remainingMs: 0, progress: 0 };
  if (!startedAt) return { phase: 'waiting', remainingMs: 0, progress: 0 };
  const sinceGo = nowMs - startedAt;
  const countdownMs = countdownSeconds * 1000;
  // A device whose clock is slightly ahead of the server shows the full countdown.
  if (sinceGo < 0) return { phase: 'countdown', remainingMs: countdownMs, progress: 0 };
  if (sinceGo < countdownMs) {
    return { phase: 'countdown', remainingMs: countdownMs - sinceGo, progress: sinceGo / countdownMs };
  }
  const afterCountdown = sinceGo - countdownMs;
  if (afterCountdown < SHRINK_MS) {
    return { phase: 'shrink', remainingMs: 0, progress: afterCountdown / SHRINK_MS };
  }
  const afterShrink = afterCountdown - SHRINK_MS;
  if (afterShrink < CURTAIN_MS) {
    return { phase: 'curtain', remainingMs: 0, progress: afterShrink / CURTAIN_MS };
  }
  return { phase: 'live', remainingMs: 0, progress: 1 };
}

// Where the LED board sits in the scene's own coordinates (SLOTS in stage.js:
// wide 800,0 460x260; tall 380,60 680x393) and where the stage draws it on this
// screen. The stage fits its composition to the screen (meet), centred.
const COMPOSITIONS = {
  wide: { w: 1920, h: 1080, board: { x: 800, y: 0, w: 460, h: 260 } },
  tall: { w: 1080, h: 1920, board: { x: 380, y: 60, w: 680, h: 393 } },
};

export function boardRestRect(vw, vh, tall) {
  const comp = tall ? COMPOSITIONS.tall : COMPOSITIONS.wide;
  const s = Math.min(vw / comp.w, vh / comp.h);
  const ox = (vw - comp.w * s) / 2;
  const oy = (vh - comp.h * s) / 2;
  const b = comp.board;
  return { x: ox + b.x * s, y: oy + b.y * s, w: b.w * s, h: b.h * s };
}

// The enlarged board in the middle of the screen, same aspect ratio as the board.
export function boardCentreRect(vw, vh, rest) {
  const aspect = rest.h / rest.w;
  const w = Math.min(vw * 0.8, 1100, vh * 0.8 / aspect);
  const h = w * aspect;
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h };
}
