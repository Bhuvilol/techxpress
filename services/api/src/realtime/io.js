import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { getUserStatus } from '../utils/userStatusCache.js';

// ─────────────────────────────────────────────────────────────────────────────
// Socket.IO singleton.
//
// Lifecycle:
//   - init(httpServer) is called once from index.js after app.listen so the
//     same HTTP server multiplexes Express + websockets.
//   - getIO() returns the live instance. Callers in services/controllers go
//     through realtime/emitter.js so they never touch the io object directly.
//
// Auth:
//   - Client passes JWT in handshake auth: io({ auth: { token } })
//   - We verify with ACCESS_TOKEN_SECRET, attach socket.data.user, then auto-
//     join `global` and `user:<id>`. Connections without a valid token are
//     rejected at handshake time. One exception: the train site's opening
//     show connects with auth { showtime: true } and no token. Those sockets
//     get no user and join only the public `showtime` room.
//
// Rooms:
//   showtime     — everyone, including anonymous visitors (train site opening)
//   global       — every authenticated socket
//   user:<id>    — that user's private inbox (invites, request decisions, ...)
//   team:<id>    — members of a single team (membership-change events)
//
// Team room joining is the client's responsibility (the client knows which
// team it's in via /api/teams/me); server provides a join handler that
// verifies membership before honoring the request.
// ─────────────────────────────────────────────────────────────────────────────

let io = null;

const verifyHandshake = async (socket, next) => {
  const token = socket.handshake.auth?.token;
  // Anonymous visitors (the train site) may connect only to the public
  // showtime room. They get no user, so no other handler applies to them.
  if (!token && socket.handshake.auth?.showtime === true) {
    socket.data.user = null;
    return next();
  }
  if (!token) return next(new Error('AUTH_REQUIRED'));
  let payload;
  try {
    payload = jwt.verify(token, env.ACCESS_TOKEN_SECRET);
  } catch (err) {
    return next(new Error(err.name === 'TokenExpiredError' ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'));
  }
  try {
    // Same rule as the HTTP middleware: revoked / deleted accounts can't connect.
    if ((await getUserStatus(payload.sub)) !== 'VERIFIED') return next(new Error('ACCOUNT_INACTIVE'));
  } catch (err) {
    logger.error('socket.status_check_failed', { err: err.message });
    return next(new Error('SERVER_ERROR'));
  }
  socket.data.user = { id: payload.sub, role: payload.role, email: payload.email };
  next();
};

const wireSocket = async (socket) => {
  const { user } = socket.data;

  socket.join('showtime');
  if (!user) {
    // Anonymous visitor: send the current show state, then nothing else.
    // Dynamic import avoids a cycle (service -> emitter -> io).
    try {
      const { showtimeService } = await import('../services/showtime.service.js');
      socket.emit('showtime:state', await showtimeService.getPublicState());
    } catch (err) {
      logger.error('socket.showtime_state_failed', { err: err.message });
    }
    return;
  }

  socket.join('global');
  socket.join(`user:${user.id}`);

  logger.debug('socket.connect', { socketId: socket.id, userId: user.id, role: user.role });

  // Client opts into a team room. We don't proactively look up the user's
  // team membership here — the client tells us, server verifies via callback
  // pattern so the client can react to a rejection.
  socket.on('team:join', async ({ teamId } = {}, ack) => {
    if (!teamId || typeof teamId !== 'string') {
      return ack?.({ ok: false, error: 'INVALID_TEAM_ID' });
    }
    // Lazy import to avoid circular: realtime → prisma → realtime.
    const { prisma } = await import('../config/db.js');
    const member = await prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId, userId: user.id } },
      select: { role: true },
    });
    if (!member) return ack?.({ ok: false, error: 'NOT_A_MEMBER' });
    socket.join(`team:${teamId}`);
    ack?.({ ok: true });
  });

  socket.on('team:leave', ({ teamId } = {}, ack) => {
    if (teamId) socket.leave(`team:${teamId}`);
    ack?.({ ok: true });
  });

  socket.on('disconnect', (reason) => {
    logger.debug('socket.disconnect', { socketId: socket.id, userId: user.id, reason });
  });
};

export const initIO = (httpServer) => {
  if (io) return io;
  io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN,
      credentials: true,
    },
    serveClient: false,
  });

  io.use(verifyHandshake);
  io.on('connection', wireSocket);

  logger.info('socket.io ready');
  return io;
};

export const getIO = () => {
  if (!io) throw new Error('Socket.IO not initialized');
  return io;
};

// Used by tests / shutdown.
export const closeIO = async () => {
  if (!io) return;
  await io.close();
  io = null;
};
