import { useState } from 'react';
import { Lock, Unlock, AlertTriangle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { Badge } from '../../components/ui/Badge.jsx';
import { CardSkeleton } from '../../components/ui/Skeleton.jsx';
import { confirm } from '../../components/ui/Confirm.jsx';

const ROUND_FIELD = { ROUND_1: 'round1State', ROUND_2: 'round2State', ROUND_3: 'round3State' };
const STATES = ['LOCKED', 'UNLOCKED', 'CLOSED'];

function BonusRoundCard() {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [teams, setTeams] = useState(null);
  const [selectedId, setSelectedId] = useState('');
  const [score, setScore] = useState('');
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const selected = teams?.find((team) => team.id === selectedId);
  const fieldClass = 'rounded border border-border-mid bg-bg-surface-2 px-3 py-2 text-sm text-text-primary';
  const buttonClass = 'rounded border border-txp-yellow/50 px-4 py-2 text-sm font-bold text-txp-yellow disabled:opacity-50';

  async function search(event) {
    event.preventDefault();
    if (!query.trim() || searching) return;
    setSearching(true);
    setTeams(null);
    setSelectedId('');
    try {
      const result = await api.get(`/api/admin/rounds/bonus/teams?q=${encodeURIComponent(query.trim())}`);
      setTeams(result.teams);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSearching(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (!selected || score === '' || saving) return;
    setSaving(true);
    try {
      const { bonusScore } = await api.put('/api/admin/rounds/bonus', { teamId: selected.id, score: Number(score) });
      setTeams((current) => current.map((team) => (
        team.id === selected.id ? { ...team, leaderboard: { bonusScore } } : team
      )));
      setScore(String(bonusScore));
      toast.success(`Bonus score saved for ${selected.name}`);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="glass-card flat mt-6 space-y-4">
      <div>
        <h2 className="font-sans text-base font-bold">Bonus Round</h2>
        <p className="mt-1 text-sm text-text-secondary">Award up to 10 bonus marks to a finalized team.</p>
      </div>
      <form onSubmit={search} className="flex flex-wrap items-end gap-2">
        <label className="grid min-w-0 flex-1 gap-1 text-sm sm:max-w-sm">
          Team name
          <input
            type="search"
            className={fieldClass}
            value={query}
            maxLength={100}
            disabled={searching || saving}
            onChange={(event) => {
              setQuery(event.target.value);
              setTeams(null);
              setSelectedId('');
            }}
          />
        </label>
        <button type="submit" className={buttonClass} disabled={!query.trim() || searching || saving}>
          {searching ? 'Searching…' : 'Search'}
        </button>
      </form>
      {teams?.length === 0 && <p role="status" className="text-sm text-text-secondary">No matching finalized teams.</p>}
      {teams?.length > 0 && (
        <form onSubmit={save} className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">
            Matching teams
            <select
              className={fieldClass}
              value={selectedId}
              disabled={saving}
              onChange={(event) => {
                const team = teams.find((result) => result.id === event.target.value);
                setSelectedId(event.target.value);
                setScore(team?.leaderboard?.bonusScore?.toString() ?? '');
              }}
            >
              <option value="">Select a team</option>
              {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
            </select>
          </label>
          {selected && (
            <>
              <label className="grid gap-1 text-sm">
                Marks out of 10
                <input className={`${fieldClass} w-32`} type="number" min="0" max="10" step="1" required
                  value={score} disabled={saving} onChange={(event) => setScore(event.target.value)} />
              </label>
              <button type="submit" className={buttonClass} disabled={score === '' || saving}>
                {saving ? 'Saving…' : 'Save bonus'}
              </button>
            </>
          )}
        </form>
      )}
    </article>
  );
}

export const AdminRoundsPage = () => {
  const toast = useToast();
  const { data, loading, refetch } = useApi(() => api.get('/api/admin/rounds'), []);

  const setState = async (round, state) => {
    if (state === 'CLOSED') {
      const ok = await confirm({
        title: 'Close this round?',
        message: 'Closing freezes scoring. Re-opening is possible but signals to the FE that scoring is final.',
        confirmLabel: 'Close round',
      });
      if (!ok) return;
    }
    try {
      await api.patch('/api/admin/rounds', { round, state });
      toast.success(`${round.replace('_',' ')} → ${state}`);
      refetch();
    } catch (err) { toast.error(err.message); }
  };

  return (
    <>
      <PageHeader
        kicker="Round Control"
        title="Master toggles"
        description="Open or close rounds for jury scoring. Only UNLOCKED rounds accept evaluation submissions."
      />

      <div className="mb-6 flex items-center gap-3 rounded-none border border-white/20 bg-white/5 px-4 py-3 font-mono text-[12px] text-white/60">
        <AlertTriangle size={14} className="shrink-0 text-white/40" />
        Only one round should typically be open at a time. The system doesn't enforce this — it's a coordination decision.
      </div>

      {loading && <CardSkeleton rows={3} />}

      {data && (
        <div className="grid gap-4 md:grid-cols-3">
          {['ROUND_1','ROUND_2','ROUND_3'].map((r) => {
            const state = data.control[ROUND_FIELD[r]];
            const Icon = state === 'UNLOCKED' ? Unlock : Lock;
            const tone = state === 'UNLOCKED' ? 'live' : state === 'CLOSED' ? 'warn' : 'dim';
            return (
              <article key={r} className="glass-card flat space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Icon size={18} className="text-text-secondary" />
                    <h3 className="font-sans text-[16px] font-bold">{r.replace('_',' ')}</h3>
                  </div>
                  <Badge tone={tone} dot>{state}</Badge>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {STATES.map((s) => (
                    <button
                      key={s}
                      onClick={() => state !== s && setState(r, s)}
                      className={`rounded-none border px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.1em] transition-all ${
                        state === s
                          ? 'border-white bg-white/10 text-white'
                          : 'border-white/10 text-white/40 hover:bg-white/5 hover:text-white'
                      }`}
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </article>
            );
          })}
        </div>
      )}
      <BonusRoundCard />
    </>
  );
};
