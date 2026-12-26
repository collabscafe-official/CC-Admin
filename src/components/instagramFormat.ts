// Shared formatting for the admin Instagram sections (Influencer Details).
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
    if (status === 404) return err?.response?.data?.message || 'This creator has not connected Instagram.';
    if (!err?.response) return 'Network error: could not reach the server. Check your connection and try again.';
    return err?.response?.data?.message || fallback;
}
