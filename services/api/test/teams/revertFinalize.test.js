import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { install, prisma, reset } from '../registration/helpers.js';

install();
const { teamAdminService } = await import('../../src/services/teamAdmin.service.js');

const TEAM = 'cteam0000000000000000000a';

beforeEach(() => reset());

// Mutable in-memory team row so `update` calls are reflected in the next
// `findUnique` (recomputeTeamStatus re-reads the team after our write, same
// as the real DB would).
const setup = ({
  status = 'FINALIZED',
  finalizedAt = new Date('2026-11-01T00:00:00Z'),
  adminOverride = true,
  memberCount = 2,
  femaleCount = 0,
  domainExpertCount = 0,
  domainName = null,
  rules = {},
  memberProfiles = [],
  evaluations = [],
  juryAssignments = 0,
} = {}) => {
  const state = { id: TEAM, status, finalizedAt, adminOverride, memberCount, femaleCount, domainExpertCount, domain: { name: domainName } };
  prisma.team = {
    findUnique: mock.fn(async () => ({ ...state })),
    update: mock.fn(async ({ data }) => { Object.assign(state, data); return { ...state }; }),
  };
  prisma.hackathonRules = {
    findUnique: mock.fn(async () => ({
      id: 'rules', minTeamSize: 1, maxTeamSize: 6, minFemaleMembers: 0, minDomainExperts: 0, ...rules,
    })),
  };
  prisma.teamMember = { findMany: mock.fn(async () => memberProfiles.map((p) => ({ user: p }))) };
  prisma.juryAssignment = { deleteMany: mock.fn(async () => ({ count: juryAssignments })) };
  prisma.evaluation = { findFirst: mock.fn(async () => evaluations[0] ?? null) };
  prisma.$executeRawUnsafe = mock.fn(async () => 1);
  return state;
};

test('reverting a finalized team that still meets the rules lands on QUALIFIED', async () => {
  const state = setup({ memberCount: 3, rules: { minTeamSize: 2 } });
  const { team } = await teamAdminService.revertFinalize({ teamId: TEAM });
  assert.equal(team.status, 'QUALIFIED');
  assert.equal(team.finalizedAt, null);
  assert.equal(team.adminOverride, false);
  assert.equal(state.status, 'QUALIFIED');
});

test('reverting a finalized team that no longer meets the rules lands on FORMING', async () => {
  setup({ memberCount: 1, rules: { minTeamSize: 2 } });
  const { team } = await teamAdminService.revertFinalize({ teamId: TEAM });
  assert.equal(team.status, 'FORMING');
  assert.equal(team.finalizedAt, null);
  assert.equal(team.adminOverride, false);
});

test('revert clears finalizedAt and adminOverride even on a team force-finalized with unmet rules', async () => {
  setup({ memberCount: 1, rules: { minTeamSize: 5 }, adminOverride: true });
  const { team } = await teamAdminService.revertFinalize({ teamId: TEAM });
  assert.equal(team.finalizedAt, null);
  assert.equal(team.adminOverride, false);
  assert.equal(team.status, 'FORMING');
});

test('a team that was never finalized cannot be reverted', async () => {
  for (const status of ['FORMING', 'QUALIFIED', 'DISQUALIFIED']) {
    setup({ status });
    await assert.rejects(
      teamAdminService.revertFinalize({ teamId: TEAM }),
      (err) => err.status === 409,
      `expected 409 for status=${status}`,
    );
    assert.equal(prisma.team.update.mock.callCount(), 0, `no write for status=${status}`);
  }
});

test('an unknown team raises 404', async () => {
  prisma.team = { findUnique: mock.fn(async () => null), update: mock.fn() };
  await assert.rejects(teamAdminService.revertFinalize({ teamId: TEAM }), (err) => err.status === 404);
});

test('the leaderboard is reranked after a successful revert', async () => {
  setup({ memberCount: 3, rules: { minTeamSize: 2 } });
  await teamAdminService.revertFinalize({ teamId: TEAM });
  assert.ok(prisma.$executeRawUnsafe.mock.callCount() >= 1, 'expected a rerank SQL statement');
});

test('a team that has already been scored cannot be reverted', async () => {
  setup({ evaluations: [{ id: 'ceval00000000000000000a', teamId: TEAM, round: 'R1' }] });
  await assert.rejects(
    teamAdminService.revertFinalize({ teamId: TEAM }),
    (err) => err.status === 409,
  );
  assert.equal(prisma.team.update.mock.callCount(), 0, 'no write when scores already exist');
});

test('reverting removes the team\'s (unscored) jury assignments', async () => {
  setup({ memberCount: 3, rules: { minTeamSize: 2 }, juryAssignments: 2 });
  const { juryAssignmentsRemoved } = await teamAdminService.revertFinalize({ teamId: TEAM });
  assert.equal(prisma.juryAssignment.deleteMany.mock.callCount(), 1);
  assert.deepEqual(prisma.juryAssignment.deleteMany.mock.calls[0].arguments[0], { where: { teamId: TEAM } });
  assert.equal(juryAssignmentsRemoved, 2);
});

test('a scored team keeps its jury assignments', async () => {
  setup({ evaluations: [{ id: 'ceval00000000000000000a' }], juryAssignments: 1 });
  await assert.rejects(teamAdminService.revertFinalize({ teamId: TEAM }), (err) => err.status === 409);
  assert.equal(prisma.juryAssignment.deleteMany.mock.callCount(), 0);
});
