import { voteService } from '../services/vote.service.js';

// Public: the voter ID comes in the X-Voter-Id header (random, kept in the browser).
export const getForVoter = async (req, res) => {
  const raw = req.get('X-Voter-Id');
  const voterId = raw ? voteService.parseVoterId(raw) : null;
  res.json(await voteService.getForVoter(voterId));
};

export const cast = async (req, res) => {
  const voterId = voteService.parseVoterId(req.get('X-Voter-Id'));
  const result = await voteService.cast(voterId, req.body.teamId);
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
