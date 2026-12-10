// lib/photoQuality.ts — checks a photo BEFORE it is scored, so a bad camera, bad light or a shaky hand
// can't give someone a wrong score. Used live in the camera (to guide the person) and on uploaded photos.
// Everything runs on the phone. "hard" problems block the scan; "soft" ones warn and are told to the AI.

import { getLandmarker, headPose, blendshapeMap } from './faceAnalysis';
import { FACE_OVAL, type Pt } from './faceMesh';

export type ScanMode = 'face' | 'skin';
export type Issue =
| 'no_face' | 'many_faces' | 'too_far' | 'too_close' | 'off_center'
| 'turned' | 'chin' | 'tilted' | 'expression' | 'eyes_closed'
| 'dark' | 'dim' | 'bright' | 'uneven_light' | 'color_cast'
| 'moving' | 'blurry' | 'filter' | 'low_res';

export type Verdict = { hard: Issue[]; soft: Issue[] };

// what to say, most important first
export const ISSUE_ORDER: Issue[] = [
'no_face', 'many_faces', 'too_far', 'too_close', 'off_center', 'turned', 'chin', 'tilted',
'dark', 'bright', 'uneven_light', 'expression', 'eyes_closed', 'moving', 'blurry', 'low_res', 'filter', 'dim', 'color_cast',
];

export const ISSUE_TEXT: Record<Issue, [string, string]> = {
no_face: ['Put your face in the outline', 'မျက်နှာကို ဘောင်ထဲ ထားပါ'],
many_faces: ['Only you in the picture', 'ပုံထဲမှာ သင်တစ်ယောက်တည်း ဖြစ်ပါစေ'],
too_far: ['Move closer', 'နည်းနည်း နီးလာပါ'],
too_close: ['Move back a little', 'နည်းနည်း နောက်ဆုတ်ပါ'],
off_center: ['Center your face', 'မျက်နှာကို အလယ်မှာ ထားပါ'],
turned: ['Look straight at the camera', 'ကင်မရာကို တည့်တည့် ကြည့်ပါ'],
chin: ['Keep your chin level', 'မေးစေ့ကို တန်းတန်း ထားပါ'],
tilted: ['Keep your head straight', 'ခေါင်းကို မစောင်းပါနဲ့'],
expression: ['Relax your face, mouth closed', 'မျက်နှာ ပုံမှန်ထား၊ ပါးစပ် ပိတ်ပါ'],
eyes_closed: ['Keep your eyes open', 'မျက်လုံး ဖွင့်ထားပါ'],
dark: ['Too dark. Face a window or a light', 'မှောင်လွန်းတယ်။ ပြတင်းပေါက် (သို့) မီးဘက် လှည့်ပါ'],
dim: ['A bit dark. More light = more accurate', 'နည်းနည်း မှောင်တယ်။ အလင်းများရင် ပိုတိကျတယ်'],
bright: ['Too bright. Move out of direct sun', 'လင်းလွန်းတယ်။ နေရောင် တိုက်ရိုက်ကနေ ရှောင်ပါ'],
uneven_light: ['Light on one side only. Turn to face it', 'အလင်းက တစ်ဖက်တည်း ကျနေတယ်။ အလင်းဘက် မျက်နှာမူပါ'],
color_cast: ['Yellow indoor light. Daylight reads skin better', 'အဝါရောင် မီးအလင်း။ နေ့အလင်းက ပိုတိကျတယ်'],
moving: ['Hold still', 'မလှုပ်ပါနဲ့'],
blurry: ['Blurry. Hold the phone steady', 'ဝါးနေတယ်။ ဖုန်းကို ငြိမ်ငြိမ် ကိုင်ပါ'],
filter: ['Turn off beauty mode or filters', 'Beauty mode / filter ပိတ်ပါ'],
low_res: ['Low detail. Move closer, in better light', 'အသေးစိတ် နည်းတယ်။ နီးနီး၊ အလင်းကောင်းကောင်းနဲ့ ရိုက်ပါ'],
};

export const topIssue = (list: Issue[]) => ISSUE_ORDER.find(i => list.includes(i)) ?? null;

// soft problems the AI is told about, so it doesn't mistake them for skin or face features
const CONDITION: Partial<Record<Issue, string>> = {
color_cast: 'warm_light',
dim: 'low_light',
uneven_light: 'side_light',
blurry: 'soft_focus',
filter: 'smoothed',
low_res: 'low_res',
};
export const conditionsOf = (soft: Issue[]) => soft.map(i => CONDITION[i]).filter(Boolean) as string[];

export type FaceStats = {
luma: number; // 0-255 average brightness of the face
clipBright: number; // share of blown-out pixels
side: number; // darker side / brighter side, 1 = even
rb: number; // red / blue balance of the skin (high = yellow light)
sharp: number; // detail around the eyes (higher = sharper)
cheekTex: number; // detail on the cheeks (near 0 with beauty filters)
facePx: number; // face width in real camera pixels
};

export function faceBounds(lms: Pt[]) {
let minX = 1, maxX = 0, minY = 1, maxY = 0;
for (const i of FACE_OVAL) {
const p = lms[i];
if (!p) continue;
minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
}
return { minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}

let scratch: HTMLCanvasElement | null = null;

/** Light, sharpness and filter numbers for the face in a photo or a video frame. */
export function measureFace(src: CanvasImageSource, W: number, H: number, lms: Pt[]): FaceStats | null {
const b = faceBounds(lms);
const sx = Math.max(0, b.minX * W), sy = Math.max(0, b.minY * H);
const sw = Math.min(W - sx, b.w * W), sh = Math.min(H - sy, b.h * H);
if (sw < 8 || sh < 8) return null;
const w = 256, h = Math.max(32, Math.round((256 * sh) / sw));
scratch = scratch ?? document.createElement('canvas');
scratch.width = w;
scratch.height = h;
const x = scratch.getContext('2d', { willReadFrequently: true });
if (!x) return null;
x.drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
const d = x.getImageData(0, 0, w, h).data;
const L = new Float32Array(w * h);
for (let i = 0; i < w * h; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];

let sum = 0, n = 0, clip = 0, left = 0, nl = 0, right = 0, nr = 0, r = 0, bl = 0;
for (let yy = 0; yy < h; yy++)
for (let xx = 0; xx < w; xx++) {
const ex = (xx - w / 2) / (w * 0.45), ey = (yy - h / 2) / (h * 0.47);
if (ex * ex + ey * ey > 1) continue; // face only, no background
const i = yy * w + xx;
sum += L[i];
n++;
if (L[i] >= 250) clip++;
if (yy > h * 0.35 && yy < h * 0.75) {
if (xx < w * 0.33) { left += L[i]; nl++; }
else if (xx > w * 0.67) { right += L[i]; nr++; }
if (xx > w * 0.3 && xx < w * 0.7) { r += d[i * 4]; bl += d[i * 4 + 2]; }
}
}
const lap = (x0: number, x1: number, y0: number, y1: number) => {
let s = 0, m = 0, c = 0;
for (let yy = Math.max(1, Math.round(y0 * h)); yy < Math.min(h - 1, y1 * h); yy++)
for (let xx = Math.max(1, Math.round(x0 * w)); xx < Math.min(w - 1, x1 * w); xx++) {
const i = yy * w + xx;
const v = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w];
s += v * v;
m += v;
c++;
}
return c ? s / c - (m / c) ** 2 : 0;
};
const lm = left / (nl || 1), rm = right / (nr || 1);
return {
luma: sum / (n || 1),
clipBright: clip / (n || 1),
side: Math.min(lm, rm) / (Math.max(lm, rm) || 1),
rb: r / (bl || 1),
sharp: lap(0.15, 0.85, 0.22, 0.48),
cheekTex: (lap(0.14, 0.34, 0.52, 0.7) + lap(0.66, 0.86, 0.52, 0.7)) / 2,
facePx: sw,
};
}

type Ctx = {
mode: ScanMode;
faces: number;
secondFaceBig?: boolean;
pose?: { yaw: number; pitch: number; roll: number } | null;
shapes?: Record<string, number> | null;
stats: FaceStats | null;
faceFrac: number; // face width / photo width
fit?: number; // live camera: face width / outline width
offset?: { dx: number; dy: number }; // live camera: distance from the outline's centre (share of outline)
motion?: number; // live camera: movement since last frame (share of face width)
};

/** The rules. Numbers are deliberately a bit forgiving; the AI is told about anything borderline. */
export function judge(c: Ctx): Verdict {
const hard: Issue[] = [], soft: Issue[] = [];
const skin = c.mode === 'skin';
if (!c.faces) return { hard: ['no_face'], soft };
if (c.secondFaceBig) hard.push('many_faces');

if (c.fit != null) {
const [lo, hi] = skin ? [0.72, 1.08] : [0.6, 1.05];
if (c.fit < lo) hard.push('too_far');
else if (c.fit > hi) hard.push('too_close');
}
if (c.faceFrac > 0.78) hard.push('too_close'); // lens distortion: the nose looks bigger
if (c.offset && (Math.abs(c.offset.dx) > 0.16 || Math.abs(c.offset.dy) > 0.16)) hard.push('off_center');

const p = c.pose;
if (p) {
if (Math.abs(p.yaw) > 13) hard.push('turned');
else if (Math.abs(p.yaw) > 7) soft.push('turned');
if (Math.abs(p.pitch) > 17) hard.push('chin');
else if (Math.abs(p.pitch) > 10) soft.push('chin');
if (Math.abs(p.roll) > 14) hard.push('tilted');
else if (Math.abs(p.roll) > 7) soft.push('tilted');
}
const s = c.shapes;
if (s) {
const smile = ((s.mouthSmileLeft ?? 0) + (s.mouthSmileRight ?? 0)) / 2;
const blink = ((s.eyeBlinkLeft ?? 0) + (s.eyeBlinkRight ?? 0)) / 2;
if ((s.jawOpen ?? 0) > 0.18 || smile > 0.4) (skin ? soft : hard).push('expression');
if (blink > 0.6) hard.push('eyes_closed');
}

const t = c.stats;
if (t) {
if (t.luma < 60) hard.push('dark');
else if (t.luma < 95) soft.push('dim');
if (t.clipBright > 0.12) hard.push('bright');
if (t.side < (skin ? 0.55 : 0.5)) hard.push('uneven_light');
else if (t.side < 0.7) soft.push('uneven_light');
if (skin && t.rb > 2.1) soft.push('color_cast');
// live: blur is only a warning (the camera keeps the sharpest frames of a burst); uploads: very blurry is refused
if (c.fit == null && t.sharp < 10) hard.push('blurry');
else if (t.sharp < 30) soft.push('blurry');
if (t.sharp > 60 && t.cheekTex / t.sharp < 0.02) soft.push('filter');
const [hardPx, softPx] = skin ? [300, 440] : [200, 300];
if (t.facePx < hardPx) {
if (c.fit == null) hard.push('low_res'); // uploaded photo: too small to read
else if (c.fit < (skin ? 0.98 : 0.95)) hard.push('too_far'); // live: getting closer fixes it
else soft.push('low_res'); // live, already close: the camera itself is weak; allowed, and the AI is told
} else if (t.facePx < softPx) soft.push('low_res');
}
if (c.motion != null && c.motion > 0.045) soft.push('moving');
return { hard: Array.from(new Set(hard)), soft: Array.from(new Set(soft.filter(i => !hard.includes(i)))) };
}

/* ---------- uploaded photos ---------- */
function loadImg(src: string): Promise<HTMLImageElement> {
return new Promise((res, rej) => {
const i = new Image();
i.onload = () => res(i);
i.onerror = () => rej(new Error('image'));
i.src = src;
});
}

/** Checks one photo (gallery upload or a captured frame). Never throws. */
export async function checkStill(dataUrl: string, mode: ScanMode): Promise<Verdict & { stats: FaceStats | null }> {
try {
const img = await loadImg(dataUrl);
const lm = await getLandmarker();
const res = lm.detect(img);
const faces: Pt[][] = res?.faceLandmarks ?? [];
if (!faces.length) return { hard: ['no_face'], soft: [], stats: null };
const area = (f: Pt[]) => faceBounds(f).w * faceBounds(f).h;
let k = 0;
faces.forEach((f, i) => { if (area(f) > area(faces[k])) k = i; });
const main = faces[k];
const second = faces.filter((_, i) => i !== k).some(f => area(f) > area(main) * 0.25);
const stats = measureFace(img, img.naturalWidth, img.naturalHeight, main);
const v = judge({
mode,
faces: faces.length,
secondFaceBig: second,
pose: headPose(res?.facialTransformationMatrixes?.[k]?.data),
shapes: blendshapeMap(res?.faceBlendshapes?.[k]?.categories),
stats,
faceFrac: faceBounds(main).w,
});
return { ...v, stats };
} catch {
return { hard: [], soft: [], stats: null }; // if the checker itself fails, don't block the person
}
}

