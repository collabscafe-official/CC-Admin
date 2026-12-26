// Last 10 Reels, playable, on Influencer Details (super admin only).
// Data: POST /admin/instagram/reels { creator_id } -> Backend-V2 -> analytics
// (reads Meta live; video URLs expire, so they are fetched on open, never stored).
// If a video URL is missing or fails, falls back to Instagram's embed player.
import React, { useEffect, useState } from 'react';
import collabs from '../config/collabs';
import { fmtNum, fmtDate, igErrorMessage } from './instagramFormat';

interface Reel {
  id: string; videoUrl?: string | null; thumbnailUrl?: string | null; permalink?: string;
  shortcode?: string | null; timestamp?: string; caption?: string;
  likeCount?: number | null; commentsCount?: number | null; insights?: Record<string, number> | null;
}

const ReelCard: React.FC<{ r: Reel }> = ({ r }) => {
  const [useEmbed, setUseEmbed] = useState(!r.videoUrl && !!r.shortcode);
  const i = r.insights || {};
  const watch = typeof i.ig_reels_avg_watch_time === 'number' ? `${(i.ig_reels_avg_watch_time / 1000).toFixed(1)}s` : null;
  return (
    <div className="bg-dark-900/60 border border-dark-700 rounded-xl overflow-hidden flex flex-col">
      <div className="relative bg-black" style={{ aspectRatio: '9 / 16' }}>
        {useEmbed && r.shortcode ? (
          <iframe
            src={`https://www.instagram.com/reel/${r.shortcode}/embed`}
            title={r.caption || 'Reel'}
            className="absolute inset-0 w-full h-full"
            loading="lazy"
            allow="autoplay; encrypted-media"
          />
        ) : r.videoUrl ? (
          <video
            src={r.videoUrl}
            poster={r.thumbnailUrl || undefined}
            controls
            playsInline
            preload="none"
            className="absolute inset-0 w-full h-full object-contain"
            onError={() => r.shortcode && setUseEmbed(true)}
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center text-xs text-gray-500">No video</div>
        )}
      </div>
      <div className="p-3 space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2 text-gray-400">
          <span>{fmtDate(r.timestamp)}</span>
          {r.permalink && <a href={r.permalink} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">Open</a>}
        </div>
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-gray-400">
          <span>Views <b className="text-white font-semibold">{fmtNum(i.views)}</b></span>
          <span>Reach <b className="text-white font-semibold">{fmtNum(i.reach)}</b></span>
          <span>Likes <b className="text-white font-semibold">{fmtNum(i.likes ?? r.likeCount)}</b></span>
          <span>Comments <b className="text-white font-semibold">{fmtNum(i.comments ?? r.commentsCount)}</b></span>
          <span>Saves <b className="text-white font-semibold">{fmtNum(i.saved)}</b></span>
          <span>Shares <b className="text-white font-semibold">{fmtNum(i.shares)}</b></span>
          {watch && <span className="col-span-2">Avg watch <b className="text-white font-semibold">{watch}</b></span>}
        </div>
        {r.caption && <p className="text-gray-300 line-clamp-2 break-words" title={r.caption}>{r.caption}</p>}
      </div>
    </div>
  );
};

const InstagramReels: React.FC<{ creatorId: string }> = ({ creatorId }) => {
  const [reels, setReels] = useState<Reel[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    collabs.post('/admin/instagram/reels', { creator_id: creatorId })
      .then((r: any) => { if (alive) setReels(r?.data?.data || []); })
      .catch((err: any) => { if (alive) setError(igErrorMessage(err, 'Could not load Reels.')); });
    return () => { alive = false; };
  }, [creatorId]);

  if (error) return <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-4 py-3 text-sm">{error}</div>;
  if (reels === null) return <div className="text-sm text-gray-400 py-6 text-center">Loading Reels from Instagram…</div>;
  if (reels.length === 0) return <div className="text-sm text-gray-500">No Reels on this account.</div>;
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
      {reels.map(r => <ReelCard key={r.id} r={r} />)}
    </div>
  );
};

export default InstagramReels;
