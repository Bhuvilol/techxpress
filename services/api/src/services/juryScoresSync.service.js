import { prisma } from '../config/db.js';
import { logger } from '../utils/logger.js';

const ROUND_TABS = {
  ROUND_1: 'Round 1',
  ROUND_2: 'Round 2',
  ROUND_3: 'Round 3',
};
const HEADERS = [
  'Team ID', 'Team', 'Jury member', 'Innovation', 'Complexity',
  'Presentation', 'Impact', 'Feasibility', 'Total / 50', 'Updated at (UTC)',
];
const TOKEN_URL = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

async function requestJson(url, options, operation, signal) {
  const response = await fetch(url, {
    ...options,
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    const reason = body.error?.status;
    throw new Error(`${operation} failed (HTTP ${response.status}${reason ? `, ${reason}` : ''})`);
  }
  return response.json();
}

function sheetRow(row) {
  return {
    values: row.map((value) => ({
      userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: value },
    })),
  };
}

export function startJuryScoresSync(spreadsheetId) {
  if (!spreadsheetId) return () => {};

  const spreadsheetUrl = `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`;
  const controller = new AbortController();
  const { signal } = controller;
  let timer;
  let accessToken;
  let tokenExpiresAt = 0;
  let lastSnapshot;

  async function sync() {
    let delay = 10_000;
    try {
      const evaluations = await prisma.evaluation.findMany({
        orderBy: { teamId: 'asc' },
        select: {
          teamId: true, round: true, innovation: true, complexity: true,
          presentation: true, impact: true, feasibility: true, total: true, updatedAt: true,
          team: { select: { name: true } },
          jury: { select: { fullName: true } },
        },
      });
      const rowsByRound = Object.fromEntries(Object.keys(ROUND_TABS).map((round) => [round, [HEADERS]]));
      for (const score of evaluations) {
        rowsByRound[score.round].push([
          score.teamId, score.team.name, score.jury.fullName, score.innovation, score.complexity,
          score.presentation, score.impact, score.feasibility, score.total, score.updatedAt.toISOString(),
        ]);
      }
      const snapshot = JSON.stringify(rowsByRound);
      if (snapshot === lastSnapshot) return;

      if (Date.now() >= tokenExpiresAt - 60_000) {
        const token = await requestJson(`${TOKEN_URL}?scopes=${encodeURIComponent(SHEETS_SCOPE)}`, {
          headers: { 'Metadata-Flavor': 'Google' },
        }, 'Cloud Run access token request', signal);
        accessToken = token.access_token;
        tokenExpiresAt = Date.now() + token.expires_in * 1000;
      }
      const headers = { Authorization: `Bearer ${accessToken}` };
      const spreadsheet = await requestJson(
        `${spreadsheetUrl}?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))`,
        { headers }, 'Jury spreadsheet lookup', signal,
      );
      const requests = [];
      for (const [round, title] of Object.entries(ROUND_TABS)) {
        const tab = spreadsheet.sheets?.find(({ properties }) => properties.title === title);
        if (!tab) throw new Error(`Missing jury scores tab: ${title}`);
        const { sheetId, gridProperties } = tab.properties;
        const rows = rowsByRound[round];
        const rowCount = Math.max(rows.length, gridProperties.rowCount);
        const columnCount = Math.max(HEADERS.length, gridProperties.columnCount);
        if (rowCount > gridProperties.rowCount || columnCount > gridProperties.columnCount) {
          requests.push({
            updateSheetProperties: {
              properties: { sheetId, gridProperties: { rowCount, columnCount } },
              fields: 'gridProperties.rowCount,gridProperties.columnCount',
            },
          });
        }
        // Replace the managed columns atomically, clearing rows for removed evaluations.
        requests.push({
          updateCells: {
            range: { sheetId, startColumnIndex: 0, endColumnIndex: HEADERS.length },
            rows: rows.map(sheetRow),
            fields: 'userEnteredValue',
          },
        });
      }
      await requestJson(`${spreadsheetUrl}:batchUpdate?fields=spreadsheetId`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ requests }),
      }, 'Jury spreadsheet update', signal);
      if (!lastSnapshot) logger.info('jury scores spreadsheet sync connected');
      lastSnapshot = snapshot;
    } catch (err) {
      if (!signal.aborted) logger.warn('jury scores spreadsheet sync failed', { err: err.message });
      delay = 30_000;
    } finally {
      if (!signal.aborted) timer = setTimeout(sync, delay).unref();
    }
  }

  void sync();
  return () => {
    controller.abort();
    clearTimeout(timer);
  };
}
