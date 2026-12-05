import {
  createHash,
  createHmac,
  createPublicKey,
  constants as cryptoConstants,
  randomBytes,
  timingSafeEqual,
  verify as cryptoVerify,
} from 'node:crypto';
import { env } from '../config/env.js';
import { BadRequest, Conflict, Forbidden, Unauthorized } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

// ─────────────────────────────────────────────────────────────────────────────
// BROWSER & HARDWARE FINGERPRINTING + DEVICE ATTESTATION
//
// Design goals:
//   1. Zero DB schema changes and zero impact on existing pushed Vote rows.
//   2. O(1) in-memory verification (bounded Maps, matching userStatusCache.js)
//      and native node:crypto HMAC/SHA-256 so latency stays sub-millisecond.
//   3. Zero false-positive blocks on legitimate devices (identical stock
//      iPhones / lab PCs, or privacy browsers without client signals).
//   4. Progressive cryptographic Device Attestation (RFC 9576 Private Access
//      Tokens, WebAuthn hardware assertions, Cloudflare Turnstile).
// ─────────────────────────────────────────────────────────────────────────────

const FINGERPRINT_HEX_RE = /^[a-f0-9]{64}$/i;
const MAX_SIGNALS_B64_LEN = 4096;
const MAX_ATTESTATION_HEADER_LEN = 8192;
const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const HIGH_ENTROPY_THRESHOLD = 7;
const MAX_ENTRIES = 50_000;

// Bounded single-instance stores (matching rateLimit.js & userStatusCache.js).
const deviceVotes = new Map();       // deviceHash -> { teamId, count, highEntropy, firstAt, lastAt }
const usedAttestations = new Map();  // attestationHash -> { teamId, kind, at }
const usedChallenges = new Map();    // challengeNonce -> expiresAt

const pruneExpiredChallenges = (now) => {
  if (usedChallenges.size < 10_000) return;
  for (const [key, exp] of usedChallenges) {
    if (exp <= now) usedChallenges.delete(key);
  }
  if (usedChallenges.size >= MAX_ENTRIES) usedChallenges.clear();
};

const putBounded = (map, key, value) => {
  if (map.size >= MAX_ENTRIES && !map.has(key)) {
    // Evict oldest entry (Map preserves insertion order) to bound memory in O(1).
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
  map.set(key, value);
};

const getPepper = () => env.VOTE_FINGERPRINT_SALT ?? env.ACCESS_TOKEN_SECRET ?? 'vortex-vote-dev-salt';
const getLowEntropyLimit = () => env.VOTE_LOW_ENTROPY_LIMIT ?? 5;

const sha256Hex = (input) => createHash('sha256').update(input).digest('hex');
const hmacHex = (purpose, input) =>
  createHmac('sha256', getPepper()).update(`${purpose}:${input}`).digest('hex');

const base64UrlEncode = (buf) => Buffer.from(buf).toString('base64url');
const base64UrlDecode = (str) => Buffer.from(str, 'base64url');

// Deterministic JSON serialization matching the client collector so SHA-256
// verification succeeds regardless of property insertion order.
export const canonicalize = (value) => {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalize(value[k])}`).join(',')}}`;
};

const decodeSignalsHeader = (raw) => {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (trimmed.length > MAX_SIGNALS_B64_LEN) {
    throw BadRequest('Device signals header too large');
  }
  let jsonStr;
  try {
    jsonStr = trimmed.startsWith('{') ? trimmed : base64UrlDecode(trimmed).toString('utf8');
  } catch {
    throw BadRequest('Malformed device signals encoding');
  }
  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch {
    throw BadRequest('Malformed device signals JSON');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw BadRequest('Invalid device signals structure');
  }
  return parsed;
};

// Extract stable platform hints sent by browser / reverse proxy (never volatile IP).
const extractServerHints = (headers = {}) => {
  const get = (name) => {
    const v = headers[name] ?? headers[name.toLowerCase()];
    return typeof v === 'string' ? v.trim() : '';
  };
  const ua = get('user-agent');
  const chPlatform = get('sec-ch-ua-platform').replace(/"/g, '');
  const chModel = get('sec-ch-ua-model').replace(/"/g, '');
  const chArch = get('sec-ch-ua-arch').replace(/"/g, '');
  const chMobile = get('sec-ch-ua-mobile');
  const lang = get('accept-language').split(',')[0]?.trim().toLowerCase() ?? '';

  // Coarse UA family for cross-checking against client-reported platform.
  let uaOs = '';
  if (/iphone|ipad|ipod/i.test(ua)) uaOs = 'ios';
  else if (/android/i.test(ua)) uaOs = 'android';
  else if (/windows/i.test(ua)) uaOs = 'windows';
  else if (/mac os x|macintosh/i.test(ua)) uaOs = 'macos';
  else if (/linux/i.test(ua)) uaOs = 'linux';

  return { ua, uaOs, chPlatform, chModel, chArch, chMobile, lang };
};

// Score hardware/software signal uniqueness to distinguish unique desktop/Android
// fingerprints from uniform stock devices (e.g. identical iPhones on iOS Safari).
export const scoreSignalEntropy = (signals) => {
  if (!signals || typeof signals !== 'object') return 0;
  let score = 0;

  const renderer = String(signals.webgl?.renderer ?? '').trim();
  const vendor = String(signals.webgl?.vendor ?? '').trim();
  if (renderer || vendor) {
    const genericGpu = /^(apple gpu|webkit webgl|mesa|llvmpipe|swiftshader|basic render)$/i.test(renderer);
    score += genericGpu ? 1 : 3;
  }

  if (typeof signals.canvas === 'string' && signals.canvas.length >= 8) score += 2;
  if (typeof signals.audio === 'string' && signals.audio.length >= 4 && signals.audio !== '0') score += 2;
  if (typeof signals.fonts === 'string' && signals.fonts.length >= 4) score += 2;

  if (signals.screen?.w > 0 && signals.screen?.h > 0) score += 1;
  if (Number(signals.hw?.cores) > 0 || Number(signals.hw?.memory) > 0) score += 1;
  if (signals.tz?.name || Number.isFinite(signals.tz?.offset)) score += 1;

  return score;
};

// Detect obvious headless/spoofed browsers without penalizing privacy browsers.
const checkSignalIntegrity = (signals, hints) => {
  if (!signals) return;

  if (signals.auto?.webdriver === true) {
    throw Forbidden('Automated browsers are not permitted to vote');
  }

  if (signals.screen && (signals.screen.w === 0 || signals.screen.h === 0)) {
    throw Forbidden('Invalid display environment for voting');
  }

  // Flag gross platform spoofing: e.g. Sec-CH-UA-Platform claims Windows while
  // navigator.platform claims iPhone/MacIntel.
  const chPlat = hints.chPlatform.toLowerCase();
  const navPlat = String(signals.hw?.platform ?? '').toLowerCase();
  if (chPlat && navPlat) {
    const chWin = chPlat.includes('windows');
    const chMac = chPlat.includes('macos');
    const chAndroid = chPlat.includes('android');
    const navWin = navPlat.includes('win');
    const navMac = navPlat.includes('mac');
    const navIphone = navPlat.includes('iphone') || navPlat.includes('ipad');
    if ((chWin && (navMac || navIphone)) || (chMac && navWin) || (chAndroid && (navWin || navIphone))) {
      throw Forbidden('Inconsistent device environment detected');
    }
  }
};

// Build canonical stable signals object for server-side verification (excludes
// volatile battery percentage/charging state so unplugging never drifts hash).
const extractStableSignals = (signals) => ({
  webgl: signals.webgl ?? null,
  screen: signals.screen ?? null,
  fonts: signals.fonts ?? null,
  audio: signals.audio ?? null,
  canvas: signals.canvas ?? null,
  battery: signals.battery ? { supported: Boolean(signals.battery.supported) } : null,
  tz: signals.tz ?? null,
  hw: signals.hw ?? null,
});

export const parseClientDevice = (headers = {}) => {
  const get = (name) => headers[name] ?? headers[name.toLowerCase()];
  const rawFp = get('x-device-fingerprint');
  const rawSignals = get('x-device-signals');

  let clientFp = null;
  if (rawFp !== undefined && rawFp !== null && String(rawFp).trim() !== '') {
    const trimmed = String(rawFp).trim().toLowerCase();
    if (!FINGERPRINT_HEX_RE.test(trimmed)) {
      throw BadRequest('Invalid device fingerprint format');
    }
    clientFp = trimmed;
  }

  const signals = decodeSignalsHeader(rawSignals);
  const hints = extractServerHints(headers);

  if (signals) {
    const canonicalJson = canonicalize(signals);
    const expectedHash = sha256Hex(canonicalJson);
    if (clientFp && clientFp !== expectedHash) {
      throw BadRequest('Device fingerprint mismatch');
    }
    clientFp = clientFp ?? expectedHash;
    checkSignalIntegrity(signals, hints);
  }

  if (!clientFp) {
    return {
      hasClientFingerprint: false,
      deviceHash: null,
      entropyScore: 0,
      highEntropy: false,
      hints,
    };
  }

  // Re-hash using stable signal canonicalization when signals are present so
  // battery level fluctuation never breaks deduplication, peppered server-side.
  const stableCore = signals ? sha256Hex(canonicalize(extractStableSignals(signals))) : clientFp;
  const platformKey = [hints.chPlatform || hints.uaOs, hints.chArch, hints.lang].join('|');
  const deviceHash = hmacHex('device', `${stableCore}|${platformKey}`);
  const entropyScore = signals ? scoreSignalEntropy(signals) : HIGH_ENTROPY_THRESHOLD;

  return {
    hasClientFingerprint: true,
    deviceHash,
    entropyScore,
    highEntropy: entropyScore >= HIGH_ENTROPY_THRESHOLD,
    hints,
  };
};

// ─────────────────────────────────────────────────────────────────────────────
// DEVICE ATTESTATION (Private Access Tokens / WebAuthn / Cloudflare Turnstile)
// ─────────────────────────────────────────────────────────────────────────────

export const issueAttestationChallenge = () => {
  const issuedAt = Date.now();
  const nonce = base64UrlEncode(randomBytes(24));
  const payload = `${nonce}.${issuedAt}`;
  const sig = hmacHex('challenge', payload).slice(0, 32);
  return {
    challenge: `${payload}.${sig}`,
    expiresAt: new Date(issuedAt + CHALLENGE_TTL_MS).toISOString(),
    rpId: env.VOTE_WEBAUTHN_RP_ID ?? null,
  };
};

export const verifyChallengeToken = (challenge) => {
  if (typeof challenge !== 'string') throw BadRequest('Invalid attestation challenge');
  const parts = challenge.split('.');
  if (parts.length !== 3) throw BadRequest('Malformed attestation challenge');

  const [nonce, issuedStr, sig] = parts;
  const issuedAt = Number(issuedStr);
  if (!nonce || !Number.isFinite(issuedAt)) throw BadRequest('Malformed attestation challenge');

  const now = Date.now();
  if (now - issuedAt > CHALLENGE_TTL_MS || issuedAt - now > 30_000) {
    throw Unauthorized('Attestation challenge expired');
  }

  const expectedSig = hmacHex('challenge', `${nonce}.${issuedStr}`).slice(0, 32);
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw Unauthorized('Invalid attestation challenge signature');
  }

  pruneExpiredChallenges(now);
  if (usedChallenges.has(nonce)) {
    throw Conflict('Attestation challenge already used');
  }

  return { nonce, expiresAt: issuedAt + CHALLENGE_TTL_MS };
};

// Verify WebAuthn assertion (ES256 / RS256 / Ed25519) using native node:crypto.
const verifyWebAuthnAssertion = (attestation, headers) => {
  const { credentialId, authenticatorData, clientDataJSON, signature, publicKeySpki } = attestation;
  if (!credentialId || !authenticatorData || !clientDataJSON || !signature || !publicKeySpki) {
    throw BadRequest('Incomplete WebAuthn attestation payload');
  }

  const clientDataBuf = base64UrlDecode(clientDataJSON);
  let clientData;
  try {
    clientData = JSON.parse(clientDataBuf.toString('utf8'));
  } catch {
    throw BadRequest('Malformed WebAuthn clientDataJSON');
  }

  if (clientData.type !== 'webauthn.get') {
    throw Unauthorized('Invalid WebAuthn ceremony type');
  }

  const rawChallenge = typeof clientData.challenge === 'string' && clientData.challenge.includes('.')
    ? clientData.challenge
    : base64UrlDecode(String(clientData.challenge ?? '')).toString('utf8');
  const { nonce, expiresAt } = verifyChallengeToken(rawChallenge);

  if (env.APP_URL && clientData.origin) {
    const allowedOrigin = new URL(env.APP_URL).origin;
    if (clientData.origin !== allowedOrigin) {
      throw Unauthorized('WebAuthn origin mismatch');
    }
  } else if (headers.origin && clientData.origin && clientData.origin !== headers.origin) {
    throw Unauthorized('WebAuthn origin mismatch');
  }

  const authDataBuf = base64UrlDecode(authenticatorData);
  if (authDataBuf.length < 37) {
    throw BadRequest('Malformed WebAuthn authenticatorData');
  }

  if (env.VOTE_WEBAUTHN_RP_ID) {
    const expectedRpHash = createHash('sha256').update(env.VOTE_WEBAUTHN_RP_ID).digest();
    if (!timingSafeEqual(authDataBuf.subarray(0, 32), expectedRpHash)) {
      throw Unauthorized('WebAuthn RP ID mismatch');
    }
  }

  const flags = authDataBuf[32];
  const userPresent = Boolean(flags & 0x01);
  if (!userPresent) {
    throw Unauthorized('WebAuthn user presence flag missing');
  }

  const clientDataHash = createHash('sha256').update(clientDataBuf).digest();
  const signedBytes = Buffer.concat([authDataBuf, clientDataHash]);
  const sigBuf = base64UrlDecode(signature);

  let keyObj;
  try {
    keyObj = createPublicKey({
      key: base64UrlDecode(publicKeySpki),
      format: 'der',
      type: 'spki',
    });
  } catch {
    throw BadRequest('Invalid WebAuthn public key');
  }

  const keyType = keyObj.asymmetricKeyType;
  const alg = keyType === 'ed25519' ? null : 'sha256';
  const ok = cryptoVerify(alg, signedBytes, keyObj, sigBuf);
  if (!ok) {
    throw Unauthorized('Invalid WebAuthn device signature');
  }

  return {
    kind: 'webauthn',
    attestationHash: hmacHex('webauthn', String(credentialId)),
    challengeNonce: nonce,
    challengeExpiresAt: expiresAt,
  };
};

// Parse and verify RFC 9576 Private Access Token (type 0x0002 RSA-PSS blind sig).
const verifyPrivateAccessToken = (tokenB64) => {
  let raw;
  try {
    raw = base64UrlDecode(tokenB64);
  } catch {
    throw BadRequest('Malformed Private Access Token');
  }
  // Minimum RFC 9576 token: 2 (token_type) + 32 (nonce) + 32 (context) + 32 (token_key_id) + 1 (sig)
  if (raw.length < 99) {
    throw BadRequest('Invalid Private Access Token length');
  }

  const tokenType = raw.readUInt16BE(0);
  const nonce = raw.subarray(2, 34);
  const tokenInput = raw.subarray(0, 98);
  const authenticator = raw.subarray(98);

  if (env.VOTE_PAT_ISSUER_KEY) {
    if (tokenType !== 0x0002) {
      throw Unauthorized('Unsupported Private Access Token type');
    }
    let keyObj;
    try {
      keyObj = createPublicKey(env.VOTE_PAT_ISSUER_KEY);
    } catch {
      throw new Error('Invalid VOTE_PAT_ISSUER_KEY configuration');
    }
    const ok = cryptoVerify(
      'sha384',
      tokenInput,
      {
        key: keyObj,
        padding: cryptoConstants.RSA_PKCS1_PSS_PADDING,
        saltLength: 48,
      },
      authenticator,
    );
    if (!ok) {
      throw Unauthorized('Invalid Private Access Token signature');
    }
  }

  return {
    kind: 'pat',
    attestationHash: hmacHex('pat', nonce.toString('hex')),
  };
};

const verifyTurnstileToken = async (token, remoteIp) => {
  if (!env.VOTE_TURNSTILE_SECRET) {
    return { kind: 'turnstile', attestationHash: hmacHex('turnstile', token) };
  }
  const body = new URLSearchParams({ secret: env.VOTE_TURNSTILE_SECRET, response: token });
  if (remoteIp) body.set('remoteip', remoteIp);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body,
    signal: AbortSignal.timeout(3000),
  });
  const data = await res.json();
  if (!data?.success) {
    throw Unauthorized('Device attestation challenge failed');
  }
  return {
    kind: 'turnstile',
    attestationHash: hmacHex('turnstile', token),
  };
};

const parseAuthorizationPat = (authHeader) => {
  if (typeof authHeader !== 'string') return null;
  const match = /^PrivateToken\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return null;
  const tokenMatch = /token\s*=\s*"?([A-Za-z0-9_-]+)"?/i.exec(match[1]);
  return tokenMatch ? tokenMatch[1] : null;
};

export const verifyAttestation = async (headers = {}, remoteIp) => {
  const get = (name) => headers[name] ?? headers[name.toLowerCase()];

  const patHeaderToken = parseAuthorizationPat(get('authorization')) ?? get('x-private-token');
  const turnstileHeader = get('cf-turnstile-response');
  const rawAttestation = get('x-device-attestation');

  if (rawAttestation && String(rawAttestation).length > MAX_ATTESTATION_HEADER_LEN) {
    throw BadRequest('Device attestation header too large');
  }

  let verified = null;

  if (rawAttestation) {
    let parsed;
    try {
      const str = String(rawAttestation).trim();
      parsed = JSON.parse(str.startsWith('{') ? str : base64UrlDecode(str).toString('utf8'));
    } catch {
      throw BadRequest('Malformed device attestation payload');
    }
    if (parsed?.type === 'webauthn') {
      verified = verifyWebAuthnAssertion(parsed, headers);
    } else if (parsed?.type === 'pat' && parsed?.token) {
      verified = verifyPrivateAccessToken(parsed.token);
    } else if (parsed?.type === 'turnstile' && parsed?.token) {
      verified = await verifyTurnstileToken(parsed.token, remoteIp);
    } else {
      throw BadRequest('Unsupported device attestation type');
    }
  } else if (patHeaderToken) {
    verified = verifyPrivateAccessToken(String(patHeaderToken).trim());
  } else if (turnstileHeader) {
    verified = await verifyTurnstileToken(String(turnstileHeader).trim(), remoteIp);
  }

  if (verified) {
    if (usedAttestations.has(verified.attestationHash)) {
      throw Conflict('This device attestation has already been used to vote');
    }
    return verified;
  }

  if (env.VOTE_REQUIRE_ATTESTATION) {
    throw Unauthorized('Device attestation is required to vote');
  }

  return null;
};

// ─────────────────────────────────────────────────────────────────────────────
// PUBLIC SERVICE API
// ─────────────────────────────────────────────────────────────────────────────

export const deviceTrustService = {
  // Called on GET /api/vote: check whether a high-entropy device already voted
  // in this runtime (catches localStorage wipe without false-blocking identical
  // low-entropy mobile devices).
  getRecordedTeamForDevice(deviceInfo) {
    if (!deviceInfo?.deviceHash || !deviceInfo.highEntropy) return null;
    return deviceVotes.get(deviceInfo.deviceHash)?.teamId ?? null;
  },

  // Called before DB insert on POST /api/vote: rejects duplicate device votes
  // and verifies optional/required cryptographic device attestation.
  async verifyBeforeCast({ headers = {}, remoteIp } = {}) {
    const device = parseClientDevice(headers);

    if (device.deviceHash) {
      const existing = deviceVotes.get(device.deviceHash);
      if (existing) {
        const limit = device.highEntropy ? 1 : getLowEntropyLimit();
        if (existing.count >= limit) {
          logger.warn('vote_blocked_device_fingerprint', {
            entropyScore: device.entropyScore,
            highEntropy: device.highEntropy,
            count: existing.count,
          });
          throw Conflict('A vote has already been cast from this device');
        }
      }
    }

    const attestation = await verifyAttestation(headers, remoteIp);
    return { device, attestation };
  },

  // Called ONLY AFTER PostgreSQL Vote insert succeeds, so failed votes never
  // burn a device slot or attestation challenge.
  recordVote({ device, attestation }, teamId) {
    const now = Date.now();
    if (device?.deviceHash) {
      const existing = deviceVotes.get(device.deviceHash);
      putBounded(deviceVotes, device.deviceHash, {
        teamId,
        count: (existing?.count ?? 0) + 1,
        highEntropy: device.highEntropy,
        firstAt: existing?.firstAt ?? now,
        lastAt: now,
      });
    }

    if (attestation) {
      putBounded(usedAttestations, attestation.attestationHash, {
        teamId,
        kind: attestation.kind,
        at: now,
      });
      if (attestation.challengeNonce) {
        usedChallenges.set(attestation.challengeNonce, attestation.challengeExpiresAt);
      }
    }
  },

  issueChallenge: issueAttestationChallenge,

  // For tests: clear in-memory state between cases.
  _resetForTest() {
    deviceVotes.clear();
    usedAttestations.clear();
    usedChallenges.clear();
  },
};
