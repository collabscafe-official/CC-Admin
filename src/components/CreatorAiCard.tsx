// "What our AI learned" on the admin creator page (2026-12-14).
// Data: POST /admin/influencers/ai-card { creator_id } -> Backend-V2 -> CC Pixels
// GET /v1/creator/insight/:id (Matchmaking v3 creator card, built nightly).
// Read-only; team (view-only) logins see it too. Creator type and the pricing
// read are internal: never show this card's data to brands or creators.
import React, { useEffect, useState } from 'react';
import collabs from '../config/collabs';

const pkt = (d?: string | null) =>
  d ? `${new Date(d).toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} PKT` : '';

const fmt = (n?: number | null) => {
  if (typeof n !== 'number' || !Number.isFinite(n)) return '';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(n));
};

const Label: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p className="text-[11px] font-semibold uppercase tracking-wide text-gray-400 mb-1">{children}</p>
);

const Text: React.FC<{ k: string; v?: string }> = ({ k, v }) => {
  if (!v) return null;
  return (
    <div className="min-w-0">
      <Label>{k}</Label>
      <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-line break-words">{v}</p>
    </div>
  );
};

const Chips: React.FC<{ k: string; items?: string[] }> = ({ k, items }) => {
  if (!items || items.length === 0) return null;
  return (
    <div className="min-w-0">
      <Label>{k}</Label>
      <div className="flex flex-wrap gap-1.5">
        {items.slice(0, 20).map((x, i) => (
          <span key={i} className="px-2 py-0.5 text-xs text-gray-700 bg-gray-100 rounded dark:bg-dark-700 dark:text-gray-300 break-words">{x}</span>
        ))}
      </div>
    </div>
  );
};

const Flag: React.FC<{ k: string; on?: boolean; evidence?: string }> = ({ k, on, evidence }) => (
  <div className="min-w-0">
    <Label>{k}</Label>
    <p className="text-sm font-medium text-gray-900 dark:text-white">{on ? 'Yes' : 'No'}</p>
    {evidence && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 break-words">{evidence}</p>}
  </div>
);

const STAT_ROWS: Record<string, { key: string; label: string; pct?: boolean; date?: boolean }[]> = {
  instagram: [
    { key: 'followers', label: 'Followers' },
    { key: 'median_reel_views', label: 'Median reel views' },
    { key: 'reel_engagement_pct_of_views', label: 'Reel engagement', pct: true },
    { key: 'posts_per_month', label: 'Posts / month' },
    { key: 'last_post', label: 'Last post', date: true },
  ],
  youtube: [
    { key: 'subscribers', label: 'Subscribers' },
    { key: 'median_views', label: 'Median views' },
    { key: 'engagement_pct_of_views', label: 'Engagement', pct: true },
    { key: 'total_videos', label: 'Videos' },
    { key: 'last_upload', label: 'Last upload', date: true },
  ],
};

// embedded: inside a Drawer on Influencer Details (drawer gives the title + frame).
export default function CreatorAiCard({ creatorId, embedded = false }: { creatorId: string; embedded?: boolean }) {
  const [data, setData] = useState<any>(undefined); // undefined = loading, null = no card
  const [error, setError] = useState('');

  useEffect(() => {
    if (!creatorId) return;
    let alive = true;
    setData(undefined); setError('');
    collabs.post('/admin/influencers/ai-card', { creator_id: creatorId })
      .then((r) => { if (alive) setData(r?.data?.data || null); })
      .catch((e) => { if (alive) setError(e?.response?.data?.message || 'Could not load AI data.'); });
    return () => { alive = false; };
  }, [creatorId]);

  const c = data;
  const stats = c?.stats || {};
  const platforms = Object.keys(STAT_ROWS).filter((p) => stats[p] && typeof stats[p] === 'object');

  return (
    <div className={embedded ? '' : 'p-6 bg-white rounded-xl border border-gray-200 dark:bg-dark-800 dark:border-dark-700'}>
      <div className={`flex items-baseline justify-between gap-3 flex-wrap ${embedded && !c?.generated_at ? '' : 'mb-4'}`}>
        {!embedded && <h3 className="text-base font-semibold text-gray-900 dark:text-white">What our AI learned</h3>}
        {c?.generated_at && (
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Card built {pkt(c.generated_at)}{c.confidence ? ` · ${c.confidence} confidence` : ''}
          </p>
        )}
      </div>

      {error ? (
        <p className="text-sm text-red-500">{error}</p>
      ) : c === undefined ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>
      ) : c === null ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">No AI card yet (cards are built nightly).</p>
      ) : c.status !== 'ok' ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          The AI could not write a card ({String(c.status || 'unknown').replace(/_/g, ' ')}){c.error ? `: ${c.error}` : ''}.
        </p>
      ) : (
        <div className="space-y-5">
          {c.one_line && <p className="text-sm font-medium text-gray-900 dark:text-white">{c.one_line}</p>}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="min-w-0">
              <Label>Creator type</Label>
              <p className="text-sm font-medium text-gray-900 dark:text-white">{c.creator_type?.label || 'Unclear'}</p>
              {c.creator_type?.reason && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 break-words">{c.creator_type.reason}</p>}
            </div>
            <Flag k="Faceless" on={c.faceless?.value} evidence={c.faceless?.evidence} />
            <Flag k="AI creator" on={c.ai_creator?.value} evidence={c.ai_creator?.evidence} />
          </div>

          {c.niches?.length > 0 && (
            <div>
              <Label>Niches (observed)</Label>
              <ul className="space-y-2">
                {c.niches.map((n: any, i: number) => (
                  <li key={i} className="text-sm">
                    <span className="font-medium text-gray-900 dark:text-white">{n.niche}</span>
                    {n.sub_niches?.length > 0 && <span className="text-gray-600 dark:text-gray-400">: {n.sub_niches.join(', ')}</span>}
                    {n.evidence && <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400 break-words">{n.evidence}</p>}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Chips k="Languages" items={c.languages} />
            <Chips k="Content formats" items={c.content_formats} />
            <Chips k="Topics" items={c.topics} />
            <Chips k="Traits" items={c.traits} />
            <Text k="Likely audience" v={c.likely_audience} />
            <Text k="On camera" v={c.on_camera} />
            <Text k="Tone" v={c.tone} />
            <Text k="Production quality" v={c.production_quality} />
            <Chips k="Good fit for" items={c.good_fit_for} />
            <Chips k="Poor fit for" items={c.poor_fit_for} />
            <Chips k="Brands featured" items={c.brands_featured} />
            <Text k="Brand safety" v={c.brand_safety} />
            <Chips k="Search tags" items={c.search_tags} />
          </div>

          {platforms.length > 0 && (
            <div className="space-y-3">
              {platforms.map((p) => (
                <div key={p}>
                  <Label>{p === 'youtube' ? 'YouTube' : 'Instagram'} (as the AI read it)</Label>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {STAT_ROWS[p].map((r) => {
                      const v = stats[p][r.key];
                      const shown = v == null || v === '' ? '—' : r.pct ? `${Number(v).toFixed(1)}%` : r.date ? String(v).slice(0, 10) : (fmt(Number(v)) || String(v));
                      return (
                        <div key={r.key} className="rounded-lg bg-gray-50 dark:bg-dark-700 px-2 py-2 text-center">
                          <div className="text-sm font-semibold text-gray-900 dark:text-white">{shown}</div>
                          <div className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5">{r.label}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {Boolean(c.self_selected_vs_observed || c.profile_gaps?.length || c.could_not_see || c.pricing_explanation || c.new_niche_proposals?.length) && (
            <div className="pt-4 border-t border-gray-100 dark:border-dark-700 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Text k="Self-selected vs observed" v={c.self_selected_vs_observed} />
              <Text k="Could not see" v={c.could_not_see} />
              {c.profile_gaps?.length > 0 && (
                <div className="min-w-0">
                  <Label>Profile gaps</Label>
                  <ul className="list-disc pl-4 text-sm text-gray-700 dark:text-gray-300 space-y-0.5">
                    {c.profile_gaps.map((g: string, i: number) => <li key={i} className="break-words">{g}</li>)}
                  </ul>
                </div>
              )}
              <Text k="Pricing read (internal)" v={c.pricing_explanation} />
              {c.new_niche_proposals?.length > 0 && (
                <Text k="Suggested new niches" v={c.new_niche_proposals.map((n: any) => `${n.name}: ${n.why}`).join('\n')} />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
