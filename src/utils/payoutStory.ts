// Payout story image (1080x1920, portrait), drawn in the browser at "Mark paid" and attached
// to the payment email. Same content as the Bilal payment-email screenshot Mudassir picked
// (30 Dec 2026): logo, Hi <name>, brand + amount blurred, method only (no name/digits), date.
// Template reference: D:/CC/CC-Payouts/templates/drafts/3-story-image.html

const LOGO_URL = new URL('../images/logo-email.png', import.meta.url).href; // 600x160, same file as the email logo

const W = 1080, H = 1920, PAD = 96;
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
const TEXT = '#374151', BOLD = '#1f2937', PILL = '#d1d5db';
const SIZE = 44, LINE = 70, GAP = 48;

const SKIP = ['malik', 'syed', 'syeda', 'mian', 'rana', 'chaudhry', 'ch', 'muhammad', 'mohammad', 'm'];
export function firstNameOf(name?: string, username?: string) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    const pick = parts.find(w => !SKIP.includes(w.toLowerCase().replace('.', ''))) || parts[0] || username || 'there';
    return pick.charAt(0).toUpperCase() + pick.slice(1);
}

export function storyMethodLabel(type?: string) {
    return type === 'bank' ? 'Bank account' : type === 'jazzcash' ? 'JazzCash account' : type === 'easypaisa' ? 'EasyPaisa account' : 'Bank account';
}

export function storyDate(d: Date) {
    return d.toLocaleString('en-GB', { timeZone: 'Asia/Karachi', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true })
        .replace(' at ', ', ').replace(/\s?(am|pm)$/i, m => ' ' + m.trim().toUpperCase());
}

function loadLogo(): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = LOGO_URL;
    });
}

function pill(ctx: CanvasRenderingContext2D, x: number, yMid: number, w: number) {
    ctx.save();
    ctx.filter = 'blur(9px)';
    ctx.fillStyle = PILL;
    const h = 42, r = 10, y = yMid - h / 2;
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); ctx.fill();
    ctx.restore();
}

// Draws the story and returns a PNG blob.
export async function drawPayoutStory({ firstName, method, date }: { firstName: string; method: string; date: string }): Promise<Blob> {
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, W, H);
    ctx.textBaseline = 'middle';
    const regular = `400 ${SIZE}px ${FONT}`, bold = `700 ${SIZE}px ${FONT}`;

    // Block height: logo 72 + 96, then lines; centred vertically like the HTML template.
    const blockH = 72 + 96 + LINE + GAP + LINE * 2 + GAP + LINE * 3 + 16 + GAP + LINE * 2 + GAP + LINE * 2;
    let y = Math.round((H - blockH) / 2);

    const logo = await loadLogo().catch(() => null);
    if (logo) ctx.drawImage(logo, PAD, y, Math.round(72 * logo.width / logo.height), 72);
    y += 72 + 96;

    const line = (text: string, font = regular, color = TEXT, x = PAD) => {
        ctx.font = font; ctx.fillStyle = color; ctx.fillText(text, x, y + LINE / 2);
        return x + ctx.measureText(text).width;
    };

    line(`Hi ${firstName},`); y += LINE + GAP;
    line('Congratulations! 🎉 Your payment for the'); y += LINE;
    pill(ctx, PAD, y + LINE / 2, 300); line(' collab has been released.', regular, TEXT, PAD + 300 + 4); y += LINE + GAP;

    const bullet = (label: string, value: string | null) => {
        ctx.fillStyle = BOLD; ctx.beginPath(); ctx.arc(PAD + 44, y + LINE / 2, 7, 0, Math.PI * 2); ctx.fill();
        let x = line(label, bold, BOLD, PAD + 72);
        if (value === null) { x = line(' PKR ', regular, TEXT, x); pill(ctx, x + 6, y + LINE / 2, 120); }
        else line(' ' + value, regular, TEXT, x);
        y += LINE + 8;
    };
    bullet('Amount:', null);
    bullet('Sent to:', method);
    bullet('Date:', date);
    y += GAP - 8 + 8;

    line('Thanks for the great work on this one, and'); y += LINE;
    line("we're looking forward to your next collab."); y += LINE + GAP;
    line('Thanks,'); y += LINE;
    line('Team Collabscafe');

    return new Promise((resolve, reject) => c.toBlob(b => (b ? resolve(b) : reject(new Error('Could not draw the story image.'))), 'image/png'));
}
