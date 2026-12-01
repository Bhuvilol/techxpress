import { roundControlService } from '../services/roundControl.service.js';
import { auditService } from '../services/audit.service.js';
import { leaderboardService } from '../services/leaderboard.service.js';
import { emitLeaderboardChanged } from '../realtime/emitter.js';

export const searchBonusTeams = async (req, res) => {
  const teams = await leaderboardService.searchBonusTeams(req.query.q);
  res.json({ teams });
};

export const setBonusScore = async (req, res) => {
  const { teamId, score } = req.body;
  const { bonusScore } = await leaderboardService.setBonusScore({ teamId, score });
  auditService.record({
    actorId: req.user.id,
    action: 'BONUS_SCORE_UPDATED',
    entityType: 'Team',
    entityId: teamId,
    details: { score: bonusScore },
  });
  emitLeaderboardChanged();
  res.json({ bonusScore });
};

export const get = async (_req, res) => {
  const control = await roundControlService.get();
  res.json({ control });
};

export const setRoundState = async (req, res) => {
  const control = await roundControlService.setRoundState({
    round: req.body.round,
    state: req.body.state,
    actorId: req.user.id,
  });

  auditService.record({
    actorId: req.user.id,
    action:  'ROUND_STATE_CHANGED',
    entityType: 'RoundControl',
    entityId: control.id,
    details: { round: req.body.round, state: req.body.state },
  });

  res.json({ control });
};
