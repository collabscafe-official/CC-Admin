// AdminFinance: everything about money in one place (31 Dec 2026, Mudassir: "everything related
// to finance is in 1 tab"). Tabs:
//   Overview  totals for the period + creators we owe right now
//   Orders    every paid order: order status, brand paid, what the creator earned, our fee,
//             PayFast cut, what we keep, and whether the creator's payout is due
//   Payouts   the payout queue (AdminPayouts, embedded; /payouts redirects here)
// Brand paid (order total) = creator share + Collabscafe fee. PayFast's cut isn't stored, so it is
// estimated (server: FINANCE_PAYFAST_FEE_PCT, default 4.2% of what the brand paid, PayFast only).
// Collabscafe net = brand paid - creator share - PayFast fee.
// Data: POST /admin/finance/summary { from?, to? }. Payout owners only (PAYOUT_PAYER_EMAILS).

import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import collabs from '../config/collabs';
import { formatDateTime, RefreshButton } from './AdminCollabs';
import AdminPayouts from './AdminPayouts';

type CreatorStatus = 'paid' | 'requested' | 'on_hold' | 'owed' | 'in_progress' | 'cancelled';
interface Item {
    _id: string; title: string; amount: number; fulfillment_status: string; creator_status: CreatorStatus;
    creator: { _id: string; name: string }; approved_at: string | null; before_payouts: boolean;
    paid_at: string | null; bank_ref: string;
}
interface Order {
    _id: string; date: string; brand: { _id: string; name: string }; source: 'payfast' | 'bank_transfer' | 'unknown';
    transaction_id: string; partner_campaign: boolean; test: boolean; status?: string;
    brand_paid: number; creator_share: number; cc_fee: number; cc_fee_pct: number | null; payfast_fee: number; cc_net: number;
    items: Item[];
}
interface Totals {
    orders: number; brand_paid: number; creator_share: number; cc_fee: number; payfast_fee: number; cc_net: number;
    paid_to_creators: number; requested: number; owed: number; in_progress: number; cancelled: number; test_orders: number;
    by_source: { payfast: number; bank_transfer: number; unknown: number };
}
interface Summary { payfast_fee_pct: number; totals: Totals; orders: Order[] }

const num = (n: number) => Math.round(Number(n || 0)).toLocaleString('en-US');
const pkr = (n: number) => 'PKR ' + num(n);
const ymd = (d: Date) => { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); };
const input = 'bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-primary';
const chip = (on: boolean) => `px-3 py-1.5 rounded-lg text-sm font-semibold transition ${on ? 'bg-primary text-white' : 'bg-dark-800 text-gray-300 hover:bg-dark-700'}`;

// Creator payout, in plain words: Due = approved and not paid; Not due yet = work in progress.
const STATUS: Record<CreatorStatus, { label: string; cls: string }> = {
    paid: { label: 'Paid', cls: 'bg-emerald-500/15 text-emerald-300' },
    requested: { label: 'Requested', cls: 'bg-amber-500/15 text-amber-300' },
    on_hold: { label: 'On hold', cls: 'bg-gray-500/15 text-gray-300' },
    owed: { label: 'Due', cls: 'bg-red-500/15 text-red-300' },
    in_progress: { label: 'Not due yet', cls: 'bg-sky-500/15 text-sky-300' },
    cancelled: { label: 'Cancelled', cls: 'bg-gray-500/15 text-gray-400' },
};
const SOURCE = { payfast: 'PayFast', bank_transfer: 'Bank transfer', unknown: '—' };
const ORDER_STATUS: Record<string, string> = {
    pending: 'Pending', in_progress: 'In progress', 'in-progress': 'In progress', delivered: 'Delivered', completed: 'Completed',
    approved: 'Approved', cancelled: 'Cancelled', disputed: 'Disputed', refunded: 'Refunded', revision: 'Revision',
};
const orderStatus = (s?: string) => !s ? '—' : ORDER_STATUS[s.toLowerCase()] || s.replace(/[_-]/g, ' ').replace(/^\w/, c => c.toUpperCase());

const PAYOUT_FILTERS = [
    { key: 'all', label: 'All' },
    { key: 'owed', label: 'Payout due' },
    { key: 'requested', label: 'Requested / on hold' },
    { key: 'paid', label: 'Paid' },
    { key: 'in_progress', label: 'Not due yet' },
];
const matchesPayout = (o: Order, f: string) => f === 'all' || o.items.some(i => f === 'requested' ? (i.creator_status === 'requested' || i.creator_status === 'on_hold') : i.creator_status === f);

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
    const head = ['Date', 'Order', 'Order status', 'Brand', 'Creator', 'Collab', 'Paid via', 'Transaction', 'Brand paid (order)', 'Creator earned', 'Collabscafe fee (order)', 'PayFast fee est. (order)', 'Collabscafe keeps (order)', 'Creator payout', 'Paid on', 'Bank ref', 'Test order'];
    const lines: string[] = [];
    for (const o of orders) {
        const rows = o.items.length ? o.items : [null];
        rows.forEach((i, n) => lines.push([
            ymd(new Date(o.date)), o._id, orderStatus(o.status), o.brand.name, i?.creator.name, i?.title, SOURCE[o.source], o.transaction_id,
            n === 0 ? o.brand_paid : '', i?.amount ?? '', n === 0 ? o.cc_fee : '', n === 0 ? o.payfast_fee : '', n === 0 ? o.cc_net : '',
            i ? STATUS[i.creator_status].label : '', i?.paid_at ? ymd(new Date(i.paid_at)) : '', i?.bank_ref, o.test ? 'yes' : '',
        ].map(esc).join(',')));
    }
    return [head.join(','), ...lines].join('\n');
}

const Card: React.FC<{ label: string; value: string; note?: string; tone?: string; onClick?: () => void }> = ({ label, value, note, tone, onClick }) => (
    <div onClick={onClick} className={`bg-dark-800 border border-dark-700 rounded-xl p-4 ${onClick ? 'cursor-pointer hover:border-primary/60' : ''}`}>
        <div className="text-xs text-gray-400">{label}</div>
        <div className={`text-xl font-bold tabular-nums mt-1 ${tone || 'text-white'}`}>{value}</div>
        {note && <div className="text-xs text-gray-500 mt-1 leading-snug">{note}</div>}
    </div>
);
const Badge: React.FC<{ s: CreatorStatus }> = ({ s }) => <span className={`px-2 py-0.5 rounded text-xs whitespace-nowrap ${STATUS[s].cls}`}>{STATUS[s].label}</span>;
const Tags: React.FC<{ o: Order }> = ({ o }) => (
    <>
        {o.test && <span className="ml-2 px-1.5 rounded text-xs bg-gray-500/20 text-gray-300">test</span>}
        {o.partner_campaign && <span className="ml-2 px-1.5 rounded text-xs bg-violet-500/15 text-violet-300">campaign</span>}
    </>
);

// One line per collab inside an order: what the creator earned and where their payout stands.
const ItemLines: React.FC<{ o: Order }> = ({ o }) => (
    <div className="space-y-2">
        <div className="flex flex-wrap gap-x-6 gap-y-1 text-xs text-gray-400">
            <span>Order <a href={`/orders/${o._id}`} className="text-primary hover:underline">{o._id.slice(-8).toUpperCase()}</a></span>
            <span>Status {orderStatus(o.status)}</span>
            {o.transaction_id && <span>{o.source === 'bank_transfer' ? 'Bank ref' : 'PayFast'} {o.transaction_id}</span>}
            <span>Brand paid {pkr(o.brand_paid)} = creators {pkr(o.creator_share)} + our fee {pkr(o.cc_fee)}{o.cc_fee_pct ? ` (${o.cc_fee_pct}%)` : ''}{o.payfast_fee ? ` · PayFast takes ~${pkr(o.payfast_fee)}` : ''} · we keep {pkr(o.cc_net)}</span>
        </div>
        <ul className="space-y-1.5">
            {o.items.map(i => (
                <li key={i._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                    <a href={`/influencers/${i.creator._id}`} className="text-white hover:text-primary">{i.creator.name || '—'}</a>
                    <span className="text-gray-300">{i.title}</span>
                    <span className="text-xs text-gray-500">work: {orderStatus(i.fulfillment_status)}</span>
                    <span className="tabular-nums text-gray-200">earns {pkr(i.amount)}</span>
                    <Badge s={i.creator_status} />
                    {i.paid_at && <span className="text-xs text-gray-400">Paid {formatDateTime(i.paid_at)}{i.bank_ref ? ` · ref ${i.bank_ref}` : ''}</span>}
                    {i.approved_at && i.creator_status !== 'paid' && <span className="text-xs text-gray-500">Approved {formatDateTime(i.approved_at)}</span>}
                    {i.before_payouts && <span className="text-xs text-amber-300">Approved before payouts went live: check if it was paid by hand</span>}
                </li>
            ))}
        </ul>
    </div>
);

const OrdersTab: React.FC<{ orders: Order[] }> = ({ orders }) => {
    const [pf, setPf] = useState('all');
    const [q, setQ] = useState('');
    const [open, setOpen] = useState<string | null>(null);
    const needle = q.trim().toLowerCase();
    const rows = orders.filter(o => matchesPayout(o, pf) && (!needle
        || o.brand.name.toLowerCase().includes(needle) || o._id.toLowerCase().includes(needle)
        || o.items.some(i => i.creator.name.toLowerCase().includes(needle))));
    const count = (k: string) => orders.filter(o => matchesPayout(o, k)).length;

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
                {PAYOUT_FILTERS.map(f => (
                    <button key={f.key} onClick={() => setPf(f.key)} className={chip(pf === f.key)}>
                        {f.label} <span className="opacity-70 text-xs">{count(f.key)}</span>
                    </button>
                ))}
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search brand, creator or order" className={`${input} w-full sm:w-64 sm:ml-auto`} />
            </div>

            {rows.length === 0 ? (
                <div className="bg-dark-800 border border-dark-700 rounded-xl p-8 text-center text-gray-400 text-sm">No orders match.</div>
            ) : (
                <>
                    {/* Phones: one card per order */}
                    <div className="space-y-3 md:hidden">
                        {rows.map(o => (
                            <div key={o._id} className={`bg-dark-800 border border-dark-700 rounded-xl p-4 space-y-3 ${o.test ? 'opacity-60' : ''}`}>
                                <div className="flex items-start justify-between gap-3">
                                    <div>
                                        <div className="text-white font-semibold">{o.brand.name || '—'}<Tags o={o} /></div>
                                        <div className="text-xs text-gray-500">{formatDateTime(o.date)} · {SOURCE[o.source]} · {orderStatus(o.status)}</div>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <div className="text-white font-bold tabular-nums whitespace-nowrap">{pkr(o.brand_paid)}</div>
                                        <div className={`text-xs tabular-nums whitespace-nowrap ${o.cc_net < 0 ? 'text-red-300' : 'text-emerald-300'}`}>we keep {pkr(o.cc_net)}</div>
                                    </div>
                                </div>
                                <ul className="space-y-1.5">
                                    {o.items.map(i => (
                                        <li key={i._id} className="flex items-center justify-between gap-2 text-sm">
                                            <span className="text-gray-200 truncate">{i.creator.name || '—'}</span>
                                            <span className="flex items-center gap-2 shrink-0"><span className="tabular-nums text-gray-300">{pkr(i.amount)}</span><Badge s={i.creator_status} /></span>
                                        </li>
                                    ))}
                                </ul>
                                <div className="grid grid-cols-2 gap-2 text-xs text-gray-400">
                                    <span>Our fee <span className="text-gray-200 tabular-nums">{pkr(o.cc_fee)}</span></span>
                                    <span>PayFast <span className="text-amber-300 tabular-nums">{o.payfast_fee ? pkr(o.payfast_fee) : '—'}</span></span>
                                </div>
                                <a href={`/orders/${o._id}`} className="text-xs text-primary hover:underline">Open order {o._id.slice(-8).toUpperCase()}</a>
                            </div>
                        ))}
                    </div>

                    {/* Desktop: table, click a row for each collab */}
                    <div className="hidden md:block bg-dark-800 border border-dark-700 rounded-xl overflow-x-auto">
                        <table className="w-full text-sm min-w-[960px]">
                            <thead>
                                <tr className="text-left text-xs text-gray-400 border-b border-dark-700">
                                    <th className="px-3 py-2 font-medium">Date</th>
                                    <th className="px-3 py-2 font-medium">Brand</th>
                                    <th className="px-3 py-2 font-medium">Creator</th>
                                    <th className="px-3 py-2 font-medium">Status</th>
                                    <th className="px-3 py-2 font-medium text-right whitespace-nowrap">Brand paid <span className="text-gray-500">PKR</span></th>
                                    <th className="px-3 py-2 font-medium text-right whitespace-nowrap">Creator earned</th>
                                    <th className="px-3 py-2 font-medium text-right whitespace-nowrap">Our fee</th>
                                    <th className="px-3 py-2 font-medium text-right whitespace-nowrap">PayFast</th>
                                    <th className="px-3 py-2 font-medium text-right whitespace-nowrap">We keep</th>
                                    <th className="px-3 py-2 font-medium">Payout</th>
                                </tr>
                            </thead>
                            <tbody>
                                {rows.map(o => (
                                    <React.Fragment key={o._id}>
                                        <tr onClick={() => setOpen(open === o._id ? null : o._id)} className={`border-b border-dark-700/60 cursor-pointer hover:bg-dark-700/40 align-top ${o.test ? 'opacity-60' : ''}`}>
                                            <td className="px-3 py-2 text-gray-300 whitespace-nowrap">{formatDateTime(o.date)}<div className="text-xs text-gray-500">{SOURCE[o.source]}</div></td>
                                            <td className="px-3 py-2 text-white whitespace-nowrap">{o.brand.name || '—'}<Tags o={o} /></td>
                                            <td className="px-3 py-2 text-gray-200">{o.items.map(i => <div key={i._id} className="whitespace-nowrap">{i.creator.name || '—'}</div>)}</td>
                                            <td className="px-3 py-2 text-gray-300 whitespace-nowrap">{orderStatus(o.status)}</td>
                                            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-white">{num(o.brand_paid)}</td>
                                            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-gray-200">{o.items.length > 1 ? o.items.map(i => <div key={i._id}>{num(i.amount)}</div>) : num(o.creator_share)}</td>
                                            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-gray-200">{num(o.cc_fee)}</td>
                                            <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap text-amber-300">{o.payfast_fee ? num(o.payfast_fee) : '—'}</td>
                                            <td className={`px-3 py-2 text-right tabular-nums whitespace-nowrap font-semibold ${o.cc_net < 0 ? 'text-red-300' : 'text-emerald-300'}`}>{num(o.cc_net)}</td>
                                            <td className="px-3 py-2">{o.items.map(i => <div key={i._id} className="leading-6"><Badge s={i.creator_status} /></div>)}</td>
                                        </tr>
                                        {open === o._id && (
                                            <tr className="border-b border-dark-700/60 bg-dark-900/50">
                                                <td colSpan={10} className="px-4 py-3"><ItemLines o={o} /></td>
                                            </tr>
                                        )}
                                    </React.Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </>
            )}
        </div>
    );
};

// Creators with approved work that isn't paid yet, biggest first.
const OwedList: React.FC<{ orders: Order[]; goPayouts: () => void }> = ({ orders, goPayouts }) => {
    const owed = useMemo(() => {
        const by: Record<string, { id: string; name: string; due: number; requested: number; oldest: string | null }> = {};
        for (const o of orders) {
            if (o.test) continue;
            for (const i of o.items) {
                if (!['owed', 'requested', 'on_hold'].includes(i.creator_status)) continue;
                const k = String(i.creator._id);
                const r = by[k] || (by[k] = { id: k, name: i.creator.name, due: 0, requested: 0, oldest: null });
                if (i.creator_status === 'owed') r.due += i.amount; else r.requested += i.amount;
                const at = i.approved_at || o.date;
                if (!r.oldest || at < r.oldest) r.oldest = at;
            }
        }
        return Object.values(by).sort((a, b) => (b.due + b.requested) - (a.due + a.requested));
    }, [orders]);
    if (!owed.length) return <div className="bg-dark-800 border border-dark-700 rounded-xl p-4 text-sm text-gray-400">No creator is waiting to be paid.</div>;
    return (
        <div className="bg-dark-800 border border-dark-700 rounded-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-dark-700">
                <div className="text-sm font-semibold text-white">Creators waiting to be paid</div>
                <button onClick={goPayouts} className="text-xs text-primary hover:underline">Open payouts</button>
            </div>
            <ul className="divide-y divide-dark-700/60">
                {owed.map(r => (
                    <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
                        <a href={`/influencers/${r.id}`} className="text-white hover:text-primary">{r.name || '—'}</a>
                        {r.requested > 0 && <span className="text-amber-300 tabular-nums">{pkr(r.requested)} requested</span>}
                        {r.due > 0 && <span className="text-red-300 tabular-nums">{pkr(r.due)} due, not requested</span>}
                        {r.oldest && <span className="ml-auto text-xs text-gray-500">since {formatDateTime(r.oldest)}</span>}
                    </li>
                ))}
            </ul>
        </div>
    );
};

const TABS = [
    { key: 'overview', label: 'Overview' },
    { key: 'orders', label: 'Orders' },
    { key: 'payouts', label: 'Payouts' },
];

const AdminFinance: React.FC = () => {
    const [params, setParams] = useSearchParams();
    const tab = TABS.some(t => t.key === params.get('tab')) ? params.get('tab')! : 'overview';
    const setTab = (k: string) => setParams(k === 'overview' ? {} : { tab: k }, { replace: true });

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
    const [toPay, setToPay] = useState(0);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true); setError(null);
            try {
                const [res, count] = await Promise.all([
                    collabs.post('/admin/finance/summary', { from: from || undefined, to: to || undefined }),
                    collabs.post('/admin/payouts/count').catch(() => null),
                ]);
                if (cancelled) return;
                setData(res?.data?.data || null);
                setToPay(count?.data?.data?.requested || 0);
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
                    <p className="text-sm text-gray-400 mt-1">What brands paid, what creators earned, our fee, the PayFast cut, what Collabscafe keeps, and every creator payout. Test orders are left out of the totals.</p>
                </div>
                {tab !== 'payouts' && <RefreshButton onClick={() => setReloadKey(k => k + 1)} busy={loading} at={updatedAt} />}
            </div>

            <div className="flex gap-1 border-b border-dark-700 overflow-x-auto" role="tablist">
                {TABS.map(x => (
                    <button key={x.key} role="tab" aria-selected={tab === x.key} onClick={() => setTab(x.key)}
                        className={`px-4 py-2 text-sm font-semibold border-b-2 -mb-px whitespace-nowrap transition ${tab === x.key ? 'border-primary text-white' : 'border-transparent text-gray-400 hover:text-white'}`}>
                        {x.label}
                        {x.key === 'payouts' && toPay > 0 && <span className="ml-1.5 px-1.5 rounded bg-red-500/80 text-white text-xs">{toPay}</span>}
                    </button>
                ))}
            </div>

            {tab === 'payouts' ? <AdminPayouts embedded /> : (
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        {PRESETS.map(p => <button key={p.key} onClick={() => pick(p.key)} className={chip(preset === p.key)}>{p.label}</button>)}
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

                    {loading && !data ? (
                        <div className="text-gray-400 py-10 text-center">Loading…</div>
                    ) : tab === 'orders' ? (
                        <OrdersTab orders={orders} />
                    ) : t ? (
                        <>
                            <div className="grid gap-3 grid-cols-2 lg:grid-cols-5">
                                <Card label="Brands paid" value={pkr(t.brand_paid)} note={`${t.orders} order${t.orders === 1 ? '' : 's'} · PayFast ${pkr(t.by_source.payfast)} · bank ${pkr(t.by_source.bank_transfer)}`} onClick={() => setTab('orders')} />
                                <Card label="Creators earned" value={pkr(t.creator_share)} />
                                <Card label="Collabscafe fee" value={pkr(t.cc_fee)} note="Platform fee charged to brands" />
                                <Card label={`PayFast fee (est. ${pct}%)`} value={pkr(t.payfast_fee)} note="PayFast payments only" tone="text-amber-300" />
                                <Card label="Collabscafe keeps" value={pkr(t.cc_net)} note="Brands paid − creators − PayFast" tone="text-emerald-300" />
                            </div>
                            <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
                                <Card label="Paid to creators" value={pkr(t.paid_to_creators)} />
                                <Card label="Payouts due" value={pkr(t.owed + t.requested)} note={t.requested ? `${pkr(t.requested)} requested, ${pkr(t.owed)} not requested yet` : 'Approved work not paid yet'} tone={t.owed + t.requested > 0 ? 'text-red-300' : 'text-white'} onClick={() => setTab('payouts')} />
                                <Card label="Not due yet" value={pkr(t.in_progress)} note="Brand paid, work not approved yet" />
                                <Card label="Cancelled items" value={pkr(t.cancelled)} />
                            </div>
                            <OwedList orders={orders} goPayouts={() => setTab('payouts')} />
                        </>
                    ) : null}
                    <p className="text-xs text-gray-500">PayFast doesn't send its fee to us, so it's estimated at {pct}% of what the brand paid (check against the PayFast settlement report). Bank transfers have no gateway fee.</p>
                </>
            )}
        </div>
    );
};

export default AdminFinance;
