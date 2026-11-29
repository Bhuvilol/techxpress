import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { install, prisma, reset } from '../registration/helpers.js';

install();
const { teamService } = await import('../../src/services/team.service.js');

const TEAM = 'cteam0000000000000000000a';
const LEADER = 'cuser0000000000000000000a';
const PS = 'cps000000000000000000000a';

beforeEach(() => reset());

const setup = ({ status = 'QUALIFIED', psId = null, memberCount = 3 } = {}) => {
  const state = {
    id: TEAM, name: 'Alpha', leaderId: LEADER, status, psId, adminOverride: false,
    memberCount, femaleCount: 0, domainExpertCount: 0, domainId: 'cdomain00000000000000000a', domain: { name: 'Health' },
  };
  prisma.team = {
    findUnique: mock.fn(async () => ({ ...state })),
    update: mock.fn(async ({ data }) => { Object.assign(state, data); return { ...state }; }),
  };
  prisma.hackathonRules = {
    findUnique: mock.fn(async () => ({
      id: 'rules', teamLockdown: false, minTeamSize: 1, maxTeamSize: 6, minFemaleMembers: 0, minDomainExperts: 0,
    })),
  };
  prisma.membershipChangeRequest = { findFirst: mock.fn(async () => null) };
  prisma.teamMember = { findMany: mock.fn(async () => []) };
  prisma.teamInvite = { updateMany: mock.fn(async () => ({ count: 0 })) };
  prisma.joinRequest = { updateMany: mock.fn(async () => ({ count: 0 })) };
  prisma.problemStatement = { findUnique: mock.fn(async () => ({ id: PS, domainId: 'cdomain00000000000000000a' })) };
  return state;
};

test('a qualified team without a problem statement cannot finalize', async () => {
  const state = setup({ psId: null });
  await assert.rejects(
    teamService.finalize({ teamId: TEAM, actorId: LEADER }),
    (err) => err.status === 409 && /problem statement/i.test(err.message),
  );
  assert.equal(state.status, 'QUALIFIED');
  assert.equal(prisma.team.update.mock.callCount(), 0);
});

test('a qualified team with a problem statement can finalize', async () => {
  const state = setup({ psId: PS });
  await teamService.finalize({ teamId: TEAM, actorId: LEADER });
  assert.equal(state.status, 'FINALIZED');
});

test('a qualified team can still choose its problem statement', async () => {
  const state = setup({ status: 'QUALIFIED', psId: null });
  await teamService.changeProblemStatement({ teamId: TEAM, actorId: LEADER, psId: PS });
  assert.equal(state.psId, PS);
  assert.equal(state.status, 'QUALIFIED');
});

test('a finalized team cannot change its problem statement', async () => {
  setup({ status: 'FINALIZED', psId: PS });
  await assert.rejects(
    teamService.changeProblemStatement({ teamId: TEAM, actorId: LEADER, psId: null }),
    (err) => err.status === 409,
  );
});

// ── admin paths ───────────────────────────────────────────────────────────

const { teamAdminService } = await import('../../src/services/teamAdmin.service.js');

test('admin force-finalize is refused for a team without a problem statement', async () => {
  const state = setup({ status: 'FORMING', psId: null });
  await assert.rejects(teamAdminService.forceFinalize({ teamId: TEAM }), (err) => err.status === 409);
  assert.equal(state.status, 'FORMING');
  assert.equal(prisma.team.update.mock.callCount(), 0);
});

test('admin force-finalize works once the team has a problem statement', async () => {
  const state = setup({ status: 'FORMING', psId: PS });
  await teamAdminService.forceFinalize({ teamId: TEAM });
  assert.equal(state.status, 'FINALIZED');
});

test('admin set-status cannot set FINALIZED without a problem statement', async () => {
  setup({ status: 'QUALIFIED', psId: null });
  prisma.$executeRawUnsafe = mock.fn(async () => 1);
  await assert.rejects(teamAdminService.setStatus({ teamId: TEAM, status: 'FINALIZED' }), (err) => err.status === 409);
  assert.equal(prisma.team.update.mock.callCount(), 0);
});

test('admin set-status to other statuses does not need a problem statement', async () => {
  const state = setup({ status: 'QUALIFIED', psId: null });
  prisma.$executeRawUnsafe = mock.fn(async () => 1);
  await teamAdminService.setStatus({ teamId: TEAM, status: 'FORMING' });
  assert.equal(state.status, 'FORMING');
});
