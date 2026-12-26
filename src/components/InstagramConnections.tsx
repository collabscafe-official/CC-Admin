// InstagramConnections — creators who connected Instagram (Instagram Login)
// and the headline numbers we store for them.
//
// Data: POST /admin/instagram/list { search?, status?, page, limit }.
// Super admin only: hidden from team logins in the sidebar, the route is not in
// TEAM_PATHS (so App.tsx redirects team logins), and the server answers 403.
// Click a row → /instagram/:creatorId (full insights).

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import collabs from '../config/collabs';

export interface IgRow {
    creator_id: string;
    creator_name?: string;
    creator_username?: string;
    creator_image?: string;
    approval_status?: string;
    city?: string;
    ig_username?: string;
    followers?: number;
    follows?: number;
    media_count?: number;
    account_type?: string;
    reach_28?: number;
    views_28?: number;
    interactions_28?: number;
    is_connected?: boolean;
    connected_at?: string;
    disconnected_at?: string;
    fetched_at?: string;
    last_error?: string;
}
interface Summary { connected?: number; approved_creators?: number; approved_with_instagram?: number }

export function fmtNum(n?: number | null) {
    if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
    return Number(n).toLocaleString('en-US');
}
export function fmtDate(s?: string | null) {
    if (!s) return '—';
    const d = new Date(s);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
export function fmtDateTime(s?: string | null) {
    if (!s) return '—';
    const d = new Date(s);
    if (isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
export function igErrorMessage(err: any, fallback: string) {
    const status = err?.response?.status;
    if (status === 403) return 'Only the super admin can see Instagram insights.';
    if (!err?.response) return 'Network error: could not reach the server. Check your connection and try again.';
    return err?.response?.data?.message || fallback;
}

const STATUS_TABS: { key: 'connected' | 'disconnected' | 'all'; label: string }[] = [
    { key: 'connected', label: 'Connected' },
    { key: 'disconnected', label: 'Disconnected' },
    { key: 'all', label: 'All' },
];

const Avatar: React.FC<{ src?: string; name?: string }> = ({ src, name }) => (
    src
        ? <img src={src} alt="" className="w-8 h-8 rounded-full object-cover flex-shrink-0" />
        : <div className="w-8 h-8 rounded-full bg-dark-700 text-gray-300 flex items-center justify-center text-xs font-bold flex-shrink-0">{(name || '?')[0]?.toUpperCase()}</div>
);

const InstagramConnections: React.FC = () => {
    const navigate = useNavigate();
    const [rows, setRows] = useState<IgRow[]>([]);
    const [summary, setSummary] = useState<Summary>({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [status, setStatus] = useState<'connected' | 'disconnected' | 'all'>('connected');
    const [q, setQ] = useState('');
    const [debouncedQ, setDebouncedQ] = useState('');
    const [page, setPage] = useState(1);
    const [total, setTotal] = useState(0);
    const LIMIT = 25;

    useEffect(() => {
        const t = setTimeout(() => setDebouncedQ(q.trim()), 300);
        return () => clearTimeout(t);
    }, [q]);

    useEffect(() => { setPage(1); }, [status, debouncedQ]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            setError(null);
            try {
                const res = await collabs.post('/admin/instagram/list', { page, limit: LIMIT, status, ...(debouncedQ ? { search: debouncedQ } : {}) });
                if (cancelled) return;
                setRows(res?.data?.data || []);
                setSummary(res?.data?.summary || {});
                setTotal(res?.data?.pagination?.total || 0);
            } catch (err: any) {
                if (!cancelled) { setError(igErrorMessage(err, 'Failed to load Instagram connections.')); setRows([]); }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [page, status, debouncedQ]);

    const pages = Math.max(1, Math.ceil(total / LIMIT));
    const withIg = summary.approved_with_instagram ?? 0;
    const pct = withIg > 0 ? Math.round(((summary.connected ?? 0) / withIg) * 100) : null;
    const noneAtAll = !loading && !error && rows.length === 0 && !debouncedQ && status === 'connected' && !(summary.connected);

    return (
        <div className="space-y-5">
            <div>
                <h1 className="text-2xl font-bold text-white">Instagram</h1>
                <p className="text-sm text-gray-400 mt-1">Creators who connected Instagram, with the insights we pull for them.</p>
            </div>

            {/* Header counts */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="bg-dark-800 border border-dark-700 rounded-xl p-4">
                    <div className="text-[11px] uppercase tracking-wider text-gray-500 font-bold">Connected</div>
                    <div className="text-2xl font-bold text-white mt-1">{fmtNum(summary.connected ?? 0)}</div>
                    <div className="text-xs text-gray-500 mt-0.5">{pct === null ? '—' : `${pct}% of approved creators with Instagram`}</div>
                </div>
                <div className="bg-dark-800 border border-dark-700 rounded-xl p-4">
                    <div className="text-[11px] uppercase tracking-wider text-gray-500 font-bold">Approved creators with Instagram</div>
                    <div className="text-2xl font-bold text-white mt-1">{fmtNum(withIg)}</div>
                </div>
                <div className="bg-dark-800 border border-dark-700 rounded-xl p-4">
                    <div className="text-[11px] uppercase tracking-wider text-gray-500 font-bold">Approved creators</div>
                    <div className="text-2xl font-bold text-white mt-1">{fmtNum(summary.approved_creators ?? 0)}</div>
                </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {STATUS_TABS.map(t => (
                    <button
                        key={t.key}
                        onClick={() => setStatus(t.key)}
                        className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${status === t.key ? 'bg-primary text-white' : 'bg-dark-800 text-gray-300 hover:bg-dark-700'}`}
                    >
                        {t.label}
                    </button>
                ))}
                <input
                    value={q}
                    onChange={e => setQ(e.target.value)}
                    placeholder="Search creator or @instagram…"
                    className="ml-auto w-full sm:w-72 bg-dark-800 border border-dark-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-primary"
                />
            </div>

            {error && <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-4 py-3 text-sm">{error}</div>}

            <div className="bg-dark-800 border border-dark-700 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-[11px] uppercase tracking-wider text-gray-500 border-b border-dark-700">
                                <th className="px-4 py-3">Creator</th>
                                <th className="px-4 py-3">Instagram</th>
                                <th className="px-4 py-3 text-right">Followers</th>
                                <th className="px-4 py-3 text-right">Reach 28d</th>
                                <th className="px-4 py-3 text-right">Views 28d</th>
                                <th className="px-4 py-3">Account</th>
                                <th className="px-4 py-3">Connected</th>
                                <th className="px-4 py-3">Last refreshed</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading && rows.length === 0 && (
                                <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-500">Loading…</td></tr>
                            )}
                            {!loading && !error && rows.length === 0 && (
                                <tr><td colSpan={8} className="px-4 py-10 text-center text-gray-500">
                                    {noneAtAll ? 'No creators have connected Instagram yet.' : 'No creators match this filter.'}
                                </td></tr>
                            )}
                            {rows.map(r => (
                                <tr key={r.creator_id} onClick={() => navigate(`/instagram/${r.creator_id}`)} className="border-b border-dark-700/60 hover:bg-dark-700/40 cursor-pointer">
                                    <td className="px-4 py-3">
                                        <div className="flex items-center gap-2.5 min-w-[170px]">
                                            <Avatar src={r.creator_image} name={r.creator_name} />
                                            <div className="min-w-0">
                                                <a
                                                    href={`/influencers/${r.creator_id}`}
                                                    onClick={e => { e.preventDefault(); e.stopPropagation(); navigate(`/influencers/${r.creator_id}`); }}
                                                    className="text-gray-100 font-semibold truncate block hover:text-primary"
                                                >{r.creator_name || '—'}</a>
                                                <div className="text-[11px] text-gray-500 truncate">
                                                    {r.creator_username ? `@${r.creator_username}` : ''}{r.city ? ` · ${r.city}` : ''}{r.approval_status && r.approval_status !== 'approved' ? ` · ${r.approval_status}` : ''}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="px-4 py-3 whitespace-nowrap">
                                        {r.ig_username
                                            ? <a href={`https://instagram.com/${r.ig_username}`} target="_blank" rel="noopener noreferrer" onClick={e => e.stopPropagation()} className="text-primary hover:underline">@{r.ig_username}</a>
                                            : <span className="text-gray-500">—</span>}
                                        {r.is_connected === false && <span className="ml-2 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-gray-500/15 text-gray-300">Disconnected</span>}
                                        {r.last_error && <span title={r.last_error} className="ml-2 inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold bg-red-500/15 text-red-300">Error</span>}
                                    </td>
                                    <td className="px-4 py-3 text-right text-gray-200 font-mono">{fmtNum(r.followers)}</td>
                                    <td className="px-4 py-3 text-right text-gray-300 font-mono">{fmtNum(r.reach_28)}</td>
                                    <td className="px-4 py-3 text-right text-gray-300 font-mono">{fmtNum(r.views_28)}</td>
                                    <td className="px-4 py-3 text-gray-400 whitespace-nowrap">{r.account_type ? r.account_type.toLowerCase().replace(/_/g, ' ') : '—'}</td>
                                    <td className="px-4 py-3 text-gray-400 whitespace-nowrap">{fmtDate(r.connected_at)}</td>
                                    <td className="px-4 py-3 text-gray-400 whitespace-nowrap">{fmtDateTime(r.fetched_at)}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>

            {pages > 1 && (
                <div className="flex items-center justify-end gap-2 text-sm">
                    <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded bg-dark-800 text-gray-300 disabled:opacity-40">Previous</button>
                    <span className="text-gray-400">Page {page} of {pages}</span>
                    <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded bg-dark-800 text-gray-300 disabled:opacity-40">Next</button>
                </div>
            )}
        </div>
    );
};

export default InstagramConnections;
