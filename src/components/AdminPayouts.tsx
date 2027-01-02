// AdminPayouts: creator payout queue (payout system P1, 2026-12-30).
// Creator clicks Withdraw in the creator portal -> request lands here (+ "[Admin] Payout
// requested" email). Pay it from the bank app, then Mark paid with the bank reference and
// the transfer receipt: the creator gets the payment email with the receipt attached and
// the @collabscafe story ask (story image optional).
//
// Data: POST /admin/payouts/{list,count,reveal,set-status,create-for-creator,upload-proof,
// proof-url,preview-email,mark-paid,resend-email,save-method}. Shown inside Finance > Payouts
// (31 Dec 2026); /payouts redirects there. Only PAYOUT_PAYER_EMAILS (Mudassir) can act;
// everyone else sees the queue read-only.

import React, { useEffect, useState } from 'react';
import collabs from '../config/collabs';
import { formatDateTime, RefreshButton } from './AdminCollabs';
import { isTeamUser } from '../utils/role';
import { drawPayoutStory, firstNameOf, storyDate, storyMethodLabel } from '../utils/payoutStory';

interface Method { type: string; type_label: string; account_title: string; bank_name: string; last4: string; title_matches_profile: boolean | null; iban_bank?: string; bank_mismatch?: boolean }
interface Payout {
    _id: string;
    creator: { _id: string; name: string; username: string };
    items: { order_item: string; order?: string; title: string; amount: number; brand_name: string }[];
    amount: number;
    status: 'requested' | 'paid' | 'on_hold' | 'cancelled';
    method?: Method;
    requested_at: string;
    paid_at?: string;
    paid_by?: { email: string; name: string };
    bank_ref?: string;
    has_proof: boolean;
    story_key?: string;
    note?: string;
    paid_email_sent_at?: string;
}

const FILTERS = [
    { key: 'requested', label: 'To pay' },
    { key: 'on_hold', label: 'On hold' },
    { key: 'paid', label: 'Paid' },
    { key: 'all', label: 'All' },
];

const pkr = (n: number) => 'PKR ' + Number(n || 0).toLocaleString('en-US');
const methodLine = (m?: Method) => !m ? 'No payout details yet' : `${m.type === 'bank' ? (m.bank_name || 'Bank') : m.type_label} ending ${m.last4} · ${m.account_title}`;
const nowLocal = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const btn = 'px-3 py-2 rounded-lg text-sm font-semibold disabled:opacity-50';
const input = 'bg-dark-900 border border-dark-700 rounded-lg px-3 py-2 text-sm text-gray-200 placeholder-gray-500 focus:outline-none focus:border-primary';

// Payout details a creator sent by email/WhatsApp. Saved encrypted on the backend, exactly like
// the creator's own form, and copied to their open payouts.
const MethodForm: React.FC<{ p: Payout; onDone: (msg: string) => void; onCancel: () => void }> = ({ p, onDone, onCancel }) => {
    const [type, setType] = useState<'easypaisa' | 'jazzcash' | 'bank'>('easypaisa');
    const [bank, setBank] = useState('');
    const [title, setTitle] = useState('');
    const [number, setNumber] = useState('');
    const [iban, setIban] = useState('');
    const [busy, setBusy] = useState(false);
    const [err, setErr] = useState<string | null>(null);
    const save = async () => {
        setErr(null); setBusy(true);
        try {
            const res = await collabs.post('/admin/payouts/save-method', {
                creator_id: p.creator._id, type, bank_name: bank.trim(), account_title: title.trim(), account_number: number.trim(), iban: iban.trim(),
            });
            onDone(res?.data?.message || 'Payout details saved.');
        } catch (e: any) { setErr(e?.response?.data?.message || 'Could not save the details.'); } finally { setBusy(false); }
    };
    return (
        <div className="bg-dark-900/60 border border-dark-700 rounded-lg p-3 space-y-3">
            <div className="text-xs text-gray-400">Payout details {p.creator.name || p.creator.username} sent us. This replaces what is saved on their account.</div>
            <div className="flex flex-wrap gap-2">
                {([['easypaisa', 'Easypaisa'], ['jazzcash', 'JazzCash'], ['bank', 'Bank account']] as const).map(([k, l]) => (
                    <button key={k} type="button" onClick={() => setType(k)} className={`px-3 py-1.5 rounded-lg text-sm font-semibold ${type === k ? 'bg-primary text-white' : 'bg-dark-800 text-gray-300 hover:bg-dark-700'}`}>{l}</button>
                ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                {type === 'bank' && <label className="flex flex-col gap-1 text-xs text-gray-400">Bank<input value={bank} onChange={e => setBank(e.target.value)} placeholder="e.g. Meezan Bank" className={input} /></label>}
                <label className="flex flex-col gap-1 text-xs text-gray-400">Account title<input value={title} onChange={e => setTitle(e.target.value)} placeholder="As the bank or wallet shows it" className={input} /></label>
                <label className="flex flex-col gap-1 text-xs text-gray-400">{type === 'bank' ? 'Account number' : 'Mobile account number'}<input value={number} onChange={e => setNumber(e.target.value)} inputMode={type === 'bank' ? 'text' : 'numeric'} placeholder={type === 'bank' ? '' : '03XXXXXXXXX'} className={input} /></label>
                {type === 'bank' && <label className="flex flex-col gap-1 text-xs text-gray-400">IBAN<input value={iban} onChange={e => setIban(e.target.value)} placeholder="PK.." className={input} /></label>}
            </div>
            {err && <div className="text-red-300 text-sm">{err}</div>}
            <div className="flex flex-wrap gap-2">
                <button onClick={save} disabled={busy} className={`${btn} bg-primary hover:opacity-90 text-white`}>{busy ? 'Saving…' : 'Save payout details'}</button>
                <button onClick={onCancel} disabled={busy} className={`${btn} bg-dark-700 hover:bg-dark-600 text-gray-100`}>Cancel</button>
            </div>
        </div>
    );
};

const MarkPaid: React.FC<{ p: Payout; onDone: (msg: string) => void }> = ({ p, onDone }) => {
    const [ref, setRef] = useState('');
    const [paidAt, setPaidAt] = useState(nowLocal());
    const [proof, setProof] = useState<{ key: string; name: string } | null>(null);
    const [story, setStory] = useState<{ key: string; name: string } | null>(null);
    const [extra, setExtra] = useState('');
    const [busy, setBusy] = useState(false);
    const [uploading, setUploading] = useState<'proof' | 'story' | null>(null);
    const [err, setErr] = useState<string | null>(null);
    const [preview, setPreview] = useState<{ to: string; subject: string; html: string } | null>(null);

    // Auto story: drawn from name + method + paid-at, attached unless a story file is uploaded
    // or "Attach story image" is unticked. Uploaded only when previewing or marking paid.
    const [autoOn, setAutoOn] = useState(true);
    const [auto, setAuto] = useState<{ blob: Blob; url: string; sig: string } | null>(null);
    const [autoKey, setAutoKey] = useState<{ key: string; sig: string } | null>(null);
    const firstName = firstNameOf(p.creator.name, p.creator.username);
    const storySig = `${firstName}|${p.method?.type || ''}|${paidAt}`;
    const withStory = !!story || autoOn;

    useEffect(() => {
        if (!autoOn || story) return;
        let gone = false, url = '';
        const d = new Date(paidAt);
        drawPayoutStory({ firstName, method: storyMethodLabel(p.method?.type), date: storyDate(isNaN(d.getTime()) ? new Date() : d) })
            .then(blob => { if (gone) return; url = URL.createObjectURL(blob); setAuto({ blob, url, sig: storySig }); })
            .catch(() => { if (!gone) setAuto(null); });
        return () => { gone = true; if (url) URL.revokeObjectURL(url); };
    }, [storySig, autoOn, story]); // eslint-disable-line react-hooks/exhaustive-deps

    const sendFile = async (file: Blob, name: string) => {
        const form = new FormData();
        form.append('proof', file, name);
        const res = await collabs.post('/admin/payouts/upload-proof', form);
        return String(res?.data?.data?.key || '');
    };

    const upload = async (which: 'proof' | 'story', file?: File | null) => {
        if (!file) return;
        setErr(null);
        if (file.size > 10 * 1024 * 1024) return setErr('File is larger than 10 MB.');
        setUploading(which);
        try {
            const v = { key: await sendFile(file, file.name), name: file.name };
            which === 'proof' ? setProof(v) : setStory(v);
        } catch (e: any) {
            setErr(e?.response?.data?.message || 'Upload failed.');
        } finally { setUploading(null); }
    };

    // Story key for the email: the uploaded file, else the auto image (uploaded once per version).
    const storyKey = async () => {
        if (story) return story.key;
        if (!autoOn) return '';
        if (!auto || auto.sig !== storySig) throw new Error('The story image is still being drawn. Try again in a second.');
        if (autoKey?.sig === storySig) return autoKey.key;
        setUploading('story');
        try {
            const key = await sendFile(auto.blob, `collabscafe-story-${firstName.toLowerCase()}.png`);
            setAutoKey({ key, sig: storySig });
            return key;
        } finally { setUploading(null); }
    };

    const body = (sk: string) => ({
        payout_id: p._id, bank_ref: ref.trim(), paid_at: new Date(paidAt).toISOString(),
        proof_key: proof?.key, story_key: sk, extra_line: extra.trim(), has_story: !!sk,
    });

    const doPreview = async () => {
        setErr(null);
        try {
            const res = await collabs.post('/admin/payouts/preview-email', body(await storyKey()));
            setPreview(res?.data?.data || null);
        } catch (e: any) { setErr(e?.response?.data?.message || e?.message || 'Could not build the preview.'); }
    };

    const submit = async () => {
        setErr(null);
        if (!ref.trim()) return setErr('Enter the bank reference.');
        if (!proof?.key) return setErr('Upload the transfer receipt.');
        if (!window.confirm(`Mark ${pkr(p.amount)} to ${p.creator.name || p.creator.username} as paid and email them the receipt${withStory ? ' and story image' : ''}?`)) return;
        setBusy(true);
        try {
            const res = await collabs.post('/admin/payouts/mark-paid', body(await storyKey()));
            onDone(res?.data?.message || 'Marked paid.');
        } catch (e: any) {
            setErr(e?.response?.data?.message || e?.message || 'Could not mark it paid.');
        } finally { setBusy(false); }
    };

    return (
        <div className="bg-dark-900/60 border border-dark-700 rounded-lg p-3 space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
                <label className="flex flex-col gap-1 text-xs text-gray-400">Bank reference
                    <input value={ref} onChange={e => setRef(e.target.value)} placeholder="e.g. 140828693" className={input} />
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-400">Paid at
                    <input type="datetime-local" value={paidAt} onChange={e => setPaidAt(e.target.value)} className={input} />
                </label>
                <label className="flex flex-col gap-1 text-xs text-gray-400">Transfer receipt (required)
                    <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf" onChange={e => upload('proof', e.target.files?.[0])} className="text-sm text-gray-300" />
                    <span className="text-gray-500">{uploading === 'proof' ? 'Uploading…' : proof ? `✓ ${proof.name}` : ''}</span>
                </label>
                <div className="flex flex-col gap-1 text-xs text-gray-400">Story image
                    <label className="flex items-center gap-2 text-sm text-gray-300">
                        <input type="checkbox" checked={autoOn || !!story} disabled={!!story} onChange={e => { setAutoOn(e.target.checked); setPreview(null); }} />
                        Attach story image
                    </label>
                    {story ? (
                        <span className="text-gray-500">✓ {story.name} <button type="button" onClick={() => { setStory(null); setPreview(null); }} className="underline">use the automatic one</button></span>
                    ) : autoOn ? (
                        <div className="flex items-start gap-3">
                            {auto?.url && <a href={auto.url} target="_blank" rel="noreferrer"><img src={auto.url} alt="Story image" className="w-16 rounded border border-dark-700 bg-white" /></a>}
                            <span className="text-gray-500">{uploading === 'story' ? 'Uploading…' : 'Made from their first name, payout method and the paid-at time. Amount and brand stay blurred.'}
                                <label className="block mt-1 underline cursor-pointer">Use my own image instead
                                    <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { upload('story', e.target.files?.[0]); setPreview(null); }} className="hidden" />
                                </label>
                            </span>
                        </div>
                    ) : <span className="text-gray-500">No story attached. The email still asks them to tag @collabscafe.</span>}
                </div>
            </div>
            <label className="flex flex-col gap-1 text-xs text-gray-400">Line from the brand (optional, goes before the thank-you)
                <input value={extra} onChange={e => setExtra(e.target.value)} placeholder="e.g. Gymspot loved your reel and said they'd love to work with you again." className={input} />
            </label>
            {err && <div className="text-red-300 text-sm">{err}</div>}
            <div className="flex flex-wrap gap-2">
                <button onClick={doPreview} disabled={busy} className={`${btn} bg-dark-700 hover:bg-dark-600 text-gray-100`}>Preview email</button>
                <button onClick={submit} disabled={busy || !!uploading} className={`${btn} bg-primary hover:opacity-90 text-white`}>{busy ? 'Saving…' : 'Mark paid & email creator'}</button>
            </div>
            {preview && (
                <div className="space-y-1">
                    <div className="text-xs text-gray-400">To {preview.to} · <span className="text-gray-200">{preview.subject}</span> · Attachments: receipt{withStory ? ', story image' : ''}</div>
                    <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="w-full h-[520px] rounded-lg bg-white" />
                </div>
            )}
        </div>
    );
};

const AdminPayouts: React.FC<{ embedded?: boolean }> = ({ embedded = false }) => {
    const team = isTeamUser();
    const [canPay, setCanPay] = useState(false);   // server: PAYOUT_PAYER_EMAILS (Mudassir only)
    const locked = team || !canPay;
    const [filter, setFilter] = useState('requested');
    const [rows, setRows] = useState<Payout[]>([]);
    const [counts, setCounts] = useState({ requested: 0, on_hold: 0 });
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [notice, setNotice] = useState<string | null>(null);
    const [reloadKey, setReloadKey] = useState(0);
    const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
    const [open, setOpen] = useState<string | null>(null);
    const [revealed, setRevealed] = useState<Record<string, { account_number: string; iban: string; iban_bank: string; bank_mismatch: boolean }>>({});
    const [busyId, setBusyId] = useState<string | null>(null);
    const [creatorId, setCreatorId] = useState('');
    const [editing, setEditing] = useState<string | null>(null);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true); setError(null);
            try {
                const [list, count] = await Promise.all([
                    collabs.post('/admin/payouts/list', { status: filter }),
                    collabs.post('/admin/payouts/count'),
                ]);
                if (cancelled) return;
                setRows(list?.data?.data || []);
                setCounts(count?.data?.data || { requested: 0, on_hold: 0 });
                setCanPay(!!count?.data?.data?.can_pay);
                setUpdatedAt(new Date());
            } catch (e: any) {
                if (!cancelled) setError(e?.response?.data?.message || 'Failed to load payouts.');
            } finally { if (!cancelled) setLoading(false); }
        })();
        return () => { cancelled = true; };
    }, [filter, reloadKey]);

    const reload = (msg?: string) => { if (msg) setNotice(msg); setOpen(null); setEditing(null); setRevealed({}); setReloadKey(k => k + 1); };

    const reveal = async (p: Payout) => {
        setError(null);
        try {
            const res = await collabs.post('/admin/payouts/reveal', { payout_id: p._id });
            setRevealed(r => ({ ...r, [p._id]: { account_number: res?.data?.data?.account_number || '', iban: res?.data?.data?.iban || '', iban_bank: res?.data?.data?.iban_bank || '', bank_mismatch: !!res?.data?.data?.bank_mismatch } }));
        } catch (e: any) { setError(e?.response?.data?.message || 'Could not show the account number.'); }
    };

    const setStatus = async (p: Payout, status: 'on_hold' | 'requested' | 'cancelled') => {
        const note = status === 'requested' ? '' : window.prompt(status === 'on_hold' ? 'Why is it on hold? (internal)' : 'Why cancel? (internal)') ?? null;
        if (note === null) return;
        setBusyId(p._id); setError(null);
        try {
            await collabs.post('/admin/payouts/set-status', { payout_id: p._id, status, note });
            reload(status === 'on_hold' ? 'Put on hold.' : status === 'cancelled' ? 'Payout cancelled. The collabs are available to withdraw again.' : 'Back in the queue.');
        } catch (e: any) { setError(e?.response?.data?.message || 'Could not update.'); } finally { setBusyId(null); }
    };

    const openProof = async (p: Payout, which: 'proof' | 'story') => {
        try {
            const res = await collabs.post('/admin/payouts/proof-url', { payout_id: p._id, which });
            window.open(res?.data?.data?.url, '_blank', 'noopener');
        } catch (e: any) { setError(e?.response?.data?.message || 'Could not open the file.'); }
    };

    const resend = async (p: Payout) => {
        if (!window.confirm(`Send the payment email to ${p.creator.name || p.creator.username} again?`)) return;
        setBusyId(p._id);
        try {
            const res = await collabs.post('/admin/payouts/resend-email', { payout_id: p._id });
            setNotice(res?.data?.message || 'Email sent.');
        } catch (e: any) { setError(e?.response?.data?.message || 'Could not send the email.'); } finally { setBusyId(null); }
    };

    const createFor = async () => {
        const id = creatorId.trim();
        if (!/^[a-f0-9]{24}$/i.test(id)) return setError('Paste the creator id (24 characters, from their admin page URL).');
        setError(null);
        try {
            const res = await collabs.post('/admin/payouts/create-for-creator', { creator_id: id });
            setCreatorId('');
            setFilter('requested');
            reload(`Payout of ${pkr(res?.data?.data?.amount)} created. If they sent their details by email or WhatsApp, use "Add payout details" on it.`);
        } catch (e: any) { setError(e?.response?.data?.message || 'Could not create the payout.'); }
    };

    return (
        <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    {!embedded && <h1 className="text-2xl font-bold text-white">Payouts</h1>}
                    <p className={`text-sm text-gray-400 ${embedded ? '' : 'mt-1'}`}>Creators request a payout once the brand approves their work. Pay it from the bank app, then mark it paid with the reference and receipt. The creator gets the payment email automatically.</p>
                </div>
                <RefreshButton onClick={() => setReloadKey(k => k + 1)} busy={loading} at={updatedAt} />
            </div>

            <div className="flex flex-wrap items-center gap-2">
                {FILTERS.map(f => {
                    const n = f.key === 'requested' ? counts.requested : f.key === 'on_hold' ? counts.on_hold : 0;
                    return (
                        <button key={f.key} onClick={() => setFilter(f.key)}
                            className={`px-3 py-1.5 rounded-lg text-sm font-semibold transition ${filter === f.key ? 'bg-primary text-white' : 'bg-dark-800 text-gray-300 hover:bg-dark-700'}`}>
                            {f.label}{n > 0 ? <span className={`ml-1.5 px-1.5 rounded text-white text-xs ${f.key === 'requested' ? 'bg-red-500/80' : 'bg-gray-500/80'}`}>{n}</span> : null}
                        </button>
                    );
                })}
                {!locked && (
                    <div className="ml-auto flex items-center gap-2">
                        <input value={creatorId} onChange={e => setCreatorId(e.target.value)} placeholder="Creator id" className={`${input} w-56`} />
                        <button onClick={createFor} className={`${btn} bg-dark-700 hover:bg-dark-600 text-gray-100`} title="For creators who sent their details by email or WhatsApp">Create payout</button>
                    </div>
                )}
            </div>

            {notice && <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 rounded-lg px-4 py-3 text-sm">{notice}</div>}
            {error && <div className="bg-red-500/10 border border-red-500/30 text-red-300 rounded-lg px-4 py-3 text-sm">{error}</div>}

            {loading && rows.length === 0 ? (
                <div className="text-gray-400 py-10 text-center">Loading…</div>
            ) : rows.length === 0 ? (
                <div className="bg-dark-800 border border-dark-700 rounded-xl p-8 text-center text-gray-400 text-sm">
                    {filter === 'requested' ? 'Nothing to pay right now.' : filter === 'on_hold' ? 'No payouts on hold.' : filter === 'paid' ? 'No payouts paid through the system yet.' : 'No payouts yet.'}
                </div>
            ) : (
                <div className="space-y-3">
                    {rows.map(p => {
                        const openPay = p.status === 'requested' || p.status === 'on_hold';
                        return (
                            <div key={p._id} className={`bg-dark-800 border rounded-xl p-4 space-y-3 ${p.status === 'requested' ? 'border-amber-500/40' : 'border-dark-700'}`}>
                                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                                    <span className="text-xl font-bold text-white tabular-nums">{pkr(p.amount)}</span>
                                    <a href={`/influencers/${p.creator._id}`} className="text-white font-semibold hover:text-primary">{p.creator.name || '—'}</a>
                                    <span className="text-gray-500">@{p.creator.username}</span>
                                    <span className={`px-2 py-0.5 rounded text-xs ${p.status === 'paid' ? 'bg-emerald-500/15 text-emerald-300' : p.status === 'requested' ? 'bg-amber-500/15 text-amber-300' : 'bg-gray-500/15 text-gray-300'}`}>
                                        {p.status === 'requested' ? 'To pay' : p.status === 'on_hold' ? 'On hold' : p.status === 'paid' ? 'Paid' : 'Cancelled'}
                                    </span>
                                    <span className="ml-auto text-xs text-gray-500">Requested {formatDateTime(p.requested_at)}</span>
                                </div>

                                <ul className="text-sm text-gray-300 space-y-0.5">
                                    {p.items.map(i => (
                                        <li key={i.order_item} className="flex justify-between gap-3">
                                            <span>{i.brand_name ? `${i.brand_name} · ` : ''}{i.title}{i.order && <a href={`/orders/${i.order}`} className="ml-2 text-xs text-primary hover:underline">order</a>}</span>
                                            <span className="tabular-nums text-gray-400">{pkr(i.amount)}</span>
                                        </li>
                                    ))}
                                </ul>

                                <div className="flex flex-wrap items-center gap-2 text-sm bg-dark-900/60 rounded-lg px-3 py-2">
                                    <span className="text-gray-400 text-xs">Pay to</span>
                                    <span className="text-gray-100">{methodLine(p.method)}</span>
                                    {p.method?.title_matches_profile === false && <span className="px-2 py-0.5 rounded text-xs bg-red-500/15 text-red-300">Title doesn't match profile name: confirm with the creator</span>}
                                    {(p.method?.bank_mismatch || revealed[p._id]?.bank_mismatch) && <span className="px-2 py-0.5 rounded text-xs bg-red-500/15 text-red-300">IBAN is {p.method?.iban_bank || revealed[p._id]?.iban_bank}, not {p.method?.bank_name}: send to the IBAN's bank or confirm with the creator</span>}
                                    {!locked && openPay && (
                                        <span className="ml-auto flex gap-3">
                                            {p.method && !revealed[p._id] && <button onClick={() => reveal(p)} className="text-xs text-primary hover:underline">Show full details</button>}
                                            <button onClick={() => setEditing(editing === p._id ? null : p._id)} className="text-xs text-primary hover:underline">{p.method ? 'Change details' : 'Add payout details'}</button>
                                        </span>
                                    )}
                                </div>
                                {!locked && openPay && editing === p._id && <MethodForm p={p} onDone={(m) => reload(m)} onCancel={() => setEditing(null)} />}
                                {revealed[p._id] && (
                                    <div className="grid gap-2 sm:grid-cols-2 text-sm">
                                        {[
                                            { label: p.method?.type === 'bank' ? 'Account no' : 'Mobile account no', value: revealed[p._id].account_number },
                                            ...(revealed[p._id].iban ? [{ label: 'IBAN', value: revealed[p._id].iban }] : []),
                                            ...(revealed[p._id].iban_bank ? [{ label: 'Bank (from IBAN)', value: revealed[p._id].iban_bank }] : []),
                                        ].map(f => (
                                            <div key={f.label} className="flex items-center gap-2 bg-dark-900/60 rounded-lg px-3 py-2">
                                                <span className="text-gray-400 text-xs w-28 shrink-0">{f.label}</span>
                                                <span className="font-mono text-white select-all break-all">{f.value}</span>
                                                <button onClick={() => navigator.clipboard?.writeText(f.value)} className="ml-auto text-xs text-primary hover:underline">Copy</button>
                                            </div>
                                        ))}
                                    </div>
                                )}

                                {p.note && <div className="text-xs text-gray-400">Note: {p.note}</div>}

                                {p.status === 'paid' && (
                                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
                                        <span>Paid {p.paid_at ? formatDateTime(p.paid_at) : ''}{p.paid_by?.name ? ` by ${p.paid_by.name}` : ''}</span>
                                        {p.bank_ref && <span>Ref <span className="text-gray-200">{p.bank_ref}</span></span>}
                                        <span>{p.paid_email_sent_at ? `Emailed ${formatDateTime(p.paid_email_sent_at)}` : 'Email not sent'}</span>
                                        {!locked && p.has_proof && <button onClick={() => openProof(p, 'proof')} className="text-primary hover:underline">View receipt</button>}
                                        {!locked && p.story_key && <button onClick={() => openProof(p, 'story')} className="text-primary hover:underline">View story image</button>}
                                        {!locked && <button disabled={busyId === p._id} onClick={() => resend(p)} className="text-primary hover:underline disabled:opacity-50">Resend email</button>}
                                    </div>
                                )}

                                {!locked && openPay && (
                                    <div className="flex flex-wrap gap-2">
                                        <button onClick={() => setOpen(open === p._id ? null : p._id)} className={`${btn} bg-primary hover:opacity-90 text-white`}>{open === p._id ? 'Close' : 'Mark paid'}</button>
                                        {p.status === 'requested'
                                            ? <button disabled={busyId === p._id} onClick={() => setStatus(p, 'on_hold')} className={`${btn} bg-dark-700 hover:bg-dark-600 text-gray-100`}>Put on hold</button>
                                            : <button disabled={busyId === p._id} onClick={() => setStatus(p, 'requested')} className={`${btn} bg-dark-700 hover:bg-dark-600 text-gray-100`}>Back to queue</button>}
                                        <button disabled={busyId === p._id} onClick={() => setStatus(p, 'cancelled')} className={`${btn} bg-dark-700 hover:bg-red-600 text-gray-100`}>Cancel</button>
                                    </div>
                                )}

                                {!locked && openPay && open === p._id && <MarkPaid p={p} onDone={(m) => reload(m)} />}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

export default AdminPayouts;
