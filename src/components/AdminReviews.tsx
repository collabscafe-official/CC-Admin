// AdminReviews: creator reviews left by brands after approved work (2026-12-30).
// Creators can report a review from the creator portal; reports land here
// (and in the NOTIFY_EMAIL inbox). Hide removes it from the public profile and
// the average; Keep leaves it up and tells the creator it was reviewed.
//
// Data: POST /admin/reviews/list { filter, page }, POST /admin/reviews/update
// { review_id, action: hide|keep|unhide, admin_note }. Super admin only.

import React, { useEffect, useState } from 'react';
import collabs from '../config/collabs';
import { formatDateTime, RefreshButton } from './AdminCollabs';

interface Review {
    _id: string;
    creator: { _id: string; name: string; username: string };
    brand: { _id: string; name: string };
    source: 'order' | 'partner_campaign';
    order_id: string | null;
    campaign_id: string | null;
    work_title: string;
    rating: number;
    comment: string;
    status: 'published' | 'hidden';
    report_status: 'none' | 'reported' | 'kept' | 'hidden';
    report: { reason: string; note?: string; at: string } | null;
    admin_note: string;
    created_at: string;
    moderated_at: string | null;
}

const FILTERS = [
    { key: 'reported', label: 'Reported' },
    { key: 'all', label: 'All' },
    { key: 'hidden', label: 'Hidden' },
];

const REASON_LABEL: Record<string, string> = {
    fake: 'Brand never worked with them',
    abusive: 'Abusive or offensive',
    wrong_creator: 'About someone else',
    personal_info: 'Shares personal information',
    other: 'Something else',
};

const Stars: React.FC<{ n: number }> = ({ n }) => (
    <span className="text-amber-400 tracking-tight" aria-label={`${n} out of 5`}>
        {'★'.repeat(n)}<span className="text-gray-600">{'★'.repeat(5 - n)}</span>
    </span>
);

const AdminReviews: React.FC = () => {
    const [filter, setFilter] = useState('reported');
    const [page, setPage] = useState(1);
    const [rows, setRows] = useState<Review[]>([]);
    const [total, setTotal] = useState(0);
    const [reportedCount, setReportedCount] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [busyId, setBusyId] = useState<string | null>(null);
    const [notes, setNotes] = useState<Record<string, string>>({});
    const [reloadKey, setReloadKey] = useState(0);
    const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
    const LIMIT = 50;

    useEffect(() => { setPage(1); }, [filter]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true); setError(null);
            try {
                const res = await collabs.post('/admin/reviews/list', { filter, page });
                if (cancelled) return;
                const d = res?.data?.data || {};
                setRows(d.reviews || []);
                setTotal(d.total || 0);
                setReportedCount(d.reported_count || 0);
                setUpdatedAt(new Date());
            } catch (err: any) {
                if (!cancelled) setError(err?.response?.data?.message || 'Failed to load reviews.');
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [filter, page, reloadKey]);

    const act = async (r: Review, action: 'hide' | 'keep' | 'unhide') => {
        setBusyId(r._id); setNotice(null); setError(null);
        try {
            await collabs.post('/admin/reviews/update', { review_id: r._id, action, admin_note: notes[r._id] ?? r.admin_note ?? '' });
            setNotice(action === 'hide' ? 'Review hidden from the profile.' : action === 'keep' ? 'Review kept on the profile.' : 'Review is back on the profile.');
            setReloadKey(k => k + 1);
        } catch (err: any) {
            setError(err?.response?.data?.message || 'Could not update the review.');
        } finally { setBusyId(null); }
    };

    const pages = Math.max(1, Math.ceil(total / LIMIT));

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-white">Reviews</h1>
                    <p className="text-sm text-gray-400 mt-1">Ratings brands left after approved work. Creators can report a review; hide it to remove it from their profile and average.</p>
                </div>
                <RefreshButton onClick={() => setReloadKey(k => k + 1)} busy={loading} at={updatedAt} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {FILTERS.map(f => (
                    <button key={f.key} onClick={() => setFilter(f.key)}
                        className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${filter === f.key ? 'bg-primary text-white' : 'bg-dark-800 text-gray-300 hover:bg-dark-700'}`}>
                        {f.label}{f.key === 'reported' && reportedCount > 0 ? <span className="ml-1.5 px-1.5 rounded bg-red-500/80 text-white text-xs">{reportedCount}</span> : null}
                    </button>
                ))}
            </div>

            {notice && <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 rounded-lg px-4 py-3 text-sm">{notice}</div>}
            {error && <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-4 py-3 text-sm">{error}</div>}

            {loading && rows.length === 0 ? (
                <div className="text-gray-400 py-10 text-center">Loading…</div>
            ) : rows.length === 0 ? (
                <div className="bg-dark-800 border border-dark-700 rounded-xl p-8 text-center text-gray-400 text-sm">
                    {filter === 'reported' ? 'No reported reviews. Nothing to check.' : filter === 'hidden' ? 'No hidden reviews.' : 'No reviews yet.'}
                </div>
            ) : (
                <div className="space-y-3">
                    {rows.map(r => (
                        <div key={r._id} className={`bg-dark-800 border rounded-xl p-4 space-y-3 ${r.report_status === 'reported' ? 'border-red-500/40' : 'border-dark-700'}`}>
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                                <Stars n={r.rating} />
                                <a href={`/influencers/${r.creator._id}`} className="text-white font-semibold hover:text-primary">{r.creator.name || '—'}</a>
                                <span className="text-gray-500">@{r.creator.username}</span>
                                <span className="text-gray-500">from</span>
                                <a href={`/brands/${r.brand._id}`} className="text-gray-200 hover:text-primary">{r.brand.name || '—'}</a>
                                <span className="text-gray-500">{r.source === 'partner_campaign' ? 'Partner campaign' : 'Order'}{r.work_title ? ` · ${r.work_title}` : ''}</span>
                                {r.order_id && <a href={`/orders/${r.order_id}`} className="text-xs text-primary hover:underline">Open order</a>}
                                <span className="ml-auto text-xs text-gray-500">{formatDateTime(r.created_at)}</span>
                            </div>

                            {r.comment ? <p className="text-gray-200 text-sm whitespace-pre-line">{r.comment}</p> : <p className="text-gray-500 text-sm italic">No comment, rating only.</p>}

                            <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className={`px-2 py-0.5 rounded ${r.status === 'published' ? 'bg-emerald-500/15 text-emerald-300' : 'bg-gray-500/15 text-gray-300'}`}>{r.status === 'published' ? 'On profile' : 'Hidden'}</span>
                                {r.report_status !== 'none' && (
                                    <span className={`px-2 py-0.5 rounded ${r.report_status === 'reported' ? 'bg-red-500/15 text-red-300' : 'bg-gray-500/15 text-gray-300'}`}>
                                        {r.report_status === 'reported' ? 'Reported by creator' : r.report_status === 'kept' ? 'Report checked: kept' : 'Report checked: hidden'}
                                    </span>
                                )}
                                {r.moderated_at && <span className="text-gray-500">Moderated {formatDateTime(r.moderated_at)}</span>}
                            </div>

                            {r.report && (
                                <div className="bg-red-500/5 border border-red-500/20 rounded-lg px-3 py-2 text-sm">
                                    <div className="text-red-300 font-semibold">Creator's report: {REASON_LABEL[r.report.reason] || r.report.reason}</div>
                                    {r.report.note && <div className="text-gray-300 mt-1 whitespace-pre-line">{r.report.note}</div>}
                                    <div className="text-xs text-gray-500 mt-1">{formatDateTime(r.report.at)}</div>
                                </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2">
                                <input
                                    value={notes[r._id] ?? r.admin_note ?? ''}
                                    onChange={e => setNotes(n => ({ ...n, [r._id]: e.target.value }))}
                                    placeholder="Internal note (optional, not shown to anyone)"
                                    className="flex-1 min-w-[200px] bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-primary"
                                />
                                {r.status === 'published' ? (
                                    <>
                                        <button disabled={busyId === r._id} onClick={() => act(r, 'hide')} className="px-3 py-2 rounded-lg text-sm font-semibold bg-red-600 hover:bg-red-500 text-white disabled:opacity-50">Hide from profile</button>
                                        {r.report_status === 'reported' && (
                                            <button disabled={busyId === r._id} onClick={() => act(r, 'keep')} className="px-3 py-2 rounded-lg text-sm font-semibold bg-dark-700 hover:bg-dark-600 text-gray-100 disabled:opacity-50">Keep</button>
                                        )}
                                    </>
                                ) : (
                                    <button disabled={busyId === r._id} onClick={() => act(r, 'unhide')} className="px-3 py-2 rounded-lg text-sm font-semibold bg-dark-700 hover:bg-dark-600 text-gray-100 disabled:opacity-50">Put back on profile</button>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            )}

            {pages > 1 && (
                <div className="flex items-center justify-center gap-3 text-sm">
                    <button disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="px-3 py-1.5 rounded-lg bg-dark-800 text-gray-300 disabled:opacity-40">Previous</button>
                    <span className="text-gray-400">Page {page} of {pages}</span>
                    <button disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="px-3 py-1.5 rounded-lg bg-dark-800 text-gray-300 disabled:opacity-40">Next</button>
                </div>
            )}
        </div>
    );
};

export default AdminReviews;
