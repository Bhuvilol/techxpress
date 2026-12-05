import { test, beforeEach, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomBytes, sign as cryptoSign, constants as cryptoConstants } from 'node:crypto';

const src = (path) => new URL(`../../src/${path}`, import.meta.url).href;

// Mutable test env & mocked Prisma store (no external deps needed).
const testEnv = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'error',
  ACCESS_TOKEN_SECRET: 'test-secret-key-at-least-32-chars-long!!',
  VOTE_FINGERPRINT_SALT: 'test-fingerprint-salt-16chars',
  VOTE_REQUIRE_ATTESTATION: false,
  VOTE_LOW_ENTROPY_LIMIT: 5,
  VOTE_TURNSTILE_SECRET: undefined,
  VOTE_PAT_ISSUER_KEY: undefined,
  VOTE_WEBAUTHN_RP_ID: 'soatechxpress.in',
  APP_URL: 'https://soatechxpress.in',
};

let rulesOpen = true;
const dbTeams = [
  { id: 'team-1', name: 'Alpha Express', publicId: 'TXT-0001-0001', status: 'FINALIZED', voteEligible: true },
  { id: 'team-2', name: 'Beta Rail', publicId: 'TXT-0002-0002', status: 'FINALIZED', voteEligible: true },
];
const dbVotes = new Map(); // voterHash -> { id, voterHash, teamId }

const prismaMock = {
  hackathonRules: {
    findUnique: mock.fn(async () => ({ votingOpen: rulesOpen })),
  },
  team: {
    findMany: mock.fn(async () => dbTeams.map(({ id, name, publicId }) => ({ id, name, publicId }))),
    findFirst: mock.fn(async ({ where }) => dbTeams.find((t) => t.id === where.id && t.voteEligible && t.status === 'FINALIZED') ?? null),
    count: mock.fn(async () => dbTeams.length),
  },
  vote: {
    findUnique: mock.fn(async ({ where }) => dbVotes.get(where.voterHash) ?? null),
    create: mock.fn(async ({ data }) => {
      if (dbVotes.has(data.voterHash)) {
        const err = new Error('Unique constraint failed');
        err.code = 'P2002';
        throw err;
      }
      const row = { id: `vote-${dbVotes.size + 1}`, ...data };
      dbVotes.set(data.voterHash, row);
      return row;
    }),
  },
};

mock.module(src('config/env.js'), {
  namedExports: { env: testEnv, isProd: false, isDev: false },
});
mock.module(src('config/db.js'), {
  namedExports: { prisma: prismaMock },
});

const { voteService } = await import('../../src/services/vote.service.js');
const { deviceTrustService, canonicalize, scoreSignalEntropy } = await import('../../src/services/deviceTrust.service.js');
const voteController = await import('../../src/controllers/vote.controller.js');

const sha256Hex = (str) => createHash('sha256').update(str).digest('hex');

const makeSignals = (overrides = {}) => ({
  webgl: {
    vendor: 'Google Inc. (NVIDIA)',
    renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Laptop GPU Direct3D11)',
    version: 'WebGL 1.0',
    slVersion: 'WebGL GLSL ES 1.0',
    maxTex: 16384,
    extCount: 28,
  },
  screen: { w: 1920, h: 1080, aw: 1920, ah: 1040, cd: 24, pd: 24, dpr: 1.25 },
  fonts: 'ab12cd34ef567890abcd',
  audio: '124.043475',
  canvas: '9f8e7d6c5b4a3210fedcba98',
  battery: { supported: true },
  tz: { name: 'Asia/Calcutta', offset: -330 },
  hw: { cores: 16, memory: 8, touch: 0, platform: 'Win32', lang: 'en-US', langs: 'en-US,en', pdf: true },
  auto: { webdriver: false },
  ...overrides,
});

const makeDeviceHeaders = (signals, extra = {}) => {
  const canonical = canonicalize(signals);
  return {
    'x-device-fingerprint': sha256Hex(canonical),
    'x-device-signals': Buffer.from(canonical, 'utf8').toString('base64url'),
    'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0',
    'sec-ch-ua-platform': '"Windows"',
    'accept-language': 'en-US,en;q=0.9',
    ...extra,
  };
};

beforeEach(() => {
  rulesOpen = true;
  dbVotes.clear();
  deviceTrustService._resetForTest();
  testEnv.VOTE_REQUIRE_ATTESTATION = false;
  testEnv.VOTE_LOW_ENTROPY_LIMIT = 5;
  testEnv.VOTE_PAT_ISSUER_KEY = undefined;
  testEnv.VOTE_TURNSTILE_SECRET = undefined;
  testEnv.VOTE_WEBAUTHN_RP_ID = 'soatechxpress.in';
});

test('preserves existing pushed votes and backward-compatible X-Voter-Id flow', async () => {
  // Simulate a vote pushed before fingerprinting existed.
  const legacyVoterId = '11111111-1111-4111-8111-111111111111';
  dbVotes.set(sha256Hex(legacyVoterId), {
    id: 'legacy-1',
    voterHash: sha256Hex(legacyVoterId),
    teamId: 'team-1',
  });

  const state = await voteService.getForVoter(legacyVoterId, {});
  assert.equal(state.open, true);
  assert.equal(state.teams.length, 2);
  assert.equal(state.votedTeamId, 'team-1');

  // Re-voting with the legacy voterId is still blocked without touching existing vote.
  await assert.rejects(
    () => voteService.cast(legacyVoterId, 'team-2', { headers: {} }),
    { status: 409, message: 'You have already voted from this browser' },
  );
  assert.equal(dbVotes.size, 1);
  assert.equal(dbVotes.get(sha256Hex(legacyVoterId)).teamId, 'team-1');
});

test('high-entropy browser & hardware fingerprint blocks re-voting after localStorage reset', async () => {
  const voter1 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const voter2 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const headers = makeDeviceHeaders(makeSignals());

  const res = await voteService.cast(voter1, 'team-1', { headers, remoteIp: '10.0.0.1' });
  assert.deepEqual(res, { teamId: 'team-1' });
  assert.equal(dbVotes.size, 1);

  // Even with a fresh X-Voter-Id (simulating cleared localStorage), GET reflects the recorded vote.
  const viewAfterWipe = await voteService.getForVoter(voter2, headers);
  assert.equal(viewAfterWipe.votedTeamId, 'team-1');

  // Attempting to cast a second vote with a new X-Voter-Id from the same device is rejected.
  await assert.rejects(
    () => voteService.cast(voter2, 'team-2', { headers, remoteIp: '10.0.0.1' }),
    { status: 409, message: 'A vote has already been cast from this device' },
  );
  // Existing pushed votes count remains exactly 1.
  assert.equal(dbVotes.size, 1);
});

test('low-entropy standardized mobile devices (e.g. identical iPhones) are not false-blocked up to threshold', async () => {
  const iphoneSignals = makeSignals({
    webgl: { vendor: 'Apple Inc.', renderer: 'Apple GPU', version: 'WebGL 1.0', slVersion: '1.0', maxTex: 4096, extCount: 15 },
    fonts: '',
    audio: '0',
    canvas: null,
    battery: { supported: false },
    hw: { cores: 0, memory: 0, touch: 5, platform: 'iPhone', lang: 'en-IN', langs: 'en-IN', pdf: false },
  });
  assert.ok(scoreSignalEntropy(iphoneSignals) < 7);

  const headers = makeDeviceHeaders(iphoneSignals, {
    'user-agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15',
    'sec-ch-ua-platform': '',
  });

  testEnv.VOTE_LOW_ENTROPY_LIMIT = 3;
  for (let i = 1; i <= 3; i += 1) {
    await voteService.cast(`cccccccc-cccc-4ccc-8ccc-00000000000${i}`, 'team-2', { headers });
  }
  assert.equal(dbVotes.size, 3);

  await assert.rejects(
    () => voteService.cast('cccccccc-cccc-4ccc-8ccc-000000000004', 'team-2', { headers }),
    { status: 409 },
  );
});

test('rejects tampered fingerprint hash, webdriver bots, and spoofed platform hints', async () => {
  const voter = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
  const signals = makeSignals();
  const validHeaders = makeDeviceHeaders(signals);

  // Tampered hash vs signals
  await assert.rejects(
    () => voteService.cast(voter, 'team-1', { headers: { ...validHeaders, 'x-device-fingerprint': '0'.repeat(64) } }),
    { status: 400, message: 'Device fingerprint mismatch' },
  );

  // Automated webdriver flag
  const botHeaders = makeDeviceHeaders(makeSignals({ auto: { webdriver: true } }));
  await assert.rejects(
    () => voteService.cast(voter, 'team-1', { headers: botHeaders }),
    { status: 403 },
  );

  // Platform spoofing (Sec-CH-UA says Windows, navigator.platform says iPhone)
  const spoofHeaders = makeDeviceHeaders(
    makeSignals({ hw: { cores: 6, memory: 4, touch: 5, platform: 'iPhone', lang: 'en-US', langs: 'en-US', pdf: false } }),
    { 'sec-ch-ua-platform': '"Windows"' },
  );
  await assert.rejects(
    () => voteService.cast(voter, 'team-1', { headers: spoofHeaders }),
    { status: 403 },
  );

  assert.equal(dbVotes.size, 0);
});

test('failed votes (voting closed) do not burn device fingerprint slots', async () => {
  const voter = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
  const headers = makeDeviceHeaders(makeSignals());

  rulesOpen = false;
  await assert.rejects(() => voteService.cast(voter, 'team-1', { headers }), { status: 403 });

  rulesOpen = true;
  const res = await voteService.cast(voter, 'team-1', { headers });
  assert.deepEqual(res, { teamId: 'team-1' });
});

test('verifies WebAuthn hardware assertion and blocks replay', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const spkiB64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64url');

  const { challenge } = deviceTrustService.issueChallenge();
  const rpIdHash = createHash('sha256').update('soatechxpress.in').digest();
  const flags = Buffer.from([0x05]); // UP (0x01) + UV (0x04)
  const counter = Buffer.from([0, 0, 0, 1]);
  const authenticatorData = Buffer.concat([rpIdHash, flags, counter]);
  const clientDataJSON = Buffer.from(JSON.stringify({
    type: 'webauthn.get',
    challenge: Buffer.from(challenge, 'utf8').toString('base64url'),
    origin: 'https://soatechxpress.in',
  }));
  const signedData = Buffer.concat([authenticatorData, createHash('sha256').update(clientDataJSON).digest()]);
  const signature = cryptoSign('sha256', signedData, privateKey);

  const attestationHeader = Buffer.from(JSON.stringify({
    type: 'webauthn',
    credentialId: 'hw-cred-001',
    authenticatorData: authenticatorData.toString('base64url'),
    clientDataJSON: clientDataJSON.toString('base64url'),
    signature: signature.toString('base64url'),
    publicKeySpki: spkiB64,
  })).toString('base64url');

  testEnv.VOTE_REQUIRE_ATTESTATION = true;

  // Missing attestation rejected when strict mode is enabled
  await assert.rejects(
    () => voteService.cast('ffffffff-ffff-4fff-8fff-000000000001', 'team-1', { headers: {} }),
    { status: 401 },
  );

  // Valid WebAuthn assertion succeeds
  await voteService.cast('ffffffff-ffff-4fff-8fff-000000000001', 'team-1', {
    headers: { 'x-device-attestation': attestationHeader },
  });
  assert.equal(dbVotes.size, 1);

  // Replaying same WebAuthn assertion with a different voterId is rejected
  await assert.rejects(
    () => voteService.cast('ffffffff-ffff-4fff-8fff-000000000002', 'team-2', {
      headers: { 'x-device-attestation': attestationHeader },
    }),
    { status: 409 },
  );
});

test('verifies RFC 9576 Private Access Token (RSA-PSS) and blocks replay', async () => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  testEnv.VOTE_PAT_ISSUER_KEY = publicKey.export({ type: 'spki', format: 'pem' });
  testEnv.VOTE_REQUIRE_ATTESTATION = true;

  const tokenType = Buffer.from([0x00, 0x02]);
  const nonce = randomBytes(32);
  const context = randomBytes(32);
  const keyId = randomBytes(32);
  const tokenInput = Buffer.concat([tokenType, nonce, context, keyId]);
  const authenticator = cryptoSign(
    'sha384',
    tokenInput,
    { key: privateKey, padding: cryptoConstants.RSA_PKCS1_PSS_PADDING, saltLength: 48 },
  );
  const pat = Buffer.concat([tokenInput, authenticator]).toString('base64url');

  await voteService.cast('99999999-9999-4999-8999-000000000001', 'team-2', {
    headers: { authorization: `PrivateToken token="${pat}"` },
  });
  assert.equal(dbVotes.size, 1);

  // Replaying the same PAT nonce is rejected
  await assert.rejects(
    () => voteService.cast('99999999-9999-4999-8999-000000000002', 'team-1', {
      headers: { authorization: `PrivateToken token="${pat}"` },
    }),
    { status: 409 },
  );

  // Corrupted signature is rejected
  const badPat = Buffer.concat([tokenInput, randomBytes(authenticator.length)]).toString('base64url');
  await assert.rejects(
    () => voteService.cast('99999999-9999-4999-8999-000000000003', 'team-1', {
      headers: { authorization: `PrivateToken token="${badPat}"` },
    }),
    { status: 401 },
  );
});

test('controller sets Accept-CH + no-store and preserves response shapes', async () => {
  const resHeaders = {};
  let jsonBody;
  let statusCode = 200;
  const mockRes = {
    set: (k, v) => { resHeaders[k] = v; },
    status: (c) => { statusCode = c; return mockRes; },
    json: (b) => { jsonBody = b; },
  };

  await voteController.getForVoter({ get: () => null, headers: {} }, mockRes);
  assert.equal(statusCode, 200);
  assert.ok(resHeaders['Accept-CH'].includes('Sec-CH-UA-Platform'));
  assert.equal(resHeaders['Cache-Control'], 'no-store');
  assert.deepEqual(Object.keys(jsonBody).sort(), ['open', 'teams', 'votedTeamId']);

  await voteController.getAttestationChallenge({}, mockRes);
  assert.ok(jsonBody.challenge);
  assert.ok(jsonBody.expiresAt);
});

test('performance: 1000 device fingerprint checks complete well under 250ms', async () => {
  const headers = makeDeviceHeaders(makeSignals());
  const start = performance.now();
  for (let i = 0; i < 1000; i += 1) {
    await deviceTrustService.verifyBeforeCast({ headers, remoteIp: '10.0.0.1' });
  }
  const elapsedMs = performance.now() - start;
  assert.ok(elapsedMs < 250, `Expected <250ms for 1000 checks, got ${elapsedMs.toFixed(2)}ms`);
});

test('client collector headers round-trip cleanly into backend parseClientDevice', async () => {
  const prevWin = globalThis.window;
  const prevDoc = globalThis.document;
  const prevNav = globalThis.navigator;
  try {
    globalThis.window = {
      screen: { width: 1440, height: 900, availWidth: 1440, availHeight: 860, colorDepth: 24, pixelDepth: 24 },
      devicePixelRatio: 2,
    };
    globalThis.document = {
      createElement: () => ({
        getContext: (kind) => (kind === '2d'
          ? {
              textBaseline: '', font: '', fillStyle: '', strokeStyle: '',
              fillRect: () => {}, fillText: () => {}, beginPath: () => {}, arc: () => {}, stroke: () => {},
              measureText: (txt) => ({ width: txt.length * 8 }),
            }
          : {
              VENDOR: 1, RENDERER: 2, VERSION: 3, SHADING_LANGUAGE_VERSION: 4, MAX_TEXTURE_SIZE: 5,
              UNMASKED_VENDOR_WEBGL: 10, UNMASKED_RENDERER_WEBGL: 11,
              getExtension: () => ({ UNMASKED_VENDOR_WEBGL: 10, UNMASKED_RENDERER_WEBGL: 11 }),
              getParameter: (p) => (p === 10 ? 'Google Inc.' : p === 11 ? 'ANGLE (Apple M2)' : p === 5 ? 16384 : 'WebGL'),
              getSupportedExtensions: () => ['a', 'b'],
            }),
        toDataURL: () => 'data:image/png;base64,AAAA',
      }),
    };
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        hardwareConcurrency: 8,
        deviceMemory: 8,
        maxTouchPoints: 0,
        platform: 'MacIntel',
        language: 'en-US',
        languages: ['en-US'],
        pdfViewerEnabled: true,
        webdriver: false,
      },
    });

    const { getDeviceHeaders } = await import('../../../../apps/portal/src/lib/deviceFingerprint.js');
    const clientHeaders = await getDeviceHeaders();
    assert.match(clientHeaders['X-Device-Fingerprint'], /^[a-f0-9]{64}$/);
    assert.ok(clientHeaders['X-Device-Signals']);

    const parsed = (await import('../../src/services/deviceTrust.service.js')).parseClientDevice({
      'x-device-fingerprint': clientHeaders['X-Device-Fingerprint'],
      'x-device-signals': clientHeaders['X-Device-Signals'],
    });
    assert.equal(parsed.hasClientFingerprint, true);
    assert.ok(parsed.deviceHash);
  } finally {
    globalThis.window = prevWin;
    globalThis.document = prevDoc;
    if (prevNav !== undefined) {
      Object.defineProperty(globalThis, 'navigator', { configurable: true, value: prevNav });
    }
  }
});
