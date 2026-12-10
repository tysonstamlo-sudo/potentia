'use client';

// app/components/GuidedCamera.tsx — full-screen camera that coaches you into a good photo, then takes it by itself.
// Live checks (on the phone, ~7 times a second): face found, distance, centred, head straight, neutral face,
// light (dark / blown out / one-sided / yellow), sharpness, beauty filter, holding still.
// A face web is drawn on you while you line up. When everything is good it counts down and snaps a burst,
// keeping the sharpest frames. Used by the Face scan and Potentia Skin.

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, Sun, Crosshair, RotateCcw, Smile, Hand, Loader2 } from 'lucide-react';
import { getLandmarker, headPose, blendshapeMap } from '../../lib/faceAnalysis';
import { buildMesh, drawMesh, accentRGB, rgba, type Mesh, type Pt } from '../../lib/faceMesh';
import { measureFace, faceBounds, judge, topIssue, ISSUE_TEXT, type Issue, type ScanMode, type Verdict } from '../../lib/photoQuality';

export type GuidedResult = { frames: string[]; soft: Issue[] };

type Props = {
mode: ScanMode;
lang: string;
onClose: () => void;
onCapture: (r: GuidedResult) => void;
onNoCamera?: () => void;
};

const GOOD = '52 211 153'; // green when everything is right
const CHIPS: { key: string; icon: React.ElementType; en: string; my: string; issues: Issue[] }[] = [
{ key: 'light', icon: Sun, en: 'Light', my: 'အလင်း', issues: ['dark', 'dim', 'bright', 'uneven_light', 'color_cast'] },
{ key: 'pos', icon: Crosshair, en: 'Position', my: 'နေရာ', issues: ['no_face', 'many_faces', 'too_far', 'too_close', 'off_center', 'low_res'] },
{ key: 'angle', icon: RotateCcw, en: 'Straight', my: 'တည့်', issues: ['turned', 'chin', 'tilted'] },
{ key: 'face', icon: Smile, en: 'Relaxed', my: 'ပုံမှန်', issues: ['expression', 'eyes_closed', 'filter'] },
{ key: 'still', icon: Hand, en: 'Steady', my: 'ငြိမ်', issues: ['moving', 'blurry'] },
];

export default function GuidedCamera({ mode, lang, onClose, onCapture, onNoCamera }: Props) {
const L = (en: string, my: string) => (lang === 'my' ? my : en);
const videoRef = useRef<HTMLVideoElement | null>(null);
const canvasRef = useRef<HTMLCanvasElement | null>(null);
const ovalRef = useRef<HTMLDivElement | null>(null);
const streamRef = useRef<MediaStream | null>(null);
const meshRef = useRef<Mesh | null>(null);
const lmsRef = useRef<Pt[] | null>(null); // latest landmarks
const drawRef = useRef<Pt[] | null>(null); // smoothed landmarks being drawn
const readySince = useRef<number | null>(null);
const prevNose = useRef<Pt | null>(null);
const busy = useRef(false);
const alive = useRef(true);
const [modelOk, setModelOk] = useState<boolean | null>(null);
const [verdict, setVerdict] = useState<Verdict>({ hard: ['no_face'], soft: [] });
const [progress, setProgress] = useState(0);
const [snapping, setSnapping] = useState(false);
const [stuck, setStuck] = useState(false); // after a while, allow "take it anyway"
const verdictRef = useRef(verdict);
verdictRef.current = verdict;

// camera on
useEffect(() => {
alive.current = true;
(async () => {
try {
const big = mode === 'skin' ? 1920 : 1440;
const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: big }, height: { ideal: big } }, audio: false });
if (!alive.current) return stream.getTracks().forEach(t => t.stop());
streamRef.current = stream;
if (videoRef.current) videoRef.current.srcObject = stream;
} catch {
onNoCamera?.();
onClose();
}
})();
getLandmarker().then(() => alive.current && setModelOk(true)).catch(() => alive.current && setModelOk(false));
const t = setTimeout(() => alive.current && setStuck(true), 15000);
return () => {
alive.current = false;
clearTimeout(t);
streamRef.current?.getTracks().forEach(tr => tr.stop());
};
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

// where the camera picture sits on screen (it fills the screen, like a normal camera)
const cover = () => {
const v = videoRef.current!, c = canvasRef.current!;
const W = c.clientWidth, H = c.clientHeight;
const sc = Math.max(W / v.videoWidth, H / v.videoHeight);
return { W, H, sc, ox: (W - v.videoWidth * sc) / 2, oy: (H - v.videoHeight * sc) / 2 };
};

// live checks
useEffect(() => {
if (!modelOk) return;
const small = document.createElement('canvas');
let timer: ReturnType<typeof setTimeout>;
const loop = async () => {
if (!alive.current || busy.current) return;
const v = videoRef.current, oval = ovalRef.current;
if (v && v.videoWidth && oval && canvasRef.current) {
try {
const lm = await getLandmarker();
const k = 480 / Math.max(v.videoWidth, v.videoHeight);
small.width = Math.round(v.videoWidth * k);
small.height = Math.round(v.videoHeight * k);
small.getContext('2d')!.drawImage(v, 0, 0, small.width, small.height);
const res = lm.detect(small);
const faces: Pt[][] = res?.faceLandmarks ?? [];
if (!faces.length) {
lmsRef.current = null;
prevNose.current = null;
readySince.current = null;
setProgress(0);
setVerdict({ hard: ['no_face'], soft: [] });
} else {
const area = (f: Pt[]) => faceBounds(f).w * faceBounds(f).h;
let mi = 0;
faces.forEach((f, i) => { if (area(f) > area(faces[mi])) mi = i; });
const main = faces[mi];
if (!meshRef.current) meshRef.current = buildMesh(main, v.videoWidth / v.videoHeight);
lmsRef.current = main;
const b = faceBounds(main);
const { sc, ox, oy } = cover();
const or = oval.getBoundingClientRect(), cr = canvasRef.current.getBoundingClientRect();
const ovW = or.width, ovH = or.height;
const ovCx = or.left - cr.left + ovW / 2, ovCy = or.top - cr.top + ovH / 2;
// screen position (the preview is mirrored, so flip x)
const fx = cr.width - (b.cx * v.videoWidth * sc + ox);
const fy = b.cy * v.videoHeight * sc + oy;
const nose = main[1];
const motion = prevNose.current ? Math.hypot(nose.x - prevNose.current.x, nose.y - prevNose.current.y) / (b.w || 1) : 0;
prevNose.current = { x: nose.x, y: nose.y };
const verdictNow = judge({
mode,
faces: faces.length,
secondFaceBig: faces.some((f, i) => i !== mi && area(f) > area(main) * 0.25),
pose: headPose(res?.facialTransformationMatrixes?.[mi]?.data),
shapes: blendshapeMap(res?.faceBlendshapes?.[mi]?.categories),
stats: measureFace(v, v.videoWidth, v.videoHeight, main),
faceFrac: b.w,
fit: (b.w * v.videoWidth * sc) / ovW,
offset: { dx: (fx - ovCx) / ovW, dy: (fy - ovCy) / ovH },
motion,
});
setVerdict(verdictNow);
// countdown: 1 s when perfect, 2.2 s if only small warnings; moving restarts it
const now = performance.now();
if (verdictNow.hard.length || verdictNow.soft.includes('moving')) {
readySince.current = null;
setProgress(0);
} else {
readySince.current = readySince.current ?? now;
const need = verdictNow.soft.length ? 2200 : 1100;
const p = Math.min(1, (now - readySince.current) / need);
setProgress(p);
if (p >= 1) {
void capture();
return;
}
}
}
} catch {
/* one bad frame: keep going */
}
}
timer = setTimeout(loop, 140);
};
timer = setTimeout(loop, 300);
return () => clearTimeout(timer);
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [modelOk]);

// draw the face web (smoothed, 60 fps)
useEffect(() => {
let raf = 0;
const color = accentRGB();
const draw = () => {
raf = requestAnimationFrame(draw);
const c = canvasRef.current, v = videoRef.current;
if (!c || !v || !v.videoWidth) return;
const dpr = window.devicePixelRatio || 1;
if (c.width !== Math.round(c.clientWidth * dpr)) {
c.width = Math.round(c.clientWidth * dpr);
c.height = Math.round(c.clientHeight * dpr);
}
const ctx = c.getContext('2d')!;
ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
ctx.clearRect(0, 0, c.clientWidth, c.clientHeight);
const target = lmsRef.current, mesh = meshRef.current;
if (!target || !mesh) {
drawRef.current = null;
return;
}
const cur = drawRef.current;
drawRef.current = cur && cur.length === target.length ? target.map((p, i) => ({ x: cur[i].x + (p.x - cur[i].x) * 0.35, y: cur[i].y + (p.y - cur[i].y) * 0.35 })) : target.map(p => ({ ...p }));
const { sc, ox, oy } = cover();
const good = !verdictRef.current.hard.length;
drawMesh(ctx, drawRef.current, mesh, p => ({ x: p.x * v.videoWidth * sc + ox, y: p.y * v.videoHeight * sc + oy }), {
color: good ? GOOD : color,
alpha: good ? 0.42 : 0.3,
lineWidth: 0.8,
dots: true,
});
};
raf = requestAnimationFrame(draw);
return () => cancelAnimationFrame(raf);
}, []);

// take a burst and keep the sharpest frames
const capture = async () => {
const v = videoRef.current;
if (!v || !v.videoWidth || busy.current) return;
busy.current = true;
setSnapping(true);
const lms = lmsRef.current;
const mirrored = lms ? lms.map(p => ({ x: 1 - p.x, y: p.y })) : null;
const n = mode === 'face' ? 8 : 6;
const shots: { url: string; sharp: number }[] = [];
for (let i = 0; i < n; i++) {
const c = document.createElement('canvas');
c.width = v.videoWidth;
c.height = v.videoHeight;
const x = c.getContext('2d')!;
x.translate(c.width, 0);
x.scale(-1, 1);
x.drawImage(v, 0, 0);
const st = mirrored ? measureFace(c, c.width, c.height, mirrored) : null;
shots.push({ url: c.toDataURL('image/jpeg', 0.93), sharp: st?.sharp ?? 0 });
await new Promise(r => setTimeout(r, 110));
}
const keep = mode === 'face' ? 5 : 2;
const best = [...shots].sort((a, b) => b.sharp - a.sharp).slice(0, keep).map(s => s.url);
if (navigator.vibrate) navigator.vibrate(30);
streamRef.current?.getTracks().forEach(t => t.stop());
onCapture({ frames: best, soft: verdictRef.current.soft });
};

const top = topIssue(verdict.hard) ?? topIssue(verdict.soft);
const ready = modelOk !== false && !verdict.hard.length;
const message = snapping
? L('Got it. Hold still…', 'ရပြီ။ မလှုပ်ပါနဲ့…')
: modelOk === null
? L('Starting the face guide…', 'Face guide စတင်နေပါတယ်…')
: modelOk === false
? L('Face in the outline, good light, then tap the button', 'မျက်နှာကို ဘောင်ထဲထား၊ အလင်းကောင်းကောင်းနဲ့ ခလုတ်နှိပ်ပါ')
: ready && !verdict.soft.length
? L('Perfect. Hold still…', 'ကောင်းပါတယ်။ မလှုပ်ပါနဲ့…')
: top
? L(...ISSUE_TEXT[top])
: L('Hold still…', 'မလှုပ်ပါနဲ့…');
const ringColor = ready ? (verdict.soft.length ? '#F5B942' : `rgb(${GOOD})`) : 'rgba(255,255,255,0.7)';
const all = [...verdict.hard, ...verdict.soft];

if (typeof document === 'undefined') return null;
return createPortal(
<div className="fixed inset-0 bg-black flex flex-col select-none" style={{ zIndex: 9999 }}>
<div className="relative flex-1 overflow-hidden">
<video ref={videoRef} autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" style={{ transform: 'scaleX(-1)' }} />
<canvas ref={canvasRef} className="absolute inset-0 w-full h-full pointer-events-none" style={{ transform: 'scaleX(-1)' }} />
{/* dim everything outside the outline */}
<div
ref={ovalRef}
className="absolute left-1/2 rounded-[50%] pointer-events-none"
style={{ top: '44%', transform: 'translate(-50%, -50%)', width: 'min(76vw, 380px)', aspectRatio: '3 / 4', boxShadow: '0 0 0 9999px rgba(0,0,0,0.38)' }}
>
<svg viewBox="0 0 300 400" className="absolute inset-0 w-full h-full overflow-visible">
<ellipse cx="150" cy="200" rx="148" ry="198" fill="none" stroke={ringColor} strokeWidth="3" opacity={0.9} />
{progress > 0 && (
<ellipse
cx="150" cy="200" rx="148" ry="198" fill="none" stroke={`rgb(${GOOD})`} strokeWidth="7" strokeLinecap="round"
pathLength={100} strokeDasharray={`${progress * 100} 100`} transform="rotate(-90 150 200)"
style={{ filter: `drop-shadow(0 0 8px rgb(${GOOD}))` }}
/>
)}
</svg>
</div>

{/* instruction */}
<div className="absolute inset-x-0 flex justify-center px-5" style={{ top: 'max(env(safe-area-inset-top), 14px)', paddingTop: 50 }}>
<div
className="rounded-2xl px-4 py-2.5 text-center text-[16px] font-bold text-white max-w-[88%]"
style={{ background: ready && !verdict.soft.length ? `rgba(${GOOD.split(' ').join(',')},0.9)` : 'rgba(0,0,0,0.6)', backdropFilter: 'blur(10px)', color: ready && !verdict.soft.length ? '#04130d' : '#fff' }}
>
{message}
</div>
</div>
<button
onClick={onClose}
aria-label={L('Close camera', 'ကင်မရာ ပိတ်')}
className="absolute right-4 rounded-full p-2.5 bg-black/55 text-white"
style={{ top: 'max(env(safe-area-inset-top), 14px)' }}
>
<X className="w-5 h-5" />
</button>

{/* checklist */}
{modelOk && (
<div className="absolute inset-x-0 bottom-3 flex justify-center gap-1.5 px-3 flex-wrap">
{CHIPS.map(c => {
const bad = c.issues.some(i => verdict.hard.includes(i));
const warn = !bad && c.issues.some(i => all.includes(i));
const Icon = c.icon;
return (
<span
key={c.key}
className="flex items-center gap-1 rounded-full px-2.5 py-1.5 text-[11px] font-bold"
style={{
background: bad ? 'rgba(0,0,0,0.6)' : warn ? 'rgba(245,185,66,0.92)' : rgba(GOOD, 0.92),
color: bad ? '#fff' : '#111',
backdropFilter: 'blur(8px)',
}}
>
{bad || warn ? <Icon className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
{L(c.en, c.my)}
</span>
);
})}
</div>
)}
</div>

<div className="flex flex-col items-center gap-2 pt-4 bg-black" style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}>
<button
onClick={() => void capture()}
disabled={snapping || (modelOk !== false && !ready && !stuck)}
aria-label={L('Take photo', 'ဓာတ်ပုံ ရိုက်')}
className="w-[76px] h-[76px] rounded-full border-4 flex items-center justify-center disabled:opacity-35 transition-opacity"
style={{ borderColor: ready ? `rgb(${GOOD})` : '#fff' }}
>
{snapping ? <Loader2 className="w-7 h-7 animate-spin text-white" /> : <span className="w-[58px] h-[58px] rounded-full" style={{ background: ready ? `rgb(${GOOD})` : '#fff' }} />}
</button>
<span className="text-[11px] text-white/65 text-center px-6">
{modelOk
? ready
? L('It takes the photo by itself. Or tap the button.', 'သူ့အလိုလို ရိုက်ပါလိမ့်မယ်။ ခလုတ်နှိပ်လည်း ရပါတယ်။')
: stuck
? L('Having trouble? You can take it anyway. The scan will still check it.', 'အဆင်မပြေဘူးလား? ဒီအတိုင်း ရိုက်လို့ရပါတယ်။ Scan က ထပ်စစ်ပါလိမ့်မယ်။')
: L('Follow the tip at the top. Daylight from a window works best.', 'အပေါ်က အကြံကို လိုက်လုပ်ပါ။ ပြတင်းပေါက်က နေ့အလင်းက အကောင်းဆုံးပါ။')
: L('No filter, no beauty mode.', 'Filter / beauty mode မသုံးပါနဲ့။')}
</span>
</div>
</div>,
document.body
);
}

