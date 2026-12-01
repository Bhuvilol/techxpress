import { prisma } from '../config/db.js';
import { logger } from '../utils/logger.js';

const ROUND_TABS = {
  ROUND_1: 'Round 1',
  ROUND_2: 'Round 2',
  ROUND_3: 'Round 3',
};
const HEADERS = [
  'Team ID', 'Team', 'Jury member', 'Innovation', 'Complexity',
  'Presentation', 'Impact', 'Feasibility', 'Total / 50', 'Updated at (UTC)', 'Feedback',
];
const FEEDBACK_COLUMN = HEADERS.length - 1;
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

function formatRoundTab(sheetId, range, name) {
  const color = (red, green, blue) => ({ rgbColor: { red, green, blue } });
  const widths = [205, 210, 185, 112, 112, 125, 92, 115, 105, 225, 460];
  const body = { sheetId, startRowIndex: 1 };
  return [
    {
      addTable: {
        table: {
          name, range,
          rowsProperties: {
            headerColorStyle: color(0.12, 0.24, 0.43),
            firstBandColorStyle: color(1, 1, 1),
            secondBandColorStyle: color(0.92, 0.96, 1),
          },
        },
      },
    },
    {
      updateSheetProperties: {
        properties: { sheetId, gridProperties: { frozenRowCount: 1, hideGridlines: true } },
        fields: 'gridProperties.frozenRowCount,gridProperties.hideGridlines',
      },
    },
    ...widths.map((pixelSize, index) => ({
      updateDimensionProperties: {
        range: { sheetId, dimension: 'COLUMNS', startIndex: index, endIndex: index + 1 },
        properties: { pixelSize },
        fields: 'pixelSize',
      },
    })),
    {
      repeatCell: {
        range: { ...body, startColumnIndex: 3, endColumnIndex: 9 },
        cell: { userEnteredFormat: { horizontalAlignment: 'CENTER' } },
        fields: 'userEnteredFormat.horizontalAlignment',
      },
    },
    {
      repeatCell: {
        range: { ...body, startColumnIndex: 8, endColumnIndex: 9 },
        cell: { userEnteredFormat: { textFormat: { bold: true } } },
        fields: 'userEnteredFormat.textFormat.bold',
      },
    },
    {
      repeatCell: {
        range: { ...body, startColumnIndex: FEEDBACK_COLUMN, endColumnIndex: HEADERS.length },
        cell: { userEnteredFormat: { wrapStrategy: 'WRAP', verticalAlignment: 'TOP' } },
        fields: 'userEnteredFormat.wrapStrategy,userEnteredFormat.verticalAlignment',
      },
    },
  ];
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
          presentation: true, impact: true, feasibility: true, total: true, updatedAt: true, feedback: true,
          team: { select: { name: true } },
          jury: { select: { fullName: true } },
        },
      });
      const rowsByRound = Object.fromEntries(Object.keys(ROUND_TABS).map((round) => [round, [HEADERS]]));
      for (const score of evaluations) {
        rowsByRound[score.round].push([
          score.teamId, score.team.name, score.jury.fullName, score.innovation, score.complexity,
          score.presentation, score.impact, score.feasibility, score.total, score.updatedAt.toISOString(),
          score.feedback ?? '',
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
        `${spreadsheetUrl}?fields=sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),tables(tableId,name,range))`,
        { headers }, 'Jury spreadsheet lookup', signal,
      );
      const requests = [];
      for (const [round, title] of Object.entries(ROUND_TABS)) {
        const tab = spreadsheet.sheets?.find(({ properties }) => properties.title === title);
        if (!tab) throw new Error(`Missing jury scores tab: ${title}`);
        const { sheetId, gridProperties } = tab.properties;
        const rows = rowsByRound[round];
        const tableName = `${title} Jury Scores`;
        const table = tab.tables?.find(({ name }) => name === tableName);
        const endRowIndex = Math.max(2, rows.length);
        const range = { sheetId, startRowIndex: 0, endRowIndex, startColumnIndex: 0, endColumnIndex: HEADERS.length };
        const rowCount = Math.max(endRowIndex, gridProperties.rowCount);
        const columnCount = Math.max(HEADERS.length, gridProperties.columnCount);
        if (rowCount > gridProperties.rowCount || columnCount > gridProperties.columnCount) {
          requests.push({
            updateSheetProperties: {
              properties: { sheetId, gridProperties: { rowCount, columnCount } },
              fields: 'gridProperties.rowCount,gridProperties.columnCount',
            },
          });
        }
        // Insert a column before any manual content previously placed in K onward.
        if (!table && gridProperties.columnCount > FEEDBACK_COLUMN) {
          requests.push({
            insertDimension: {
              range: { sheetId, dimension: 'COLUMNS', startIndex: FEEDBACK_COLUMN, endIndex: HEADERS.length },
              inheritFromBefore: false,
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
        if (!table) {
          requests.push(...formatRoundTab(sheetId, range, tableName));
        } else if (table.range.endRowIndex !== endRowIndex) {
          requests.push({ updateTable: { table: { tableId: table.tableId, range }, fields: 'range' } });
        }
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
