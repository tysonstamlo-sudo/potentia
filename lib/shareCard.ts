// lib/shareCard.ts — the before/after picture people post: both photos side by side, Potentia branding,
// and the app link, sized for an Instagram/Facebook/TikTok story (9:16) or a feed post (4:5).

export type CardFormat = 'story' | 'post';

function loadImg(src: string): Promise<HTMLImageElement> {
return new Promise((res, rej) => {
const i = new Image();
i.crossOrigin = 'anonymous';
i.onload = () => res(i);
i.onerror = () => rej(new Error('image'));
i.src = src;
});
}

// the app's own fonts (next/font gives them generated names, kept in CSS variables)
function fontVar(name: string, fallback: string) {
try {
const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || getComputedStyle(document.body).getPropertyValue(name).trim();
if (v) return `${v}, ${fallback}`;
} catch {}
return fallback;
}

function accent(): [number, number, number] {
try {
const v = getComputedStyle(document.documentElement).getPropertyValue('--gold').trim().split(/\s+/).map(Number);
if (v.length === 3 && v.every(n => !isNaN(n))) return v as [number, number, number];
} catch {}
return [79, 216, 255];
}

function rounded(x: CanvasRenderingContext2D, X: number, Y: number, W: number, H: number, r: number) {
x.beginPath();
x.moveTo(X + r, Y);
x.arcTo(X + W, Y, X + W, Y + H, r);
x.arcTo(X + W, Y + H, X, Y + H, r);
x.arcTo(X, Y + H, X, Y, r);
x.arcTo(X, Y, X + W, Y, r);
x.closePath();
}

// photo cropped to fill the box, keeping the face (upper middle) in view
function drawCover(x: CanvasRenderingContext2D, img: HTMLImageElement, X: number, Y: number, W: number, H: number) {
const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
const sw = W / s, sh = H / s;
const sx = (img.naturalWidth - sw) / 2;
const sy = Math.max(0, Math.min(img.naturalHeight - sh, (img.naturalHeight - sh) * 0.4));
x.drawImage(img, sx, sy, sw, sh, X, Y, W, H);
}

function pill(x: CanvasRenderingContext2D, text: string, X: number, Y: number, bg: string, fg: string, font: string) {
x.font = font;
const w = x.measureText(text).width + 40;
rounded(x, X, Y, w, 50, 25);
x.fillStyle = bg;
x.fill();
x.fillStyle = fg;
x.textBaseline = 'middle';
x.fillText(text, X + 20, Y + 26);
}

/** Makes the share picture. Returns a JPEG data URL. */
export async function makeShareCard(before: string, after: string, format: CardFormat = 'story'): Promise<string> {
try {
await document.fonts?.ready;
} catch {}
const [b, a] = await Promise.all([loadImg(before), loadImg(after)]);
const logo = await loadImg('/icon-192.png').catch(() => null);
const [r, g, bl] = accent();
const acc = `rgb(${r},${g},${bl})`;
const accA = (o: number) => `rgba(${r},${g},${bl},${o})`;
const display = fontVar('--font-sora', "'Sora', system-ui, sans-serif");
const body = fontVar('--font-jakarta', "'Plus Jakarta Sans', system-ui, sans-serif");

const W = 1080, H = format === 'story' ? 1920 : 1350;
const c = document.createElement('canvas');
c.width = W;
c.height = H;
const x = c.getContext('2d')!;

// background: near-black with a glow of the app colour
x.fillStyle = '#07080a';
x.fillRect(0, 0, W, H);
const glow = x.createRadialGradient(W / 2, H * 0.08, 0, W / 2, H * 0.08, W * 0.95);
glow.addColorStop(0, accA(0.32));
glow.addColorStop(0.5, accA(0.08));
glow.addColorStop(1, 'rgba(0,0,0,0)');
x.fillStyle = glow;
x.fillRect(0, 0, W, H);

// header: logo + POTENTIA
const story = format === 'story';
// layout: header, photos, footer, centred on the canvas (stories keep clear of the top/bottom app bars)
const gap = 24, side = 48;
const pw = (W - side * 2 - gap) / 2;
const ph = Math.round(pw * (story ? 1.8 : 1.42));
const headH = story ? 250 : 190, footH = story ? 330 : 270;
const y0 = Math.max(story ? 140 : 40, (H - (headH + ph + footH)) / 2);
const top = y0 + 40;
x.textAlign = 'left';
x.textBaseline = 'middle';
x.font = `800 54px ${display}`;
const word = 'P O T E N T I A';
const ww = x.measureText(word).width;
const logoS = 72;
const startX = (W - (logoS + 22 + ww)) / 2;
if (logo) {
x.save();
rounded(x, startX, top - logoS / 2, logoS, logoS, 18);
x.clip();
x.drawImage(logo, startX, top - logoS / 2, logoS, logoS);
x.restore();
}
x.fillStyle = '#fff';
x.fillText(word, startX + logoS + 22, top + 2);
x.textAlign = 'center';
x.font = `700 30px ${body}`;
x.fillStyle = accA(0.95);
x.fillText('MY POTENTIAL', W / 2, top + (story ? 78 : 66));

// the two photos
const py = y0 + headH;
const shots: [HTMLImageElement, string, boolean][] = [[b, 'BEFORE', false], [a, 'AFTER', true]];
shots.forEach(([img, label, isAfter], i) => {
const px = side + i * (pw + gap);
x.save();
if (isAfter) {
x.shadowColor = accA(0.7);
x.shadowBlur = 50;
}
rounded(x, px, py, pw, ph, 36);
x.fillStyle = '#000';
x.fill();
x.restore();
x.save();
rounded(x, px, py, pw, ph, 36);
x.clip();
drawCover(x, img, px, py, pw, ph);
// soft shade at the bottom so the label reads on any photo
const shade = x.createLinearGradient(0, py + ph * 0.7, 0, py + ph);
shade.addColorStop(0, 'rgba(0,0,0,0)');
shade.addColorStop(1, 'rgba(0,0,0,0.55)');
x.fillStyle = shade;
x.fillRect(px, py, pw, ph);
x.restore();
if (isAfter) {
rounded(x, px, py, pw, ph, 36);
x.lineWidth = 5;
x.strokeStyle = acc;
x.stroke();
}
x.textAlign = 'left';
pill(x, label, px + 24, py + ph - 76, isAfter ? acc : 'rgba(0,0,0,0.6)', isAfter ? '#06121a' : '#fff', `800 26px ${body}`);
});

// arrow between them
const ax = W / 2, ay = py + ph / 2;
x.beginPath();
x.arc(ax, ay, 38, 0, Math.PI * 2);
x.fillStyle = '#fff';
x.fill();
x.fillStyle = '#07080a';
x.font = `800 36px ${body}`;
x.textAlign = 'center';
x.textBaseline = 'middle';
x.fillText('→', ax, ay + 2);

// footer
const fy = py + ph + (story ? 110 : 80);
x.fillStyle = '#fff';
x.font = `800 ${story ? 58 : 48}px ${display}`;
x.fillText('Same face. Better version.', W / 2, fy);
x.font = `600 ${story ? 32 : 28}px ${body}`;
x.fillStyle = 'rgba(255,255,255,0.7)';
x.fillText('Made with the Potentia AI morph', W / 2, fy + (story ? 66 : 56));
const host = (typeof window !== 'undefined' ? window.location.host : '') || 'potentia';
const cta = `Find yours → ${host}`;
x.font = `800 ${story ? 34 : 30}px ${body}`;
const cw = x.measureText(cta).width + 70;
const cy = fy + (story ? 150 : 135);
rounded(x, (W - cw) / 2, cy - 38, cw, 76, 38);
x.fillStyle = acc;
x.fill();
x.fillStyle = '#06121a';
x.fillText(cta, W / 2, cy + 2);

return c.toDataURL('image/jpeg', 0.92);
}

/** Opens the phone's share sheet with the picture (Instagram, Facebook, TikTok, Messenger…), or saves it. */
export async function shareCard(dataUrl: string, text: string): Promise<'shared' | 'saved' | 'closed'> {
try {
const blob = await (await fetch(dataUrl)).blob();
const file = new File([blob], 'potentia-before-after.jpg', { type: 'image/jpeg' });
const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
if (nav.canShare && nav.canShare({ files: [file] })) {
await nav.share({ files: [file], title: 'Potentia', text });
return 'shared';
}
} catch (e) {
if ((e as Error)?.name === 'AbortError') return 'closed';
}
saveCard(dataUrl);
return 'saved';
}

export function saveCard(dataUrl: string) {
const link = document.createElement('a');
link.href = dataUrl;
link.download = 'potentia-before-after.jpg';
link.click();
}

