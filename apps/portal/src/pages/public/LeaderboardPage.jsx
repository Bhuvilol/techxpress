import { useState } from 'react';
import { Trophy, EyeOff, Radio, Train } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useSocketEvent } from '../../hooks/useSocketEvent.js';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Empty } from '../../components/ui/Empty.jsx';
import { CardSkeleton } from '../../components/ui/Skeleton.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { ApiError } from '../../lib/api.js';

const PODIUM_STYLES = [
  'border-txp-yellow/50 bg-txp-yellow/[0.06] md:col-start-2 md:min-h-44 md:py-6',
  'border-border-mid bg-bg-surface-2 md:col-start-1',
  'border-border-mid bg-bg-surface-2 md:col-start-3',
];

function PodiumCard({ entry, position, showMarks }) {
  const { team, rank, finalScore } = entry;
  const isLeader = position === 0;

  return (
    <article className={`flex min-w-0 flex-col items-center justify-center gap-2 rounded-[4px] border px-4 py-4 text-center md:row-start-1 ${PODIUM_STYLES[position]}`}>
      <span className={`font-mono text-xs uppercase tracking-wider ${isLeader ? 'text-txp-yellow' : 'text-text-secondary'}`}>
        Rank {rank}
      </span>
      <div className="w-full">
        <h2 className={`break-words font-cond font-black uppercase leading-tight text-text-primary ${isLeader ? 'text-3xl md:text-4xl' : 'text-2xl'}`}>
          {team.name}
        </h2>
        <p className="mt-1 text-xs text-text-secondary">{team.domain.name}</p>
      </div>
      {showMarks && (
        <p className="mt-1 flex items-baseline gap-2">
          <span className={`font-cond font-black leading-none ${isLeader ? 'text-5xl text-txp-yellow' : 'text-3xl text-text-primary'}`}>
            {finalScore ?? '—'}
          </span>
          <span className="text-xs text-text-secondary">total</span>
        </p>
      )}
    </article>
  );
}

export const LeaderboardPage = () => {
  const [showFullTable, setShowFullTable] = useState(false);
  // Logged-in users get live socket updates; everyone also polls every 30 s
  const { data, loading, error, refetch } = useApi(() => api.get('/api/leaderboard'), [], { pollMs: 30000 });

  // Server informs when a jury score lands → refetch
  useSocketEvent('leaderboard:changed', () => refetch(), []);
  const entries = data?.entries ?? [];
  const podium = entries.slice(0, 3).filter(({ rank }) => rank != null);
  const tableEntries = showFullTable ? entries : entries.slice(podium.length);

  return (
    <section className="mx-auto max-w-6xl px-6 py-12">
      <PageHeader
        kicker="Live Departure Standings // परिणाम तालिका"
        title="Live Leaderboard"
        description="Live standings across the three jury rounds and the Bonus Round."
        actions={
          <div className="flex items-center gap-2 rounded-[3px] border border-status-live/40 bg-status-live/10 px-3 py-1.5 font-mono text-[11px] font-bold uppercase tracking-wider text-status-live">
            <Radio size={14} className="animate-pulse-soft" />
            <span>Telemetry Online</span>
          </div>
        }
      />

      {loading && <CardSkeleton rows={6} />}

      {error && error instanceof ApiError && error.status === 403 && (
        <Empty
          icon={EyeOff}
          title="Leaderboard Closed"
          description="The organizers have temporarily masked the leaderboard during active judging. Standings will be revealed shortly."
        />
      )}

      {error && !(error instanceof ApiError && error.status === 403) && (
        <Empty icon={EyeOff} title="Could not retrieve leaderboard" description={error.message} />
      )}

      {data && data.entries.length === 0 && (
        <Empty
          icon={Trophy}
          title="No evaluations submitted yet"
          description="Scores and squad rankings will stream here live as soon as the first round evaluations conclude."
        />
      )}

      {data && data.entries.length > 0 && (
        <div className="overflow-hidden rounded-[4px] border border-border-mid bg-bg-surface-1 shadow-[0_8px_32px_rgba(0,0,0,0.4)]">
          {/* Header strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-mid bg-bg-surface-2 px-4 py-3 sm:px-6">
            <div className="flex items-center gap-2 font-cond text-[15px] font-extrabold uppercase tracking-wider text-txp-yellow">
              <Train size={15} />
              <span>OFFICIAL TEAM STANDINGS · 12026 TECHXPRESS</span>
            </div>
            <div className="font-mono text-[10px] uppercase tracking-widest text-text-dim">
              {data.entries.length} {data.entries.length === 1 ? 'SQUAD' : 'SQUADS'} RANKED
            </div>
          </div>

          {podium.length > 0 && (
            <section aria-label="Top ranked squads" className="space-y-3 p-4 sm:p-6">
              <div className="grid gap-3 md:grid-cols-[1fr_1.25fr_1fr] md:items-end md:gap-4">
                {podium.map((entry, position) => (
                  <PodiumCard key={entry.team.id} entry={entry} position={position} showMarks={data.showMarks} />
                ))}
              </div>
              <div className="flex justify-end">
                <button type="button" aria-pressed={showFullTable} onClick={() => setShowFullTable((visible) => !visible)}
                  className="text-xs text-text-secondary underline-offset-4 hover:text-text-primary hover:underline">
                  {showFullTable ? 'Hide podium teams from table' : 'Show full standings'}
                </button>
              </div>
            </section>
          )}
          {tableEntries.length > 0 && (
            <div className={`overflow-x-auto scroll-panel ${podium.length ? 'border-t border-border-mid' : ''}`}>
              <table className="w-full min-w-[700px]">
                <thead>
                  <tr className="border-b border-border-dim text-left bg-bg-surface-1/50">
                    <th className="px-5 py-3.5 font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim">Rank</th>
                    <th className="px-5 py-3.5 font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim">Squad Name</th>
                    <th className="hidden px-5 py-3.5 font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim sm:table-cell">Domain</th>
                    <th className="hidden px-5 py-3.5 font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim md:table-cell">Challenge</th>
                    <th className="px-4 py-3.5 text-right font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim">Round 1</th>
                    <th className="px-4 py-3.5 text-right font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim">Round 2</th>
                    <th className="px-4 py-3.5 text-right font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim">Round 3</th>
                    <th className="px-4 py-3.5 text-right font-cond text-[13px] font-black uppercase tracking-[0.14em] text-text-dim">Bonus Round</th>
                    <th className="px-6 py-3.5 text-right font-cond text-[14px] font-black uppercase tracking-[0.14em] text-txp-yellow">Total Score</th>
                  </tr>
                </thead>
                <tbody>
                  {tableEntries.map((e) => (
                    <tr
                      key={e.team.id}
                      className="border-b border-border-dim/60 last:border-0 hover:bg-txp-yellow/[0.04] transition-colors"
                    >
                      <td className="px-5 py-4">
                        <Badge tone="dim" className="whitespace-nowrap !text-[11px] !py-1 !px-2">
                          {e.rank == null ? '—' : `#${e.rank}`}
                        </Badge>
                      </td>
                      <td className="px-5 py-4">
                        <div className="font-cond text-[18px] font-black uppercase tracking-tight text-text-primary">
                          {e.team.name}
                        </div>
                        <div className="sm:hidden font-mono text-[11px] text-text-dim mt-0.5">
                          {e.team.domain.name}
                        </div>
                      </td>
                      <td className="hidden px-5 py-4 sm:table-cell">
                        <span className="rounded-[2px] border border-border-dim bg-bg-surface-2 px-2 py-0.5 font-mono text-[11px] text-text-secondary">
                          {e.team.domain.name}
                        </span>
                      </td>
                      <td className="hidden px-5 py-4 font-sans text-[12px] text-text-secondary max-w-[200px] truncate md:table-cell">
                        {e.team.problemStatement?.title ?? '—'}
                      </td>
                      <td className="px-4 py-4 text-right font-mono text-[13px] text-text-secondary">
                        {data.showMarks ? (e.r1Score ?? '—') : '••'}
                      </td>
                      <td className="px-4 py-4 text-right font-mono text-[13px] text-text-secondary">
                        {data.showMarks ? (e.r2Score ?? '—') : '••'}
                      </td>
                      <td className="px-4 py-4 text-right font-mono text-[13px] text-text-secondary">
                        {data.showMarks ? (e.r3Score ?? '—') : '••'}
                      </td>
                      <td className="px-4 py-4 text-right font-mono text-[13px] text-text-secondary">
                        {data.showMarks ? (e.bonusScore ?? '—') : '••'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <span className="font-cond text-[22px] font-black text-txp-yellow tracking-tight">
                          {data.showMarks ? (e.finalScore ?? '—') : '••'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {!data.showMarks && (
            <div className="border-t border-border-mid bg-bg-surface-2/60 px-6 py-3 text-center font-mono text-[11px] uppercase tracking-widest text-text-dim">
              Numerical marks are confidential during early rounds. Team ranks remain live.
            </div>
          )}
        </div>
      )}
    </section>
  );
};
