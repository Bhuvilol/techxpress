import { voteService } from '../services/vote.service.js';
import { deviceTrustService } from '../services/deviceTrust.service.js';

const CLIENT_HINTS =
  'Sec-CH-UA, Sec-CH-UA-Platform, Sec-CH-UA-Platform-Version, Sec-CH-UA-Model, Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Mobile';

// Public: the voter ID comes in the X-Voter-Id header (random, kept in the browser),
// alongside optional hardware/browser fingerprint & device attestation headers.
export const getForVoter = async (req, res) => {
  const raw = req.get('X-Voter-Id');
  const voterId = raw ? voteService.parseVoterId(raw) : null;
  res.set('Accept-CH', CLIENT_HINTS);
  res.set('Cache-Control', 'no-store');
  res.json(await voteService.getForVoter(voterId, req.headers));
};

export const getAttestationChallenge = async (_req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(deviceTrustService.issueChallenge());
};

export const cast = async (req, res) => {
  const voterId = voteService.parseVoterId(req.get('X-Voter-Id'));
  const result = await voteService.cast(voterId, req.body.teamId, {
    headers: req.headers,
    remoteIp: req.ip,
  });
  res.status(201).json(result);
};

export const getAdmin = async (_req, res) => {
  res.json(await voteService.getAdmin());
};

export const setEligible = async (req, res) => {
  const result = await voteService.setEligible(req.body.teamIds);
  res.json(result);
};

export const setOpen = async (req, res) => {
  const result = await voteService.setOpen(req.body.open);
  res.json(result);
};
