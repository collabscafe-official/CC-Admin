// AdminFinance: what Collabscafe made and what creators get, per order (31 Dec 2026).
// Brand paid (order total) = creator share + Collabscafe fee. PayFast's cut isn't stored, so it is
// estimated (server: FINANCE_PAYFAST_FEE_PCT, default 4.2% of what the brand paid, PayFast only).
// Collabscafe net = brand paid - creator share - PayFast fee.
// Data: POST /admin/finance/summary { from?, to? }. Payout owners only (PAYOUT_PAYER_EMAILS).

import React, { useEffect, useMemo, useState } from 'react';
import collabs from '../config/collabs';
import { formatDateTime, RefreshButton } from './AdminCollabs';

type CreatorStatus = 'paid' | 'requested' | 'on_hold' | 'owed' | 'in_progress' | 'cancelled';
interface Item {
    _id: string; title: string; amount: number; fulfillment_status: string; creator_status: CreatorStatus;
    creator: { _id: string; name: string }; approved_at: string | null; before_payouts: boolean;
    paid_at: string | null; bank_ref: string;
}
interface Order {
    _id: string; date: string; brand: { _id: string; name: string }; source: 'payfast' | 'bank_transfer' | 'unknown';
    transaction_id: string; partner_campaign: boolean; test: boolean;
    brand_paid: number; creator_share: number; cc_fee: number; cc_fee_pct: number | null; payfast_fee: number; cc_net: number;
    items: Item[];
}
interface Totals {
    orders: number; brand_paid: number; creator_share: number; cc_fee: number; payfast_fee: number; cc_net: number;
    paid_to_creators: number; requested: number; owed: number; in_progress: number; cancelled: number; test_orders: number;
    by_source: { payfast: number; bank_transfer: number; unknown: number };
}
interface Summary { payfast_fee_pct: number; totals: Totals; orders: Order[] }

const pkr = (n: number) => 'PKR ' + Math.round(Number(n || 0)).toLocaleString('en-US');
const ymd = (d: Date) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const input = 'bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-sm text-gray-200 focus:outline-none focus:border-primary';

const STATUS: Record<CreatorStatus, { label: string; cls: string }> = {
    paid: { label: 'Paid', cls: 'bg-emerald-500/15 text-emerald-300' },
    requested: { label: 'Requested', cls: 'bg-amber-500/15 text-amber-300' },
    on_hold: { label: 'On hold', cls: 'bg-gray-500/15 text-gray-300' },
    owed: { label: 'Owed', cls: 'bg-red-500/15 text-red-300' },
    in_progress: { label: 'In progress', cls: 'bg-sky-500/15 text-sky-300' },
    cancelled: { label: 'Cancelled', cls: 'bg-gray-500/15 text-gray-400' },
};
const SOURCE = { payfast: 'PayFast', bank_transfer: 'Bank transfer', unknown: '—' };

function presets() {
    const now = new Date();
    const mStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const lmStart = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lmEnd = new Date(now.getFullYear(), now.getMonth(), 0);
    return [
        { key: 'all', label: 'All time', from: '', to: '' },
        { key: 'month', label: 'This month', from: ymd(mStart), to: ymd(now) },
        { key: 'last', label: 'Last month', from: ymd(lmStart), to: ymd(lmEnd) },
        { key: 'year', label: 'This year', from: `${now.getFullYear()}-01-01`, to: ymd(now) },
    ];
}

function toCsv(orders: Order[]) {
    const esc = (v: any) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const head = ['Date', 'Order', 'Brand', 'Creators', 'Paid via', 'Transaction', 'Brand paid', 'Creator share', 'Collabscafe fee', 'PayFast fee (est.)', 'Collabscafe net', 'Creator payout', 'Test order'];
    const lines = orders.map(o => [
        ymd(new Date(o.date)), o._id, o.brand.name, o.items.map(i => i.creator.name).join('; '), SOURCE[o.source], o.transaction_id,
        o.brand_paid, o.creator_share, o.cc_fee, o.payfast_fee, o.cc_net,
        o.items.map(i => `${i.creator.name}: ${STATUS[i.creator_status].label}${i.bank_ref ? ` (ref ${i.bank_ref})` : ''}`).join('; '),
        o.test ? 'yes' : '',
    ].map(esc).join(','));
    return [head.join(','), ...lines].join('\n');
}

const Card: React.FC<{ label: string; value: string; note?: string; tone?: string }> = ({ label, value, note, tone }) => (
    <div className="bg-dark-800 border border-dark-700 rounded-xl p-4">
        <div className="text-xs text-gray-400">{label}</div>
        <div className={`text-xl font-bold tabular-nums mt-1 ${tone || 'text-white'}`}>{value}</div>
        {note && <div className="text-xs text-gray-500 mt-1 leading-snug">{note}</div>}
    </div>
);

const AdminFinance: React.FC = () => {
    const PRESETS = useMemo(presets, []);
    const [preset, setPreset] = useState('all');
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [showTest, setShowTest] = useState(false);
    const [data, setData] = useState<Summary | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
    const [open, setOpen] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true); setError(null);
            try {
                const res = await collabs.post('/admin/finance/summary', { from: from || undefined, to: to || undefined });
                if (cancelled) return;
                setData(res?.data?.data || null);
                setUpdatedAt(new Date());
            } catch (e: any) {
                if (!cancelled) setError(e?.response?.data?.message || 'Failed to load finance.');
            } finally { if (!cancelled) setLoading(false); }
        })();
        return () => { cancelled = true; };
    }, [from, to, reloadKey]);

    const pick = (k: string) => { const p = PRESETS.find(x => x.key === k)!; setPreset(k); setFrom(p.from); setTo(p.to); };
    const orders = (data?.orders || []).filter(o => showTest || !o.test);
    const t = data?.totals;
    const pct = data?.payfast_fee_pct ?? 4.2;

    const download = () => {
        const blob = new Blob([toCsv(orders)], { type: 'text/csv;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = `collabscafe-finance-${from || 'start'}-to-${to || ymd(new Date())}.csv`;
        a.click();
        URL.revokeObjectURL(a.href);
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h1 className="text-2xl font-bold text-white">Finance</h1>
                    <p className="text-sm text-gray-400 mt-1">Every paid order: what the brand paid, what the creator gets, our fee, the PayFast cut and what Collabscafe keeps. Test orders are left out of the totals.</p>
                </div>
                <RefreshButton onClick={() => setReloadKey(k => k + 1)} busy={loading} at={updatedAt} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {PRESETS.map(p => (
                    <button key={p.key} onClick={() => pick(p.key)}
                        className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${preset === p.key ? 'bg-primary text-white' : 'bg-dark-800 text-gray-300 hover:bg-dark-700'}`}>
                        {p.label}
                    </button>
                ))}
                <div className="flex items-center gap-2">
                    <input type="date" value={from} onChange={e => { setPreset('custom'); setFrom(e.target.value); }} className={input} aria-label="From" />
                    <span className="text-gray-500 text-sm">to</span>
                    <input type="date" value={to} onChange={e => { setPreset('custom'); setTo(e.target.value); }} className={input} aria-label="To" />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-300 ml-auto">
                    <input type="checkbox" checked={showTest} onChange={e => setShowTest(e.target.checked)} />
                    Show test orders{t?.test_orders ? ` (${t.test_orders})` : ''}
                </label>
                <button onClick={download} disabled={!orders.length} className="px-3 py-2 rounded-lg text-sm font-semibold bg-dark-700 hover:bg-dark-600 text-gray-100 disabled:opacity-50">Download CSV</button>
            </div>

            {error && <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-4 py-3 text-sm">{error}</div>}

            {t && (
                <>
                    <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
                        <Card label="Brands paid" value={pkr(t.brand_paid)} note={`${t.orders} order${t.orders === 1 ? '' : 's'} · PayFast ${pkr(t.by_source.payfast)} · bank ${pkr(t.by_source.bank_transfer)}`} />
                        <Card label="Creators' share" value={pkr(t.creator_share)} />
                        <Card label="Collabscafe fee" value={pkr(t.cc_fee)} note="Platform fee charged to brands" />
                        <Card label={`PayFast fee (est. ${pct}%)`} value={pkr(t.payfast_fee)} note="PayFast payments only" tone="text-amber-300" />
                        <Card label="Collabscafe net" value={pkr(t.cc_net)} note="Brands paid − creators − PayFast" tone="text-emerald-300" />
                    </div>
                    <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
                        <Card label="Paid to creators" value={pkr(t.paid_to_creators)} />
                        <Card label="Owed to creators" value={pkr(t.owed + t.requested)} note={t.requested ? `${pkr(t.requested)} requested, ${pkr(t.owed)} not requested yet` : 'Approved work not paid yet'} tone={t.owed + t.requested > 0 ? 'text-red-300' : 'text-white'} />
                        <Card label="Creators: work in progress" value={pkr(t.in_progress)} note="Paid by the brand, not approved yet" />
                        <Card label="Cancelled items" value={pkr(t.cancelled)} />
                    </div>
                </>
            )}

            {loading && !data ? (
                <div className="text-gray-400 py-10 text-center">Loading…</div>
            ) : orders.length === 0 ? (
                <div className="bg-dark-800 border border-dark-700 rounded-xl p-8 text-center text-gray-400 text-sm">No paid orders in this period.</div>
            ) : (
                <div className="bg-dark-800 border border-dark-700 rounded-xl overflow-x-auto">
                    <table className="w-full text-sm min-w-[980px]">
                        <thead>
                            <tr className="text-left text-xs text-gray-400 border-b border-dark-700">
                                <th className="px-3 py-2 font-medium">Date</th>
                                <th className="px-3 py-2 font-medium">Brand</th>
                                <th className="px-3 py-2 font-medium">Creator</th>
                                <th className="px-3 py-2 font-medium">Paid via</th>
                                <th className="px-3 py-2 font-medium text-right whitespace-nowrap">Brand paid</th>
                                <th className="px-3 py-2 font-medium text-right whitespace-nowrap">Creator gets</th>
                                <th className="px-3 py-2 font-medium text-right whitespace-nowrap">Our fee</th>
                                <th className="px-3 py-2 font-medium text-right whitespace-nowrap">PayFast</th>
                                <th className="px-3 py-2 font-medium text-right whitespace-nowrap">We keep</th>
                                <th className="px-3 py-2 font-medium">Creator payout</th>
                            </tr>
                        </thead>
                        <tbody>
                            {orders.map(o => (
                                <React.Fragment key={o._id}>
                                    <tr onClick={() => setOpen(open === o._id ? null : o._id)} className={`border-b border-dark-700/60 cursor-pointer hover:bg-dark-700/40 ${o.test ? 'opacity-60' : ''}`}>
                                        <td className="px-3 py-2 text-gray-300 whitespace-nowrap">{formatDateTime(o.date)}</td>
                                        <td className="px-3 py-2 text-white">{o.brand.name || '—'}{o.test && <span className="ml-2 px-1.5 rounded text-xs bg-gray-500/20 text-gray-300">test</span>}{o.partner_campaign && <span className="ml-2 px-1.5 rounded text-xs bg-violet-500/15 text-violet-300">campaign</span>}</td>
                                        <td className="px-3 py-2 text-gray-200">{o.items.map(i => i.creator.name).filter(Boolean).join(', ') || '—'}</td>
                                        <td className="px-3 py-2 text-gray-300">{SOURCE[o.source]}</td>
                                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-white">{pkr(o.brand_paid)}</td>
                                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-gray-200">{pkr(o.creator_share)}</td>
                                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-gray-200">{pkr(o.cc_fee)}{o.cc_fee_pct ? <span className="text-xs text-gray-500"> ({o.cc_fee_pct}%)</span> : null}</td>
                                        <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-amber-300">{o.payfast_fee ? pkr(o.payfast_fee) : '—'}</td>
                                        <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap font-semibold ${o.cc_net < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{pkr(o.cc_net)}</td>
                                        <td className="px-3 py-2">
                                            <div className="flex flex-wrap gap-1">
                                                {o.items.map(i => <span key={i._id} className={`px-2 py-0.5 rounded text-xs ${STATUS[i.creator_status].cls}`}>{STATUS[i.creator_status].label}</span>)}
                                            </div>
                                        </td>
                                    </tr>
                                    {open === o._id && (
                                        <tr className="border-b border-dark-700/60 bg-dark-900/50">
                                            <td colSpan={10} className="px-4 py-3">
                                                <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-400 mb-2">
                                                    <span>Order <a href={`/orders/${o._id}`} className="text-primary hover:underline">{o._id.slice(-8).toUpperCase()}</a></span>
                                                    {o.transaction_id && <span>{o.source === 'bank_transfer' ? 'Bank ref' : 'PayFast'} {o.transaction_id}</span>}
                                                </div>
                                                <ul className="space-y-1">
                                                    {o.items.map(i => (
                                                        <li key={i._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                                                            <a href={`/influencers/${i.creator._id}`} className="text-white hover:text-primary">{i.creator.name || '—'}</a>
                                                            <span className="text-gray-300">{i.title}</span>
                                                            <span className="tabular-nums text-gray-200">{pkr(i.amount)}</span>
                                                            <span className={`px-2 py-0.5 rounded text-xs ${STATUS[i.creator_status].cls}`}>{STATUS[i.creator_status].label}</span>
                                                            {i.paid_at && <span className="text-xs text-gray-400">Paid {formatDateTime(i.paid_at)}{i.bank_ref ? ` · ref ${i.bank_ref}` : ''}</span>}
                                                            {i.approved_at && i.creator_status !== 'paid' && <span className="text-xs text-gray-500">Approved {formatDateTime(i.approved_at)}</span>}
                                                            {i.before_payouts && <span className="text-xs text-amber-300">Approved before payouts went live: check if it was paid by hand</span>}
                                                        </li>
                                                    ))}
                                                </ul>
                                            </td>
                                        </tr>
                                    )}
                                </React.Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
            <p className="text-xs text-gray-500">PayFast doesn't send its fee to us, so it's estimated at {pct}% of what the brand paid (check against the PayFast settlement report). Bank transfers have no gateway fee.</p>
        </div>
    );
};

export default AdminFinance;
