'use client';

// lib/aiClient.ts — shrink a photo and send it to one of our AI routes.

import { supabase } from './supabase';

/** Load any image (file or data URL) and return a JPEG data URL no bigger than `max` px. */
export async function toAiImage(src: File | string, max = 1024, quality = 0.86): Promise<string> {
const url = typeof src === 'string' ? src : URL.createObjectURL(src);
try {
const img = await new Promise<HTMLImageElement>((res, rej) => {
const i = new Image();
i.onload = () => res(i);
i.onerror = rej;
i.src = url;
});
const scale = Math.min(1, max / Math.max(img.width, img.height));
const c = document.createElement('canvas');
c.width = Math.round(img.width * scale);
c.height = Math.round(img.height * scale);
const ctx = c.getContext('2d')!;
ctx.fillStyle = '#ffffff';
ctx.fillRect(0, 0, c.width, c.height);
ctx.drawImage(img, 0, 0, c.width, c.height);
return c.toDataURL('image/jpeg', quality);
} finally {
if (typeof src !== 'string') URL.revokeObjectURL(url);
}
}

export type AiResult<T> = { ok: true; data: T } | { ok: false; code: string; perDay?: number };

export async function callAi<T>(path: string, body: unknown): Promise<AiResult<T>> {
try {
const {
data: { session },
} = await supabase.auth.getSession();
if (!session) return { ok: false, code: 'auth' };
const res = await fetch(path, {
method: 'POST',
headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
body: JSON.stringify(body),
});
const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
if (!res.ok) return { ok: false, code: String(json.code ?? 'error'), perDay: json.perDay as number | undefined };
return { ok: true, data: json as T };
} catch {
return { ok: false, code: 'network' };
}
}

/** Friendly English message for an error code (pass through t() to translate). */
export function aiErrorText(code: string): string {
switch (code) {
case 'premium':
return 'This is a Premium feature.';
case 'limit':
return "You've reached today's limit. Try again tomorrow.";
case 'not_ready':
return 'This feature is coming soon.';
case 'bad_image':
return 'That photo could not be read. Try another one.';
case 'network':
return 'No connection. Check your internet and try again.';
case 'auth':
return 'Please log in again.';
default:
return 'Something went wrong. Please try again.';
}
}


/* ---------- make AI edits look like the same phone photo ---------- */
function loadImg(src: string): Promise<HTMLImageElement> {
return new Promise((res, rej) => {
const i = new Image();
i.onload = () => res(i);
i.onerror = () => rej(new Error('image'));
i.src = src;
});
}

// fine detail + camera noise in the middle of a picture (luma, 0-255 scale)
function grainLevel(d: Uint8ClampedArray, w: number, h: number) {
const L = (i: number) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
let s = 0, n = 0;
for (let y = Math.round(h * 0.2); y < h * 0.8; y += 2)
for (let x = Math.round(w * 0.2); x < w * 0.8; x += 2) {
const i = y * w + x;
const v = L(i) - (L(i - 1) + L(i + 1) + L(i - w) + L(i + w)) / 4;
s += v * v;
n++;
}
return n ? Math.sqrt(s / n) : 0;
}

/**
* AI images come out too clean, which is a big part of why they "look AI". This puts back the same amount of
* fine grain the original phone photo had (measured, not guessed). Returns the edited photo unchanged if anything fails.
*/
export async function matchPhotoGrain(original: string, edited: string): Promise<string> {
try {
const [o, e] = await Promise.all([loadImg(original), loadImg(edited)]);
const w = e.naturalWidth, h = e.naturalHeight;
const c = document.createElement('canvas');
c.width = w;
c.height = h;
const x = c.getContext('2d', { willReadFrequently: true })!;
x.drawImage(o, 0, 0, w, h);
const go = grainLevel(x.getImageData(0, 0, w, h).data, w, h);
x.drawImage(e, 0, 0);
const img = x.getImageData(0, 0, w, h);
const ge = grainLevel(img.data, w, h);
const add = Math.min(5, Math.sqrt(Math.max(0, go * go - ge * ge)) * 0.75);
if (add < 0.6) return edited;
const d = img.data;
for (let i = 0; i < d.length; i += 4) {
// soft, mostly colourless grain like a phone sensor (a sum of randoms is close to the real noise shape)
const n = (Math.random() + Math.random() + Math.random() - 1.5) * 2 * add;
const lum = 0.5 + 0.5 * Math.min(1, (d[i] + d[i + 1] + d[i + 2]) / 380); // a bit more in mid-tones than in highlights
d[i] += n * lum + (Math.random() - 0.5) * add * 0.35;
d[i + 1] += n * lum;
d[i + 2] += n * lum + (Math.random() - 0.5) * add * 0.35;
}
x.putImageData(img, 0, 0);
return c.toDataURL('image/jpeg', 0.93);
} catch {
return edited;
}
}

