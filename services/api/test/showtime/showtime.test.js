import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { install, prisma } from '../registration/helpers.js';

install();
const { showtimeService, buildPublicState } = await import('../../src/services/showtime.service.js');
const { updateShowtimeSchema } = await import('../../src/validators/showtime.schema.js');

// A fake showState row, changed per test.
let row;
beforeEach(() => {
  row = { id: 'showtime', enabled: false, countdownSeconds: 600, startedAt: null, updatedAt: new Date(0), updatedById: null };
  prisma.showState = {
    upsert: mock.fn(async () => row),
    update: mock.fn(async ({ data }) => (row = { ...row, ...data })),
  };
});

test('the settings validator takes a switch, a length, or both, and checks the length range', () => {
  assert.equal(updateShowtimeSchema.safeParse({ enabled: true }).success, true);
  assert.equal(updateShowtimeSchema.safeParse({ countdownSeconds: 600 }).success, true);
  assert.equal(updateShowtimeSchema.safeParse({ countdownSeconds: '300' }).success, true); // coerced
  assert.equal(updateShowtimeSchema.safeParse({ countdownSeconds: 1 }).success, true);
  assert.equal(updateShowtimeSchema.safeParse({ countdownSeconds: 0 }).success, false);
  assert.equal(updateShowtimeSchema.safeParse({ countdownSeconds: 7201 }).success, false);
  assert.equal(updateShowtimeSchema.safeParse({}).success, false);
});

test('visitors never see a start time while the show is switched off', () => {
  const started = new Date('2026-12-04T04:00:00Z');
  const state = buildPublicState({ enabled: false, countdownSeconds: 600, startedAt: started }, started);
  assert.equal(state.enabled, false);
  assert.equal(state.startedAt, null);
});

test('visitors get the GO moment, the length and the server clock when the show is on', () => {
  const started = new Date('2026-12-04T04:00:00Z');
  const now = new Date('2026-12-04T04:00:05Z');
  const state = buildPublicState({ enabled: true, countdownSeconds: 600, startedAt: started }, now);
  assert.deepEqual(state, {
    enabled: true,
    countdownSeconds: 600,
    startedAt: '2026-12-04T04:00:00.000Z',
    serverNow: '2026-12-04T04:00:05.000Z',
  });
});

test('GO is refused while the show is switched off, and nothing is stamped', async () => {
  await assert.rejects(showtimeService.go('admin1'), { status: 409 });
  assert.equal(prisma.showState.update.mock.callCount(), 0);
});

test('GO stamps the server moment when the show is on', async () => {
  row.enabled = true;
  const before = Date.now();
  const updated = await showtimeService.go('admin1');
  assert.ok(updated.startedAt instanceof Date);
  assert.ok(updated.startedAt.getTime() >= before);
  assert.equal(updated.updatedById, 'admin1');
});

test('back to idle clears the GO moment', async () => {
  row.enabled = true;
  row.startedAt = new Date();
  await showtimeService.reset('admin1');
  assert.equal(row.startedAt, null);
});

test('switching the show on and off keeps the saved length', async () => {
  await showtimeService.update({ enabled: true }, 'admin1');
  await showtimeService.update({ enabled: false }, 'admin1');
  assert.equal(row.countdownSeconds, 600);
  assert.equal(row.enabled, false);
});
