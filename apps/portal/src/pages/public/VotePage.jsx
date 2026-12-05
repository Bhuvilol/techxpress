import { useState } from 'react';
import { api } from '../../lib/api.js';
import { getVoterId } from '../../lib/voter.js';
import { getDeviceHeaders } from '../../lib/deviceFingerprint.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { CardSkeleton } from '../../components/ui/Skeleton.jsx';

// Audience vote. No login: one vote per browser + device fingerprint.
export const VotePage = () => {
  const toast = useToast();
  const voterId = getVoterId();
  const [choice, setChoice] = useState('');
  const [saving, setSaving] = useState(false);

  const voteHeaders = async () => ({
    ...(voterId ? { 'X-Voter-Id': voterId } : {}),
    ...(await getDeviceHeaders()),
  });

  const { data, error, loading, refetch } = useApi(
    async () => api.get('/api/vote', { headers: await voteHeaders() }),
    [],
    { refetchOnFocus: false },
  );

  async function submit(event) {
    event.preventDefault();
    if (!choice || saving) return;
    setSaving(true);
    try {
      await api.post('/api/vote', { teamId: choice }, { headers: await voteHeaders() });
      toast.success('Thanks! Your vote is in.');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
      refetch();
    }
  }

  const votedTeam = data?.teams.find((team) => team.id === data.votedTeamId);
  const card = 'glass-card flat p-6';

  let body;
  if (!voterId) {
    body = <p className={card}>This browser cannot vote because storage is turned off. Turn on site storage and reload.</p>;
  } else if (loading && !data) {
    body = <CardSkeleton rows={4} />;
  } else if (error) {
    body = <p className={card}>Could not load the vote. Please refresh the page.</p>;
  } else if (data.votedTeamId) {
    body = (
      <section className={card}>
        <h2 className="font-cond text-2xl font-black uppercase">Thank you for voting</h2>
        <p className="mt-2 text-text-secondary">Your vote for <strong>{votedTeam?.name ?? 'your chosen team'}</strong> is recorded.</p>
      </section>
    );
  } else if (!data.open) {
    body = (
      <section className={card}>
        <h2 className="font-cond text-2xl font-black uppercase">Voting is closed</h2>
        <p className="mt-2 text-text-secondary">Thanks for stopping by. Watch the screen for the result.</p>
      </section>
    );
  } else if (data.teams.length === 0) {
    body = <p className={card}>No teams are open for voting yet.</p>;
  } else {
    body = (
      <form onSubmit={submit} className={`${card} space-y-4`}>
        <p className="text-text-secondary">Pick your favourite team. You can vote once from this browser.</p>
        <fieldset className="grid gap-2" disabled={saving}>
          <legend className="sr-only">Teams</legend>
          {data.teams.map((team) => (
            <label key={team.id}
              className={`flex cursor-pointer items-center gap-3 rounded border px-4 py-3 ${choice === team.id ? 'border-txp-yellow bg-txp-yellow/10' : 'border-border-mid'}`}>
              <input type="radio" name="team" value={team.id} checked={choice === team.id}
                onChange={() => setChoice(team.id)} className="h-4 w-4 accent-txp-yellow" />
              <span className="font-cond text-lg font-bold">{team.name}</span>
            </label>
          ))}
        </fieldset>
        <button type="submit" disabled={!choice || saving}
          className="w-full rounded border border-txp-yellow/50 px-4 py-3 font-bold text-txp-yellow disabled:opacity-50">
          {saving ? 'Sending…' : 'Cast my vote'}
        </button>
      </form>
    );
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <PageHeader kicker="Audience vote" title="Favourite team" />
      {body}
    </div>
  );
};
