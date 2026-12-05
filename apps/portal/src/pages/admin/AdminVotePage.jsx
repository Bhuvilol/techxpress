import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useApi } from '../../hooks/useApi.js';
import { useToast } from '../../contexts/ToastContext.jsx';
import { PageHeader } from '../../components/ui/PageHeader.jsx';
import { CardSkeleton } from '../../components/ui/Skeleton.jsx';

// Audience vote, admin side: open/close, the QR and link for the audience,
// choose up to 20 finalized teams, and see the live count (admins only).
export const AdminVotePage = () => {
  const toast = useToast();
  const { data, error, loading, refetch } = useApi(() => api.get('/api/admin/vote'), [], { pollMs: 5000 });
  const [draft, setDraft] = useState(null); // selected team IDs, before saving
  const [saving, setSaving] = useState(false);
  const [query, setQuery] = useState(''); // filters the team checklist
  const [qr, setQr] = useState(null);

  const voteUrl = `${window.location.origin}${import.meta.env.BASE_URL}vote`;

  useEffect(() => {
    let alive = true;
    import('qrcode')
      .then(({ toDataURL }) => toDataURL(voteUrl, { margin: 2, width: 1200, errorCorrectionLevel: 'H' }))
      .then((url) => { if (alive) setQr(url); })
      .catch(() => { if (alive) setQr(null); });
    return () => { alive = false; };
  }, [voteUrl]);

  // Selection = unsaved edits (draft), or the saved set when there are none.
  // Polling refreshes the saved set, but never overwrites an edit in progress.
  const saved = data ? data.teams.filter((t) => t.voteEligible).map((t) => t.id) : [];
  const selected = draft ?? saved;
  const max = data?.maxTeams ?? 20;

  // Filter the checklist by name or TXT ID; the order from the API is kept.
  const needle = query.trim().toLowerCase();
  const visibleTeams = needle
    ? (data?.teams ?? []).filter((team) =>
        team.name.toLowerCase().includes(needle) || team.publicId.toLowerCase().includes(needle))
    : (data?.teams ?? []);
  const dirty = draft !== null && [...draft].sort().join() !== [...saved].sort().join();

  function toggleTeam(id) {
    setDraft((current) => {
      const list = current ?? saved;
      if (list.includes(id)) return list.filter((x) => x !== id);
      if (list.length >= max) return list;
      return [...list, id];
    });
  }

  async function saveTeams() {
    setSaving(true);
    try {
      await api.put('/api/admin/vote/eligible', { teamIds: selected });
      toast.success(`Saved ${selected.length} team${selected.length === 1 ? '' : 's'} for voting`);
      setDraft(null);
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function setOpen(open) {
    setSaving(true);
    try {
      await api.patch('/api/admin/vote', { open });
      toast.success(open ? 'Voting is open' : 'Voting is closed');
      refetch();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  }

  const card = 'glass-card flat p-6';
  const button = 'rounded border border-txp-yellow/50 px-4 py-2 text-sm font-bold text-txp-yellow disabled:opacity-50';

  return (
    <div className="space-y-6">
      <PageHeader kicker="Audience vote" title="Favourite team" description="Choose up to 20 finalized teams. Each browser can vote once." />

      {error && <p className={card}>Could not load the vote settings.</p>}
      {loading && !data && <CardSkeleton rows={4} />}

      {data && (
        <>
          <section className={`${card} grid gap-6 md:grid-cols-[minmax(0,460px)_1fr]`}>
            <div className="grid place-items-center gap-3">
              <div className="grid aspect-square w-full max-w-[460px] place-items-center rounded bg-white p-4">
                {qr ? <img src={qr} alt="QR code for the vote page" className="h-full w-full" /> : <span className="text-black/50">…</span>}
              </div>
              <a href={voteUrl} className="break-all text-center text-sm text-txp-yellow underline">{voteUrl}</a>
              {qr && (
                <a href={qr} download="techxpress-vote-qr.png" className={`${button} no-underline`}>Download QR (PNG)</a>
              )}
            </div>
            <div className="space-y-4">
              <div>
                <div className="font-mono text-xs uppercase tracking-widest text-text-dim">Status</div>
                <div className="mt-1 text-lg font-bold">{data.open ? 'Open' : 'Closed'}</div>
                <p className="text-sm text-text-secondary">{data.eligibleCount} of {max} teams chosen · {data.totalVotes} vote{data.totalVotes === 1 ? '' : 's'} so far</p>
              </div>
              {data.open ? (
                <button type="button" className={button} disabled={saving} onClick={() => setOpen(false)}>Close voting</button>
              ) : (
                <button type="button" className={button} disabled={saving || data.eligibleCount === 0} onClick={() => setOpen(true)}>Open voting</button>
              )}
              {data.eligibleCount === 0 && !data.open && <p className="text-sm text-text-dim">Choose teams below before opening.</p>}
            </div>
          </section>

          <section className={`${card} space-y-4`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-cond text-xl font-black uppercase">Teams ({selected.length}/{max})</h2>
              <button type="button" className={button} disabled={!dirty || saving} onClick={saveTeams}>Save teams</button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="search"
                className="input-glass min-w-0 flex-1"
                placeholder="Search by team name or TXT ID"
                aria-label="Search teams"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {query && (
                <button type="button" className={button} onClick={() => setQuery('')}>Clear</button>
              )}
            </div>
            {data.teams.length === 0 && <p className="text-sm text-text-secondary">No finalized teams yet.</p>}
            {data.teams.length > 0 && visibleTeams.length === 0 && (
              <p className="text-sm text-text-secondary">No team matches “{query}”.</p>
            )}
            <ul className="grid gap-2 md:grid-cols-2">
              {visibleTeams.map((team) => {
                const checked = selected.includes(team.id);
                const full = !checked && selected.length >= max;
                return (
                  <li key={team.id}>
                    <label className={`flex items-center justify-between gap-3 rounded border px-3 py-2 ${checked ? 'border-txp-yellow/60' : 'border-border-mid'} ${full ? 'opacity-50' : ''}`}>
                      <span className="flex items-center gap-3">
                        <input type="checkbox" className="h-4 w-4 accent-txp-yellow" checked={checked} disabled={full || saving}
                          onChange={() => toggleTeam(team.id)} />
                        <span>
                          <span className="font-bold">{team.name}</span>
                          <span className="ml-2 font-mono text-xs text-text-dim">{team.publicId}</span>
                          {team.status !== 'FINALIZED' && <span className="ml-2 text-xs text-status-live">{team.status}</span>}
                        </span>
                      </span>
                      <span className="font-mono text-sm">{team.votes} vote{team.votes === 1 ? '' : 's'}</span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}
    </div>
  );
};
