import { describe, expect, it } from 'vitest';
import { CURTAIN_MS, SHRINK_MS, boardCentreRect, boardRestRect, showtimePhase } from './phase.js';

const GO = 1_000_000;
const base = { enabled: true, startedAt: GO, countdownSeconds: 60 };
const at = (ms) => showtimePhase({ ...base, nowMs: GO + ms });

describe('showtimePhase', () => {
  it('is idle when switched off, even if GO was pressed', () => {
    expect(showtimePhase({ enabled: false, startedAt: GO, countdownSeconds: 60, nowMs: GO }).phase).toBe('idle');
  });

  it('waits on a black screen before any GO, while switched on', () => {
    expect(showtimePhase({ enabled: true, startedAt: null, countdownSeconds: 60, nowMs: GO }).phase).toBe('waiting');
  });

  it('counts down for the set length, from the GO moment', () => {
    expect(at(0)).toMatchObject({ phase: 'countdown', remainingMs: 60_000 });
    expect(at(15_000)).toMatchObject({ phase: 'countdown', remainingMs: 45_000 });
  });

  it('shows the full countdown on a device whose clock is slightly ahead', () => {
    expect(at(-500)).toMatchObject({ phase: 'countdown', remainingMs: 60_000 });
  });

  it('then shrinks the board, then opens the curtains, then is live', () => {
    expect(at(60_000).phase).toBe('shrink');
    expect(at(60_000 + SHRINK_MS - 1).phase).toBe('shrink');
    expect(at(60_000 + SHRINK_MS).phase).toBe('curtain');
    expect(at(60_000 + SHRINK_MS + CURTAIN_MS - 1).phase).toBe('curtain');
    expect(at(60_000 + SHRINK_MS + CURTAIN_MS).phase).toBe('live');
  });

  it('a late joiner lands on the phase that matches the clock', () => {
    expect(at(30_000).phase).toBe('countdown');
    expect(at(61_000).phase).toBe('shrink');
    expect(at(10 * 60_000).phase).toBe('live');
  });
});

describe('board geometry', () => {
  it('puts the resting board in the top right of a wide screen, scaled from the scene', () => {
    // 1920x1080 fits exactly: scale 1, board at (800, 0), size 460x260.
    expect(boardRestRect(1920, 1080, false)).toEqual({ x: 800, y: 0, w: 460, h: 260 });
  });

  it('centres the enlarged board, keeping its aspect ratio, inside the screen', () => {
    const rest = boardRestRect(1920, 1080, false);
    const c = boardCentreRect(1920, 1080, rest);
    expect(c.w).toBeCloseTo(1100);
    expect(c.h / c.w).toBeCloseTo(rest.h / rest.w);
    expect(c.x + c.w / 2).toBeCloseTo(960);
    expect(c.y + c.h / 2).toBeCloseTo(540);
  });

  it('keeps the enlarged board on screen on a small phone', () => {
    const rest = boardRestRect(390, 844, true);
    const c = boardCentreRect(390, 844, rest);
    expect(c.x).toBeGreaterThanOrEqual(0);
    expect(c.x + c.w).toBeLessThanOrEqual(390 + 0.01);
    expect(c.y + c.h).toBeLessThanOrEqual(844 + 0.01);
  });
});
