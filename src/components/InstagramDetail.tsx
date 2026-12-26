// InstagramDetail — one creator's connected Instagram: profile, 28-day totals,
// audience (followers vs engaged), follower history and per-post insights.
//
// Data: POST /admin/instagram/get { creator_id },
//       POST /admin/instagram/media-history { media_id } (per-post readings, on demand).
// Super admin only (route not in TEAM_PATHS; server answers 403 for team).

import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import collabs from '../config/collabs';
import { fmtNum, fmtDate, fmtDateTime, igErrorMessage } from './InstagramConnections';

type Bucket = { key: string; value: number };
type Demo = { timeframe?: string; city?: any; country?: any; age?: any; gender?: any };
interface Snapshot {
    date: string; followers?: number; follows?: number; mediaCount?: number;
    totals28?: Record<string, number>;
    daily?: { reach?: { date: string; value: number }[]; follower_count?: { date: string; value: number }[] };
    followerDemographics?: Demo; engagedDemographics?: Demo;
}
interface Media {
    mediaId: string; mediaType?: string; productType?: string; permalink?: string; caption?: string;
    thumbnailUrl?: string; timestamp?: string; likeCount?: number; commentsCount?: number;
    insights?: Record<string, number>; insightsAt?: string;
}
interface Detail {
    creator?: { name?: string; username?: string; profile_image?: string; approval_status?: string; city?: string };
    audience?: any;
    snapshots?: Snapshot[];
    media?: Media[];
}

const PRIMARY = '#079F82';

// Order + labels for 28-day tiles. Unknown metrics are still shown, after these.
const METRIC_LABELS: Record<string, string> = {
    reach: 'Reach',
    views: 'Views',
    accounts_engaged: 'Accounts engaged',
    total_interactions: 'Interactions',
    likes: 'Likes',
    comments: 'Comments',
    shares: 'Shares',
    saves: 'Saves',
    replies: 'Replies',
    follows_and_unfollows: 'Follows / unfollows',
    profile_links_taps: 'Profile link taps',
};
const GENDER_LABELS: Record<string, string> = { F: 'Female', M: 'Male', U: 'Unknown' };

function labelFor(key: string) {
    return METRIC_LABELS[key] || key.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());
}

// Demographic buckets come as [{key, value}]; accept a plain {key: value} map too.
function toBuckets(v: any): Bucket[] {
    if (!v) return [];
    if (Array.isArray(v)) return v.filter(b => b && b.key !== undefined).map(b => ({ key: String(b.key), value: Number(b.value) || 0 }));
    if (typeof v === 'object') return Object.entries(v).map(([key, value]) => ({ key, value: Number(value) || 0 }));
    return [];
}
function hasAny(d?: Demo | null) {
    return !!d && ['city', 'country', 'age', 'gender'].some(k => toBuckets((d as any)[k]).length > 0);
}

const Card: React.FC<{ title: string; right?: React.ReactNode; children: React.ReactNode }> = ({ title, right, children }) => (
    <div className="bg-dark-800 border border-dark-700 rounded-xl p-4">
        <div className="flex items-center justify-between gap-3 mb-3">
            <div className="text-sm font-bold text-white">{title}</div>
            {right}
        </div>
        {children}
    </div>
);

const Bars: React.FC<{ title: string; buckets: Bucket[]; kind: 'age' | 'gender' | 'other' }> = ({ title, buckets, kind }) => {
    const total = buckets.reduce((s, b) => s + b.value, 0);
    let list = [...buckets];
    if (kind === 'age') list.sort((a, b) => a.key.localeCompare(b.key));
    else list.sort((a, b) => b.value - a.value);
    if (kind === 'other') list = list.slice(0, 10);
    return (
        <div>
            <div className="text-[11px] uppercase tracking-wider text-gray-500 font-bold mb-2">{title}</div>
            {list.length === 0 || total === 0
                ? <div className="text-xs text-gray-500">No data.</div>
                : <div className="space-y-1.5">
                    {list.map(b => {
                        const pct = (b.value / total) * 100;
                        return (
                            <div key={b.key}>
                                <div className="flex justify-between text-xs gap-2">
                                    <span className="text-gray-300 truncate">{kind === 'gender' ? (GENDER_LABELS[b.key] || b.key) : b.key}</span>
                                    <span className="text-gray-400 whitespace-nowrap">{pct.toFixed(1)}% <span className="text-gray-600">· {fmtNum(b.value)}</span></span>
                                </div>
                                <div className="h-1.5 bg-dark-700 rounded mt-0.5">
                                    <div className="h-1.5 rounded" style={{ width: `${Math.max(pct, 1)}%`, background: PRIMARY }} />
                                </div>
                            </div>
                        );
                    })}
                </div>}
        </div>
    );
};

const Stat: React.FC<{ label: string; value?: number | string }> = ({ label, value }) => (
    <div className="bg-dark-900/60 border border-dark-700 rounded-lg px-3 py-2.5">
        <div className="text-[10px] uppercase tracking-wider text-gray-500 font-bold">{label}</div>
        <div className="text-lg font-bold text-white mt-0.5">{typeof value === 'number' ? fmtNum(value) : (value ?? '—')}</div>
    </div>
);

// Per-post readings (media-history), loaded when the row is expanded.
const MediaHistory: React.FC<{ mediaId: string; colSpan: number }> = ({ mediaId, colSpan }) => {
    const [rows, setRows] = useState<{ at: string; metrics: Record<string, number> }[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => {
        let alive = true;
        collabs.post('/admin/instagram/media-history', { media_id: mediaId })
            .then((r: any) => { if (alive) setRows(r?.data?.data?.history || []); })
            .catch((err: any) => { if (alive) setError(igErrorMessage(err, 'Failed to load readings.')); });
        return () => { alive = false; };
    }, [mediaId]);
    const cols = ['views', 'reach', 'likes', 'comments', 'saved', 'shares'];
    return (
        <tr className="border-b border-dark-700/60 bg-dark-900/40">
            <td colSpan={colSpan} className="px-4 py-3">
                {error ? <div className="text-xs text-red-300">{error}</div>
                    : rows === null ? <div className="text-xs text-gray-500">Loading readings…</div>
                        : rows.length === 0 ? <div className="text-xs text-gray-500">No earlier readings for this post.</div>
                            : <table className="text-xs">
                                <thead><tr className="text-gray-500 text-left">
                                    <th className="pr-4 py-1">Reading</th>
                                    {cols.map(c => <th key={c} className="pr-4 py-1 text-right capitalize">{c}</th>)}
                                </tr></thead>
                                <tbody>
                                    {rows.map((h, i) => (
                                        <tr key={i} className="text-gray-300">
                                            <td className="pr-4 py-0.5 whitespace-nowrap">{fmtDateTime(h.at)}</td>
                                            {cols.map(c => <td key={c} className="pr-4 py-0.5 text-right font-mono">{fmtNum(h.metrics?.[c])}</td>)}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>}
            </td>
        </tr>
    );
};

const InstagramDetail: React.FC = () => {
    const { creatorId } = useParams();
    const navigate = useNavigate();
    const [d, setD] = useState<Detail | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [demoTab, setDemoTab] = useState<'followers' | 'engaged'>('followers');
    const [openMedia, setOpenMedia] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            setError(null);
            try {
                const res = await collabs.post('/admin/instagram/get', { creator_id: creatorId });
                if (!cancelled) setD(res?.data?.data || null);
            } catch (err: any) {
                if (!cancelled) setError(igErrorMessage(err, 'Failed to load Instagram insights.'));
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [creatorId]);

    const a = d?.audience || {};
    const snapshots = d?.snapshots || [];
    const latest = snapshots[0];

    const totals = useMemo(() => {
        const t: Record<string, number> = { ...(a.totals28 || {}) };
        // Older docs may only have the flat fields.
        if (t.reach === undefined && a.reach28 !== undefined) t.reach = a.reach28;
        if (t.views === undefined && a.views28 !== undefined) t.views = a.views28;
        if (t.accounts_engaged === undefined && a.accountsEngaged28 !== undefined) t.accounts_engaged = a.accountsEngaged28;
        if (t.total_interactions === undefined && a.interactions28 !== undefined) t.total_interactions = a.interactions28;
        const known = Object.keys(METRIC_LABELS).filter(k => t[k] !== undefined && t[k] !== null);
        const extra = Object.keys(t).filter(k => !METRIC_LABELS[k] && typeof t[k] === 'number');
        return [...known, ...extra].map(k => ({ key: k, value: Number(t[k]) }));
    }, [a]);

    const followerDemo: Demo = useMemo(() => {
        const fromDoc: Demo = { timeframe: a.audienceTimeframe, city: a.audienceCity, country: a.audienceCountry, age: a.audienceAge, gender: a.audienceGender };
        return hasAny(fromDoc) ? fromDoc : (latest?.followerDemographics || {});
    }, [a, latest]);
    const engagedDemo = latest?.engagedDemographics;
    const showEngaged = hasAny(engagedDemo);
    const demo = demoTab === 'engaged' && showEngaged ? engagedDemo! : followerDemo;

    const history = useMemo(() => (
        [...snapshots].filter(s => typeof s.followers === 'number').reverse().map(s => ({ date: s.date, followers: s.followers }))
    ), [snapshots]);

    if (loading) return <div className="text-gray-400 py-10 text-center">Loading…</div>;
    if (error || !d) return (
        <div className="space-y-3">
            <button onClick={() => navigate('/instagram')} className="text-sm text-gray-400 hover:text-white">← All Instagram connections</button>
            <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-4 py-3 text-sm">{error || 'Not found'}</div>
        </div>
    );

    const c = d.creator || {};
    const media = d.media || [];
    const firstHist = history[0];
    const lastHist = history[history.length - 1];
    const change = firstHist && lastHist ? (lastHist.followers || 0) - (firstHist.followers || 0) : null;
    const pic = a.profilePictureUrl || c.profile_image;
    const MEDIA_COLS = 12;

    return (
        <div className="space-y-5">
            <button onClick={() => navigate('/instagram')} className="text-sm text-gray-400 hover:text-white">← All Instagram connections</button>

            {/* Profile header */}
            <div className="bg-dark-800 border border-dark-700 rounded-xl p-5">
                <div className="flex flex-col sm:flex-row gap-4">
                    {pic
                        ? <img src={pic} alt="" className="w-20 h-20 rounded-full object-cover flex-shrink-0" />
                        : <div className="w-20 h-20 rounded-full bg-dark-700 text-gray-300 flex items-center justify-center text-2xl font-bold flex-shrink-0">{(c.name || a.username || '?')[0]?.toUpperCase()}</div>}
                    <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                            <a href={`/influencers/${creatorId}`} onClick={e => { e.preventDefault(); navigate(`/influencers/${creatorId}`); }} className="text-xl font-bold text-white hover:text-primary">{c.name || a.name || '—'}</a>
                            {a.isConnected === false
                                ? <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-gray-500/15 text-gray-300">Disconnected</span>
                                : <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-500/15 text-emerald-300">Connected</span>}
                            {a.accountType && <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-violet-500/15 text-violet-300">{String(a.accountType).toLowerCase().replace(/_/g, ' ')}</span>}
                        </div>
                        <div className="text-sm text-gray-400 mt-0.5">
                            {a.username
                                ? <a href={`https://instagram.com/${a.username}`} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">@{a.username}</a>
                                : '—'}
                            {c.username ? <span className="text-gray-500"> · Collabscafe @{c.username}</span> : null}
                            {c.city ? <span className="text-gray-500"> · {c.city}</span> : null}
                            {c.approval_status ? <span className="text-gray-500"> · {c.approval_status}</span> : null}
                        </div>
                        {a.biography && <p className="text-sm text-gray-300 mt-2 whitespace-pre-line break-words">{a.biography}</p>}
                        {a.website && <a href={/^https?:\/\//.test(a.website) ? a.website : `https://${a.website}`} target="_blank" rel="noopener noreferrer" className="text-sm text-primary hover:underline break-all">{a.website}</a>}
                        <div className="flex flex-wrap gap-x-5 gap-y-1 mt-3 text-sm">
                            <div className="text-gray-400">Followers <span className="text-white font-semibold">{fmtNum(a.followers)}</span></div>
                            <div className="text-gray-400">Following <span className="text-white font-semibold">{fmtNum(a.follows)}</span></div>
                            <div className="text-gray-400">Posts <span className="text-white font-semibold">{fmtNum(a.mediaCount)}</span></div>
                        </div>
                        <div className="text-xs text-gray-500 mt-2">Connected {fmtDate(a.connectedAt)} · Last refreshed {fmtDateTime(a.fetchedAt)}</div>
                    </div>
                </div>
                {a.lastError && (
                    <div className="mt-4 bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-3 py-2 text-xs break-words">Last refresh error: {a.lastError}</div>
                )}
            </div>

            {/* 28-day totals */}
            <Card title="Last 28 days">
                {totals.length === 0
                    ? <div className="text-xs text-gray-500">No 28-day totals yet.</div>
                    : <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                        {totals.map(t => <Stat key={t.key} label={labelFor(t.key)} value={t.value} />)}
                    </div>}
            </Card>

            {/* Audience */}
            <Card
                title="Audience"
                right={showEngaged ? (
                    <div className="flex gap-1">
                        {(['followers', 'engaged'] as const).map(k => (
                            <button key={k} onClick={() => setDemoTab(k)} className={`px-2.5 py-1 rounded-lg text-xs font-semibold ${demoTab === k ? 'bg-primary text-white' : 'bg-dark-700 text-gray-300 hover:text-white'}`}>
                                {k === 'followers' ? 'Followers' : 'Engaged'}
                            </button>
                        ))}
                    </div>
                ) : undefined}
            >
                {!hasAny(demo)
                    ? <div className="text-xs text-gray-500">No audience data yet. Instagram only reports demographics for accounts with at least 100 followers.</div>
                    : <>
                        {demo.timeframe && <div className="text-[11px] text-gray-500 mb-3">Timeframe: {String(demo.timeframe).replace(/_/g, ' ')}</div>}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                            <Bars title="City" buckets={toBuckets(demo.city)} kind="other" />
                            <Bars title="Country" buckets={toBuckets(demo.country)} kind="other" />
                            <Bars title="Age" buckets={toBuckets(demo.age)} kind="age" />
                            <Bars title="Gender" buckets={toBuckets(demo.gender)} kind="gender" />
                        </div>
                    </>}
            </Card>

            {/* Follower history */}
            <Card
                title="Follower history"
                right={change !== null && history.length > 1 ? (
                    <span className={`text-xs font-semibold ${change >= 0 ? 'text-emerald-300' : 'text-red-300'}`}>{change >= 0 ? '+' : ''}{fmtNum(change)} since {fmtDate(firstHist.date)}</span>
                ) : undefined}
            >
                {history.length < 2
                    ? <div className="text-xs text-gray-500">{history.length === 1 ? `${fmtNum(history[0].followers)} followers on ${fmtDate(history[0].date)}. A chart appears after the next daily snapshot.` : 'No snapshots yet.'}</div>
                    : <ResponsiveContainer width="100%" height={220}>
                        <LineChart data={history} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
                            <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
                            <XAxis dataKey="date" tick={{ fill: '#9ca3af', fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                            <YAxis tick={{ fill: '#9ca3af', fontSize: 10 }} axisLine={false} tickLine={false} width={52} domain={['auto', 'auto']} tickFormatter={(v: any) => Number(v).toLocaleString('en-US')} />
                            <Tooltip contentStyle={{ background: '#1f2937', border: '1px solid #374151', borderRadius: 8, fontSize: 12 }} labelStyle={{ color: '#e5e7eb' }} formatter={(v: any) => [Number(v).toLocaleString('en-US'), 'Followers']} />
                            <Line type="monotone" dataKey="followers" stroke={PRIMARY} strokeWidth={2} dot={false} />
                        </LineChart>
                    </ResponsiveContainer>}
            </Card>

            {/* Posts */}
            <Card title={`Posts (${media.length})`}>
                {media.length === 0
                    ? <div className="text-xs text-gray-500">No posts stored yet.</div>
                    : <div className="overflow-x-auto -mx-4">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-left text-[11px] uppercase tracking-wider text-gray-500 border-b border-dark-700">
                                    <th className="px-4 py-2">Post</th>
                                    <th className="px-3 py-2">Type</th>
                                    <th className="px-3 py-2">Date</th>
                                    <th className="px-3 py-2 text-right">Views</th>
                                    <th className="px-3 py-2 text-right">Reach</th>
                                    <th className="px-3 py-2 text-right">Likes</th>
                                    <th className="px-3 py-2 text-right">Comments</th>
                                    <th className="px-3 py-2 text-right">Saves</th>
                                    <th className="px-3 py-2 text-right">Shares</th>
                                    <th className="px-3 py-2 text-right">Avg watch</th>
                                    <th className="px-3 py-2">Link</th>
                                    <th className="px-3 py-2">Readings</th>
                                </tr>
                            </thead>
                            <tbody>
                                {media.map(m => {
                                    const i = m.insights || {};
                                    const isReel = m.productType === 'REELS';
                                    const watch = isReel && typeof i.ig_reels_avg_watch_time === 'number' ? `${(i.ig_reels_avg_watch_time / 1000).toFixed(1)}s` : '—';
                                    const open = openMedia === m.mediaId;
                                    return (
                                        <React.Fragment key={m.mediaId}>
                                            <tr className="border-b border-dark-700/60 align-top">
                                                <td className="px-4 py-2">
                                                    <div className="flex gap-2.5 min-w-[220px] max-w-[320px]">
                                                        {m.thumbnailUrl
                                                            ? <img src={m.thumbnailUrl} alt="" loading="lazy" className="w-12 h-12 rounded object-cover flex-shrink-0 bg-dark-700" />
                                                            : <div className="w-12 h-12 rounded bg-dark-700 flex-shrink-0" />}
                                                        <div className="text-xs text-gray-300 line-clamp-3 break-words" title={m.caption || ''}>
                                                            {m.caption ? (m.caption.length > 120 ? m.caption.slice(0, 120) + '…' : m.caption) : <span className="text-gray-500">No caption</span>}
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${isReel ? 'bg-violet-500/15 text-violet-300' : m.productType === 'STORY' ? 'bg-amber-500/15 text-amber-300' : 'bg-sky-500/15 text-sky-300'}`}>
                                                        {m.productType || m.mediaType || '—'}
                                                    </span>
                                                </td>
                                                <td className="px-3 py-2 text-gray-400 whitespace-nowrap">{fmtDate(m.timestamp)}</td>
                                                <td className="px-3 py-2 text-right font-mono text-gray-200">{fmtNum(i.views)}</td>
                                                <td className="px-3 py-2 text-right font-mono text-gray-300">{fmtNum(i.reach)}</td>
                                                <td className="px-3 py-2 text-right font-mono text-gray-300">{fmtNum(i.likes ?? m.likeCount)}</td>
                                                <td className="px-3 py-2 text-right font-mono text-gray-300">{fmtNum(i.comments ?? m.commentsCount)}</td>
                                                <td className="px-3 py-2 text-right font-mono text-gray-300">{fmtNum(i.saved)}</td>
                                                <td className="px-3 py-2 text-right font-mono text-gray-300">{fmtNum(i.shares)}</td>
                                                <td className="px-3 py-2 text-right font-mono text-gray-300">{watch}</td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                    {m.permalink ? <a href={m.permalink} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline text-xs">Open</a> : <span className="text-gray-500">—</span>}
                                                </td>
                                                <td className="px-3 py-2 whitespace-nowrap">
                                                    <button onClick={() => setOpenMedia(open ? null : m.mediaId)} className="text-xs text-gray-400 hover:text-white">{open ? 'Hide' : 'Show'}</button>
                                                </td>
                                            </tr>
                                            {open && <MediaHistory mediaId={m.mediaId} colSpan={MEDIA_COLS} />}
                                        </React.Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>}
            </Card>
        </div>
    );
};

export default InstagramDetail;
