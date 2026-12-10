// lib/faceMesh.ts — draws the face as a web of lines (triangles) instead of dots, plus the measurement lines
// the score is built from (midline, eye line, facial thirds, cheekbones, jaw). Pure canvas, no extra packages.
// Points are MediaPipe face-landmark indices, so the same web follows the face in the camera and on the photo.

export type Pt = { x: number; y: number };

/** "R G B" + alpha -> a colour string every phone's canvas understands */
export const rgba = (c: string, a = 1) => `rgba(${c.trim().split(/\s+/).join(',')},${a})`;

export const FACE_OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const R_EYE = [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246];
const L_EYE = [263, 249, 390, 373, 374, 380, 381, 382, 362, 398, 384, 385, 386, 387, 388, 466];
const R_BROW = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const L_BROW = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
const NOSE = [168, 6, 197, 195, 5, 4, 1, 19, 94, 2, 98, 327, 129, 358, 49, 279, 48, 278];
const CONTOURS = [FACE_OVAL, R_EYE, L_EYE, LIPS];
const OPEN_LINES = [R_BROW.slice(0, 5), L_BROW.slice(0, 5), [168, 6, 197, 195, 5, 4]];

/* ---------- triangulation (Bowyer–Watson Delaunay) ---------- */
function delaunay(p: Pt[]): [number, number, number][] {
const n = p.length;
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const q of p) {
minX = Math.min(minX, q.x); minY = Math.min(minY, q.y);
maxX = Math.max(maxX, q.x); maxY = Math.max(maxY, q.y);
}
const d = Math.max(maxX - minX, maxY - minY) * 20;
const mx = (minX + maxX) / 2, my = (minY + maxY) / 2;
const pts = [...p, { x: mx - d, y: my - d }, { x: mx + d, y: my - d }, { x: mx, y: my + d }];
type T = { a: number; b: number; c: number; cx: number; cy: number; r2: number };
const circ = (a: number, b: number, c: number): T => {
const A = pts[a], B = pts[b], C = pts[c];
const D = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y)) || 1e-12;
const a2 = A.x * A.x + A.y * A.y, b2 = B.x * B.x + B.y * B.y, c2 = C.x * C.x + C.y * C.y;
const cx = (a2 * (B.y - C.y) + b2 * (C.y - A.y) + c2 * (A.y - B.y)) / D;
const cy = (a2 * (C.x - B.x) + b2 * (A.x - C.x) + c2 * (B.x - A.x)) / D;
return { a, b, c, cx, cy, r2: (A.x - cx) ** 2 + (A.y - cy) ** 2 };
};
let tris: T[] = [circ(n, n + 1, n + 2)];
for (let i = 0; i < n; i++) {
const q = pts[i];
const bad: T[] = [], keep: T[] = [];
for (const t of tris) ((q.x - t.cx) ** 2 + (q.y - t.cy) ** 2 < t.r2 ? bad : keep).push(t);
const edges = new Map<string, [number, number]>();
for (const t of bad)
for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as [number, number][]) {
const k = u < v ? `${u},${v}` : `${v},${u}`;
if (edges.has(k)) edges.delete(k);
else edges.set(k, [u, v]);
}
tris = keep;
edges.forEach(([u, v]) => tris.push(circ(u, v, i)));
}
return tris.filter(t => t.a < n && t.b < n && t.c < n).map(t => [t.a, t.b, t.c]);
}

export type Mesh = { idx: number[]; tris: [number, number, number][]; edges: [number, number][] };

/** Builds a medium-density web (like a face-scan filter) once, from the first face seen. Indices stay valid for every later frame. */
export function buildMesh(lms: Pt[], aspect = 1): Mesh {
const P = (i: number) => ({ x: lms[i].x * aspect, y: lms[i].y });
let minX = Infinity, maxX = -Infinity;
for (const i of FACE_OVAL) {
minX = Math.min(minX, P(i).x);
maxX = Math.max(maxX, P(i).x);
}
const fw = maxX - minX || 1;
const must = new Set<number>([...FACE_OVAL, ...R_EYE.filter((_, k) => k % 2 === 0), ...L_EYE.filter((_, k) => k % 2 === 0), ...R_BROW.slice(0, 5), ...L_BROW.slice(0, 5), ...LIPS.filter((_, k) => k % 2 === 0), ...NOSE]);
const chosen: number[] = Array.from(must).filter(i => i < lms.length);
const minD = fw * 0.075;
for (let i = 0; i < Math.min(lms.length, 468); i++) {
if (must.has(i)) continue;
const a = P(i);
if (chosen.every(j => {
const b = P(j);
return (a.x - b.x) ** 2 + (a.y - b.y) ** 2 > minD * minD;
})) chosen.push(i);
}
const tris = delaunay(chosen.map(P))
.map(([a, b, c]) => [chosen[a], chosen[b], chosen[c]] as [number, number, number])
.filter(([a, b, c]) => {
const len = (u: number, v: number) => Math.hypot(P(u).x - P(v).x, P(u).y - P(v).y);
return Math.max(len(a, b), len(b, c), len(c, a)) < fw * 0.32;
});
const seen = new Set<string>();
const edges: [number, number][] = [];
for (const [a, b, c] of tris)
for (const [u, v] of [[a, b], [b, c], [c, a]] as [number, number][]) {
const k = u < v ? `${u},${v}` : `${v},${u}`;
if (!seen.has(k)) {
seen.add(k);
edges.push([u, v]);
}
}
return { idx: chosen, tris, edges };
}

type DrawOpts = {
color: string; // "R G B"
progress?: number; // 0..1 top-to-bottom reveal
alpha?: number;
lineWidth?: number;
dots?: boolean;
contours?: boolean;
};

/** Draws the web. `toPx` maps a landmark (0..1) to canvas pixels. */
export function drawMesh(ctx: CanvasRenderingContext2D, lms: Pt[], mesh: Mesh, toPx: (p: Pt) => Pt, o: DrawOpts) {
const prog = o.progress ?? 1;
const alpha = o.alpha ?? 0.55;
let top = Infinity, bot = -Infinity;
for (const i of FACE_OVAL) {
top = Math.min(top, lms[i].y);
bot = Math.max(bot, lms[i].y);
}
const cut = top + (bot - top) * prog;
ctx.save();
ctx.lineWidth = o.lineWidth ?? 1;
ctx.lineJoin = 'round';
ctx.strokeStyle = rgba(o.color, alpha);
ctx.beginPath();
for (const [u, v] of mesh.edges) {
if (Math.max(lms[u].y, lms[v].y) > cut) continue;
const a = toPx(lms[u]), b = toPx(lms[v]);
ctx.moveTo(a.x, a.y);
ctx.lineTo(b.x, b.y);
}
ctx.stroke();
if (o.contours !== false) {
ctx.lineWidth = (o.lineWidth ?? 1) * 1.6;
ctx.strokeStyle = rgba(o.color, Math.min(1, alpha + 0.3));
const line = (ids: number[], close: boolean) => {
const vis = ids.filter(i => lms[i].y <= cut);
if (vis.length < 2) return;
ctx.beginPath();
vis.forEach((i, k) => {
const q = toPx(lms[i]);
if (k === 0) ctx.moveTo(q.x, q.y);
else ctx.lineTo(q.x, q.y);
});
if (close && vis.length === ids.length) ctx.closePath();
ctx.stroke();
};
CONTOURS.forEach(c => line(c, true));
OPEN_LINES.forEach(c => line(c, false));
}
if (o.dots) {
ctx.fillStyle = rgba(o.color, Math.min(1, alpha + 0.35));
for (const i of mesh.idx) {
if (lms[i].y > cut) continue;
const q = toPx(lms[i]);
ctx.beginPath();
ctx.arc(q.x, q.y, (o.lineWidth ?? 1) * 1.3, 0, Math.PI * 2);
ctx.fill();
}
}
ctx.restore();
}

/* ---------- measurement lines (what the score is made of) ---------- */
export type Measure = { key: string; en: string; my: string; draw: (ctx: CanvasRenderingContext2D, P: (i: number) => Pt, t: number) => Pt };

const seg = (ctx: CanvasRenderingContext2D, a: Pt, b: Pt, t: number) => {
ctx.beginPath();
ctx.moveTo(a.x, a.y);
ctx.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
ctx.stroke();
};
const tick = (ctx: CanvasRenderingContext2D, p: Pt, r = 3) => {
ctx.beginPath();
ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
ctx.fill();
};
const extend = (a: Pt, b: Pt, k: number): [Pt, Pt] => {
const dx = (b.x - a.x) * k, dy = (b.y - a.y) * k;
return [{ x: a.x - dx, y: a.y - dy }, { x: b.x + dx, y: b.y + dy }];
};

export const MEASURES: Measure[] = [
{
key: 'symmetry', en: 'Symmetry', my: 'အချိုးညီမှု',
draw: (ctx, P, t) => {
ctx.setLineDash([5, 5]);
const [a, b] = extend(P(10), P(152), 0.06);
seg(ctx, a, b, t);
ctx.setLineDash([]);
return P(10);
},
},
{
key: 'thirds', en: 'Facial thirds', my: 'မျက်နှာ သုံးပိုင်း',
draw: (ctx, P, t) => {
const w = Math.hypot(P(454).x - P(234).x, P(454).y - P(234).y) * 0.42;
for (const i of [10, 9, 2, 152]) {
const c = P(i);
seg(ctx, { x: c.x - w, y: c.y }, { x: c.x + w, y: c.y }, t);
}
return { x: P(2).x + w, y: P(2).y };
},
},
{
key: 'eyes', en: 'Canthal tilt', my: 'မျက်လုံး ထောင့်',
draw: (ctx, P, t) => {
for (const [o, n] of [[33, 133], [263, 362]]) {
const [a, b] = extend(P(n), P(o), 0.35);
seg(ctx, a, b, t);
tick(ctx, P(o));
tick(ctx, P(n));
}
return P(263);
},
},
{
key: 'cheeks', en: 'Cheekbones', my: 'ပါးရိုး',
draw: (ctx, P, t) => {
seg(ctx, P(234), P(454), t);
tick(ctx, P(234));
tick(ctx, P(454));
return P(454);
},
},
{
key: 'jaw', en: 'Jawline', my: 'မေးရိုး',
draw: (ctx, P, t) => {
const pts = [P(234), P(172), P(152), P(397), P(454)];
const n = pts.length - 1;
const upto = t * n;
ctx.beginPath();
ctx.moveTo(pts[0].x, pts[0].y);
for (let k = 1; k <= Math.ceil(upto); k++) {
const f = Math.min(1, upto - (k - 1));
ctx.lineTo(pts[k - 1].x + (pts[k].x - pts[k - 1].x) * f, pts[k - 1].y + (pts[k].y - pts[k - 1].y) * f);
}
ctx.stroke();
[172, 152, 397].forEach(i => tick(ctx, P(i)));
return P(397);
},
},
];

/** Draws all measurement lines; `t` 0..1 animates them in one after another. */
export function drawMeasures(ctx: CanvasRenderingContext2D, lms: Pt[], toPx: (p: Pt) => Pt, color: string, t = 1, labels?: (m: Measure) => string) {
const P = (i: number) => toPx(lms[i]);
const per = 1 / MEASURES.length;
ctx.save();
ctx.lineWidth = 1.6;
ctx.strokeStyle = rgba(color);
ctx.fillStyle = rgba(color);
ctx.shadowColor = rgba(color, 0.8);
ctx.shadowBlur = 6;
MEASURES.forEach((m, k) => {
const local = Math.max(0, Math.min(1, (t - k * per) / per));
if (local <= 0) return;
const at = m.draw(ctx, P, local);
if (labels && local >= 0.999) {
ctx.save();
ctx.shadowBlur = 0;
ctx.font = '700 10px var(--font-jakarta), system-ui, sans-serif';
const text = labels(m);
const w = ctx.measureText(text).width + 10;
const x = Math.min(Math.max(4, at.x + 6), ctx.canvas.width / (window.devicePixelRatio || 1) - w - 4);
const y = Math.max(14, at.y - 8);
ctx.fillStyle = 'rgba(0,0,0,0.55)';
ctx.beginPath();
if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y - 11, w, 15, 7);
else ctx.rect(x, y - 11, w, 15);
ctx.fill();
ctx.fillStyle = '#fff';
ctx.fillText(text, x + 5, y);
ctx.restore();
}
});
ctx.restore();
}

/** Reads the app colour (--gold) as "R G B" so canvas drawings match the theme. */
export function accentRGB(el?: Element | null): string {
try {
const v = getComputedStyle(el ?? document.documentElement).getPropertyValue('--gold').trim();
if (v) return v;
} catch {}
return '79 216 255';
}

