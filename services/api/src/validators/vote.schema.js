import { z } from 'zod';
import { MAX_VOTE_TEAMS } from '../services/vote.service.js';

const teamId = z.string().trim().min(1).max(64);

export const castVoteSchema = z.object({
  teamId,
});

export const setVoteEligibleSchema = z.object({
  teamIds: z.array(teamId).max(MAX_VOTE_TEAMS),
});

export const setVoteOpenSchema = z.object({
  open: z.boolean(),
});
