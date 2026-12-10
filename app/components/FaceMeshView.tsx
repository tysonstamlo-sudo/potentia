'use client';

// app/components/FaceMeshView.tsx — your photo with the face web and measurement lines drawn on it.
// "scan": the web sweeps down the face, then the measurements draw in one by one (shown while analysing).
// "result": the finished web, faint, with labelled measurement lines.

import React, { useEffect, useMemo, useRef } from 'react';
import { buildMesh, drawMesh, drawMeasures, accentRGB, type Pt } from '../../lib/faceMesh';
import { useLang } from '../../lib/i18n';

export default function FaceMeshView({
src,
landmarks,
variant = 'result',
className = '',
imgClassName = 'block w-full h-auto',
}: {
src: string;
landmarks: Pt[];
variant?: 'scan' | 'result';
className?: string;
imgClassName?: string;
}) {
const { lang } = useLang();
const imgRef = useRef<HTMLImageElement | null>(null);
const canvasRef = useRef<HTMLCanvasElement | null>(null);
const mesh = useMemo(() => (landmarks.length >= 468 ? buildMesh(landmarks) : null), [landmarks]);

useEffect(() => {
if (!mesh) return;
let raf = 0;
const start = performance.now();
const color = accentRGB(canvasRef.current);
const frame = () => {
const img = imgRef.current, c = canvasRef.current;
if (!img || !c) return;
const W = img.clientWidth, H = img.clientHeight;
if (!W || !H) {
raf = requestAnimationFrame(frame);
return;
}
const dpr = window.devicePixelRatio || 1;
if (c.width !== Math.round(W * dpr) || c.height !== Math.round(H * dpr)) {
c.width = Math.round(W * dpr);
c.height = Math.round(H * dpr);
}
const ctx = c.getContext('2d')!;
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
ctx.clearRect(0, 0, W, H);
// the photo may be cropped to fit its box (object-cover): map landmarks the same way
const nw = img.naturalWidth || W, nh = img.naturalHeight || H;
const cover = getComputedStyle(img).objectFit === 'cover';
const sc = cover ? Math.max(W / nw, H / nh) : W / nw;
const ox = cover ? (W - nw * sc) / 2 : 0, oy = cover ? (H - nh * sc) / 2 : 0;
const toPx = (p: Pt) => ({ x: p.x * nw * sc + ox, y: p.y * nh * sc + oy });
const label = (m: { en: string; my: string }) => (lang === 'my' ? m.my : m.en);

if (variant === 'scan') {
const t = (performance.now() - start) / 1000;
const sweep = Math.min(1, t / 1.8);
drawMesh(ctx, landmarks, mesh, toPx, { color, progress: sweep, alpha: 0.5, lineWidth: 0.9, dots: true });
if (sweep < 1) {
// glowing scan line at the sweep front
let top = 1, bot = 0;
for (const p of landmarks) { top = Math.min(top, p.y); bot = Math.max(bot, p.y); }
const y = toPx({ x: 0, y: top + (bot - top) * sweep }).y;
const g = ctx.createLinearGradient(0, y - 18, 0, y + 2);
g.addColorStop(0, 'rgba(0,0,0,0)');
g.addColorStop(1, `rgba(${color.split(/\s+/).join(',')},0.55)`);
ctx.fillStyle = g;
ctx.fillRect(0, y - 18, W, 20);
} else {
drawMeasures(ctx, landmarks, toPx, color, Math.min(1, (t - 1.8) / 2.6), t > 2.2 ? label : undefined);
}
raf = requestAnimationFrame(frame);
} else {
drawMesh(ctx, landmarks, mesh, toPx, { color, alpha: 0.22, lineWidth: 0.7, dots: false });
drawMeasures(ctx, landmarks, toPx, color, 1, label);
}
};
const img = imgRef.current;
if (img && !img.complete) img.onload = () => frame();
frame();
const ro = new ResizeObserver(() => variant === 'result' && frame());
if (img) ro.observe(img);
return () => {
cancelAnimationFrame(raf);
ro.disconnect();
};
}, [mesh, landmarks, variant, lang]);

return (
<div className={`relative ${className}`}>
{/* eslint-disable-next-line @next/next/no-img-element */}
<img ref={imgRef} src={src} alt="" className={imgClassName} />
<canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" />
</div>
);
}

