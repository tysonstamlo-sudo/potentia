'use client';

import React, { useState, useRef, useEffect } from 'react';
import { supabase } from '../../lib/supabase';
import { PlanView } from './FullPlan';
import { buildPlan } from '../../lib/improvementPlan';
import { analyzeSkin, type SkinReading } from '../../lib/skinAnalysis';
import { useLang } from '../../lib/i18n';
import { buildScanFeedback, type ScanFeedback, type ScanSnapshot } from '../../lib/scanFeedback';
import {
analyzeFace,
analyzeFaceBurst,
preloadFaceModel,
FaceAnalysisError,
GROUP_LABELS,
formatValue,
formatIdeal,
faceTier,
faceTiers,
topTierPending,
TOP_TIER_MIN_SCANS,
blendScores,
type FaceAnalysis,
type GroupKey,
} from '../../lib/faceAnalysis';
import { callAi, toAiImage } from '../../lib/aiClient';
import type { AiRating } from '../api/ai/rate/route';
import SideProfileScan from './SideProfileScan';
import ProgressGallery from './ProgressGallery';
import ScanPicks from './ScanPicks';
import { fmtMMK, planMmk, LITE_TIERS } from '../../lib/payments';
import { track } from '../../lib/track';
import { notify } from '../../lib/notify';
import { addPhoto, lastPhoto } from '../../lib/gallery';
import GuidedCamera from './GuidedCamera';
import FaceMeshView from './FaceMeshView';
import { checkStill, topIssue, ISSUE_TEXT, type Issue } from '../../lib/photoQuality';
import {
Camera,
Upload,
Sparkles,
Lock,
Crown,
RefreshCw,
X,
ImageIcon,
TrendingUp,
Share2,
Gauge,
AlertTriangle,
Ruler,
Target,
ScanFace,
Images,
} from 'lucide-react';

type FaceScanProps = {
isPremium: boolean;
onGoPremium: () => void;
/** paid Premium (not the free trial): unlocks the morph */
canMorph?: boolean;
onTrial?: boolean;
/** opens the Morph tab */
onOpenMorph?: () => void;
};

const cardStyle: React.CSSProperties = {
background: 'rgb(var(--surface) / 0.5)',
border: '1px solid rgb(var(--muted) / 0.14)',
backdropFilter: 'blur(10px)',
};

const accentCardStyle: React.CSSProperties = {
background: 'linear-gradient(160deg, rgb(var(--gold) / 0.08), rgb(var(--surface) / 0.3))',
border: '1px solid rgb(var(--gold) / 0.22)',
backdropFilter: 'blur(10px)',
};

function scoreColor(score: number) {
if (score < 4.8) return 'rgb(var(--muted))';
if (score < 6.5) return 'rgb(var(--gold) / 0.55)';
if (score < 8) return 'rgb(var(--gold) / 0.8)';
return 'rgb(var(--gold))';
}

function verdict(score: number) {
if (score >= 8) return 'Exceptional structure. Few measurements deviate from the ideal canon.';
if (score >= 6.5) return 'Above average structure. A few measurements are pulling the score down.';
if (score >= 5) return 'Average structure. Several measurements sit away from the ideal ranges.';
if (score >= 3.5) return 'Below average structure. Multiple measurements deviate notably from the ideal.';
return 'Significant deviation on most measurements. Structure is the weakest part of your reading.';
}

const ERROR_COPY: Record<string, string> = {
NO_FACE: 'No face detected. Use a clear, well-lit, front-facing photo with your whole face visible.',
NOT_FRONTAL: 'Your face is turned. Look straight at the camera, chin level, and try again.',
EXPRESSION: 'Keep a neutral face: mouth closed, no smile, eyes open. Then try again.',
TOO_CLOSE: 'You are too close. Hold the phone at arm’s length so your whole head and some shoulder are in frame.',
TOO_SMALL: 'Your face is too small in the frame. Move closer or crop tighter.',
LOAD_FAILED: 'Could not load the face model. Check your connection and try again.',
IMAGE_FAILED: 'That image could not be read. Try a different photo.',
};

const DAY_MS = 24 * 60 * 60 * 1000;
const ADMIN_ID = '0ae23fa9-66ba-446d-8f3d-a06d49ee8760';

/** Upside estimate: grooming/leanness/skin. More upside when the AI saw face fat (losing it changes a lot). */
function potentialFor(overall: number, bloat?: AiRating['bloat']) {
const extra = bloat === 'heavy' ? 1.2 : bloat === 'moderate' ? 0.7 : 0;
const up = Math.min(1.4 + extra, (10 - overall) * 0.18 + 0.2 + extra);
return Math.round(Math.min(10, Math.max(1, overall + up)) * 10) / 10;
}

const AI_PARTS: { key: keyof NonNullable<AiRating['sub']>; en: string; my: string }[] = [
{ key: 'leanness', en: 'Leanness (no bloat)', my: 'မျက်နှာ အဆီ နည်းမှု' },
{ key: 'jaw', en: 'Jaw & chin', my: 'မေးရိုး နှင့် မေးစေ့' },
{ key: 'eyes', en: 'Eye area', my: 'မျက်လုံး ပတ်ဝန်းကျင်' },
{ key: 'dimorphism', en: 'Masculine / feminine', my: 'ယောကျာ်းဆန်မှု / မိန်းမဆန်မှု' },
{ key: 'skin', en: 'Skin', my: 'အသားအရေ' },
{ key: 'harmony', en: 'Harmony', my: 'ဟန်ချက်ညီမှု' },
];

type Step = 'front' | 'eye' | 'nose';
const STEP_COPY: Record<Step, { n: number; title: string; how: string }> = {
front: { n: 1, title: 'Front face', how: 'Look straight at the camera, face the light, neutral face, no glasses.' },
eye: { n: 2, title: 'Eye close-up', how: 'Hold the phone about 15 cm away. One eye in the top box, the skin under it in the bottom box.' },
nose: { n: 3, title: 'Nose close-up', how: 'Fill the box with your nose. Good light, no flash, no filter.' },
};

export default function FaceScan({ isPremium, onGoPremium, onOpenMorph }: FaceScanProps) {
const [showSide, setShowSide] = useState(false);
const { t, lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
// translate the auto-built progress tags, e.g. "Jaw up 1.0" / "Eye spacing improved"
const tTag = (w: string) => {
const m = w.match(/^(.*) (up|down) ([\d.]+)$/);
if (m) return t(m[2] === 'up' ? '{g} up {d}' : '{g} down {d}', { g: t(m[1]), d: m[3] });
const i = w.match(/^(.*) improved$/);
if (i) return t('{m} improved', { m: t(i[1]) });
return t(w);
};
const [gender, setGender] = useState<'male' | 'female'>('male');
// Time of your most recent saved scan. The free limit is checked against the
// database, so clearing browser storage or switching device does not reset it.
const [lastScanAt, setLastScanAt] = useState<number | null>(null);
const [limitLoaded, setLimitLoaded] = useState(false);
const [status, setStatus] = useState<'idle' | 'capture' | 'scanning' | 'result' | 'error'>('idle');
const [result, setResult] = useState<FaceAnalysis | null>(null);
const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
const [skin, setSkin] = useState<SkinReading | null>(null);
const [frontBurst, setFrontBurst] = useState<string[]>([]);
const [capturing, setCapturing] = useState(false);
const [stableOverall, setStableOverall] = useState<number | null>(null);
// how many camera scans the shown score is averaged from (top tier needs 3), and whether this one was a live camera scan
const [scanCount, setScanCount] = useState(1);
const [isCameraScan, setIsCameraScan] = useState(true);
const [step, setStep] = useState<Step>('front');
const [shots, setShots] = useState<Partial<Record<Step, string>>>({});
const [source, setSource] = useState<'camera' | 'upload'>('camera');
const [errorMsg, setErrorMsg] = useState('');
const [imagePreview, setImagePreview] = useState<string | null>(null);
const [cameraActive, setCameraActive] = useState(false);
// AI judge (null = not used: no key yet, offline, or limit reached) + raw scores for the admin test view
const [aiRating, setAiRating] = useState<AiRating | null>(null);
const [geoOverall, setGeoOverall] = useState<number | null>(null);
const [aiNote, setAiNote] = useState('');
const [uid, setUid] = useState<string | null>(null);
const [showGallery, setShowGallery] = useState(false);
const [tier, setTier] = useState<string | null>(null); // which plan they are on
const [ghost, setGhost] = useState<string | null>(null); // last photo, shown faintly over the camera
const [ghostOn, setGhostOn] = useState(true);
const [guided, setGuided] = useState(false); // full-screen coached camera for the front photo
const [photoCheck, setPhotoCheck] = useState<{ hard: Issue[]; soft: Issue[] } | null>(null); // quality of the front photo
const [scanVis, setScanVis] = useState<{ img: string; lms: { x: number; y: number }[] } | null>(null); // face web while analysing
const [scanPhase, setScanPhase] = useState(0);

const fileInputRef = useRef<HTMLInputElement>(null);
const videoRef = useRef<HTMLVideoElement>(null);
const streamRef = useRef<MediaStream | null>(null);

// Ghost overlay: load the last progress photo so you can line up the same way every time
useEffect(() => {
if (status === 'idle' || status === 'capture') lastPhoto().then(p => setGhost(p?.frame ?? null));
}, [status]);

useEffect(() => {
preloadFaceModel();
const fetchGender = async () => {
const { data: { session } } = await supabase.auth.getSession();
if (!session) {
setLimitLoaded(true);
return;
}
setUid(session.user.id);
const { data: last } = await supabase
.from('scans')
.select('created_at')
.eq('user_id', session.user.id)
.order('created_at', { ascending: false })
.limit(1);
if (last && last[0]) setLastScanAt(new Date(last[0].created_at).getTime());
setLimitLoaded(true);
const { data: profile } = await supabase
.from('profiles')
.select('gender, subscription_tier')
.eq('id', session.user.id)
.single();
if (profile?.gender === 'male' || profile?.gender === 'female') setGender(profile.gender);
setTier(profile?.subscription_tier ?? null);
};
fetchGender();
return () => {
streamRef.current?.getTracks().forEach(t => t.stop());
};
}, []);

// steps shown under the face web while analysing
useEffect(() => {
if (status !== 'scanning') return;
const id = setInterval(() => setScanPhase(p => p + 1), 1150);
return () => clearInterval(id);
}, [status]);

// Full breakdown is open on your local dev server so you can test without paying.
const showFull = isPremium || process.env.NODE_ENV === 'development';
// Taster plans (24-Hour Pass, Standard): scores, weak points, skin results. The plan, the skin "what to do",
// the measurement table and the morph are for Silver and up.
const lite = isPremium && LITE_TIERS.includes(tier ?? '');
const fullPlan = showFull && !lite;
const goFull = () => {
track('unlock_tap', { plan: '1month' });
try {
sessionStorage.setItem('potentia_plan', '1month');
} catch {
/* ignore */
}
onGoPremium();
};

// Count who sees locked results (free) and the taster banner (24-Hour Pass, Standard). Admin -> Stats.
useEffect(() => {
if (status !== 'result' || !result) return;
if (!showFull) track('locked_seen');
else if (lite) track('taster_seen');
}, [status, result, showFull, lite]);
// The score we show: averaged with recent scans when there are any (steadier than one photo)
const shownOverall = stableOverall ?? result?.overall ?? 0;

const msUntilNext = lastScanAt ? Math.max(0, lastScanAt + DAY_MS - Date.now()) : 0;
const hoursUntilNext = Math.ceil(msUntilNext / (60 * 60 * 1000));
const canScan = isPremium || !limitLoaded ? true : msUntilNext === 0;
const limitLabel = canScan ? t('1 free scan available') : t('Next scan in {h}h', { h: hoursUntilNext });

const openFilePicker = () => {
if (!canScan) return;
if (status === 'idle') {
setStep('front');
setShots({});
}
setSource('upload');
if (status === 'idle') track('scan_start', { source: 'upload' });
fileInputRef.current?.click();
};

const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
const file = e.target.files?.[0];
if (!file) return;
const reader = new FileReader();
reader.onload = () => {
const url = reader.result as string;
setImagePreview(url);
setStatus('capture');
if (step === 'front') {
setPhotoCheck(null);
checkStill(url, 'face').then(setPhotoCheck);
}
};
reader.readAsDataURL(file);
e.target.value = '';
};

const startCamera = async (forStep?: Step) => {
const st = forStep ?? (status === 'idle' ? 'front' : step);
if (!canScan) return;
if (status === 'idle') track('scan_start', { source: 'camera' });
if (status === 'idle') {
setStep('front');
setShots({});
}
setSource('camera');
if (st === 'front') {
// the front photo is the one that gets scored: full-screen camera that coaches you and snaps by itself
setStatus('capture');
setImagePreview(null);
setPhotoCheck(null);
setGuided(true);
return;
}
try {
const stream = await navigator.mediaDevices.getUserMedia({
video: { facingMode: 'user', width: { ideal: 1920 }, height: { ideal: 1920 } },
});
streamRef.current = stream;
setCameraActive(true);
setStatus('capture');
setImagePreview(null);
setTimeout(() => {
if (videoRef.current) videoRef.current.srcObject = stream;
}, 100);
} catch {
alert('Camera access denied or unavailable. Try uploading a photo instead.');
}
};

const stopCamera = () => {
streamRef.current?.getTracks().forEach(track => track.stop());
streamRef.current = null;
setCameraActive(false);
};

const grabFrame = () => {
const video = videoRef.current;
if (!video) return null;
const canvas = document.createElement('canvas');
canvas.width = video.videoWidth;
canvas.height = video.videoHeight;
const ctx = canvas.getContext('2d');
if (!ctx) return null;
ctx.translate(canvas.width, 0);
ctx.scale(-1, 1);
ctx.drawImage(video, 0, 0);
return canvas.toDataURL('image/jpeg', 0.92);
};

// Front photo: take 5 quick frames and combine them later, so one bad frame can't swing the score
const capturePhoto = async () => {
if (!videoRef.current || capturing) return;
if (step !== 'front') {
const one = grabFrame();
if (one) setImagePreview(one);
stopCamera();
return;
}
setCapturing(true);
const frames: string[] = [];
for (let i = 0; i < 5; i++) {
const f = grabFrame();
if (f) frames.push(f);
await new Promise(r => setTimeout(r, 180));
}
setCapturing(false);
if (!frames.length) return;
setFrontBurst(frames);
setImagePreview(frames[Math.floor(frames.length / 2)]);
stopCamera();
};

const cancelCapture = () => {
stopCamera();
setImagePreview(null);
setFrontBurst([]);
setShots({});
setStep('front');
setStatus('idle');
};

const retake = () => {
setImagePreview(null);
setPhotoCheck(null);
if (step === 'front') setFrontBurst([]);
if (source === 'camera') startCamera();
else fileInputRef.current?.click();
};

// Save this step's photo and move on (or analyse after the last one)
const nextStep = () => {
if (!imagePreview) return;
const updated = { ...shots, [step]: imagePreview };
setShots(updated);
if (step === 'nose') {
runScan(updated);
return;
}
const next: Step = step === 'front' ? 'eye' : 'nose';
setStep(next);
setImagePreview(null);
setPhotoCheck(null);
if (source === 'camera') startCamera(next);
};

// Analyse with the photos taken so far (close-ups are optional)
const analyzeNow = () => {
const updated = imagePreview ? { ...shots, [step]: imagePreview } : shots;
stopCamera();
setShots(updated);
runScan(updated);
};

const runScan = async (sh: Partial<Record<Step, string>>) => {
if (!sh.front) return;
stopCamera();
setScanVis(null);
setScanPhase(0);
setStatus('scanning');
const started = Date.now();
try {
// Camera: combine the 5 frames. Upload: single photo.
const geoAnalysis =
frontBurst.length > 1 ? await analyzeFaceBurst(frontBurst, gender) : await analyzeFace(sh.front, gender);
const visAt = Date.now();
if (geoAnalysis.landmarks?.length) setScanVis({ img: geoAnalysis.croppedImage ?? sh.front, lms: geoAnalysis.landmarks });

// AI judge: one cropped frame. Sees face fat, jaw definition, eye area, skin.
let ai: AiRating | null = null;
let note = '';
try {
const img = await toAiImage(geoAnalysis.croppedImage ?? sh.front, 640, 0.85);
const r = await callAi<AiRating>('/api/ai/rate', { image: img, gender });
if (r.ok) {
ai = r.data;
if (!r.data.usable) note = `not usable: ${r.data.reason ?? (r.data.minor ? 'minor' : '?')}`;
} else note = `error: ${r.code}`;
} catch (e) {
note = `crash: ${(e as Error).message}`;
/* AI is optional: fall back to the on-device score */
}
setAiNote(note);
if (ai?.minor) {
setErrorMsg(
L(
'Potentia is for people 18 and over, so we can’t rate this face. If you are 18+, try again in better light or contact us.',
'Potentia ကို အသက် ၁၈ နှစ်နှင့်အထက်သာ သုံးနိုင်ပါတယ်။ ဒါကြောင့် ဒီမျက်နှာကို အဆင့်မသတ်မှတ်ပေးနိုင်ပါ။ ၁၈ နှစ်ပြည့်ပြီးဆိုရင် အလင်းကောင်းကောင်းနဲ့ ပြန်ကြိုးစားပါ (သို့) ကျွန်ုပ်တို့ကို ဆက်သွယ်ပါ။'
)
);
track('scan_fail', { code: 'under_18' });
setStatus('error');
return;
}
const aiOk = ai?.usable && typeof ai.score === 'number' ? ai : null;
const finalOverall = blendScores(geoAnalysis.overall, aiOk?.score);
const analysis: FaceAnalysis = {
...geoAnalysis,
overall: finalOverall,
potential: aiOk ? potentialFor(finalOverall, aiOk.bloat) : geoAnalysis.potential,
};
setGeoOverall(geoAnalysis.overall);
setAiRating(aiOk);
let skinReading: SkinReading | null = null;
try {
skinReading = await analyzeSkin({
front: analysis.croppedImage ?? sh.front,
landmarks: analysis.landmarks,
eye: sh.eye,
nose: sh.nose,
});
} catch {
/* skin is optional */
}
setSkin(skinReading);
// let the face web and measurements finish drawing (about 4.5 s) so people see what was measured
const wait = Math.max(0, 1600 - (Date.now() - started), 4600 - (Date.now() - visAt));
await new Promise(r => setTimeout(r, wait));
// Compare with earlier scans before saving this one
let fb: ScanFeedback | null = null;
let shownScore = analysis.overall;
try {
const { data: { session } } = await supabase.auth.getSession();
if (session) {
const { data: prev } = await supabase
.from('scans')
.select('overall, groups, measurements, created_at, source')
.eq('user_id', session.user.id)
.order('created_at', { ascending: false })
.limit(8);
fb = buildScanFeedback(
{ overall: analysis.overall, groups: analysis.groups, measurements: analysis.measurements },
(prev ?? []) as ScanSnapshot[],
);
// Your score = average of this camera scan and up to 4 recent camera scans (last 3 weeks).
// Faces don't change day to day, so this stops the number jumping and stops one lucky photo
// from deciding your tier. Uploaded photos are never mixed in (they can be edited).
const camera = frontBurst.length > 1;
setIsCameraScan(camera);
const recent = camera
? ((prev ?? []) as { overall: number; created_at: string; source?: string | null }[])
.filter(p => (p.source ?? 'camera') !== 'upload')
.filter(p => Date.now() - new Date(p.created_at).getTime() < 21 * 24 * 3600 * 1000)
.slice(0, 4)
.map(p => Number(p.overall))
: [];
setScanCount(1 + recent.length);
if (recent.length) {
const all = [analysis.overall, ...recent];
shownScore = Math.round((all.reduce((a, b) => a + b, 0) / all.length) * 10) / 10;
setStableOverall(shownScore);
} else {
setStableOverall(null);
}
}
} catch {
/* feedback is optional */
}
setFeedback(fb);
setResult(analysis);
setStatus('result');
// Save to history (best-effort; never blocks the result)
try {
const { data: { session } } = await supabase.auth.getSession();
if (session) {
await supabase.from('scans').insert({
user_id: session.user.id,
overall: analysis.overall,
potential: analysis.potential,
groups: analysis.groups,
skin: skinReading,
source: frontBurst.length > 1 ? 'camera' : 'upload',
geo_overall: geoAnalysis.overall,
ai: aiOk ? { score: aiOk.score, sub: aiOk.sub, bloat: aiOk.bloat } : null,
measurements: analysis.measurements.map(m => ({
key: m.key,
value: Math.round(m.value * 1000) / 1000,
score: Math.round(m.score * 10) / 10,
})),
});
// tell friends if this camera scan passed their score
if (frontBurst.length > 1) notify('scan_done', 'latest');
}
} catch {
/* history save failed — ignore */
}
// Progress gallery: camera scans only, saved on this phone (never uploaded)
if (frontBurst.length > 1 && sh.front) {
addPhoto({ face: analysis.croppedImage || sh.front, frame: sh.front, score: shownScore });
}
if (!isPremium) setLastScanAt(Date.now());
} catch (e) {
const code = e instanceof FaceAnalysisError ? e.code : 'IMAGE_FAILED';
setErrorMsg(ERROR_COPY[code] || 'Something went wrong. Try again.');
track('scan_fail', { code: String(code) });
setStatus('error');
}
};

const resetScan = () => {
setStatus('idle');
setResult(null);
setFeedback(null);
setSkin(null);
setStableOverall(null);
setScanCount(1);
setIsCameraScan(true);
setAiRating(null);
setGeoOverall(null);
setFrontBurst([]);
setShots({});
setStep('front');
setImagePreview(null);
setErrorMsg('');
setPhotoCheck(null);
setScanVis(null);
};

const shareResult = async () => {
if (!result) return;
const text = `Potentia structure reading — Overall ${shownOverall}/10, Potential ${result.potential}/10`;
try {
if (navigator.share) await navigator.share({ text, title: 'Potentia' });
else {
await navigator.clipboard.writeText(text);
alert('Copied your reading to clipboard.');
}
} catch {
/* cancelled */
}
};

const primaryBtn = { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' } as React.CSSProperties;
const ghostBtn = { background: 'rgb(var(--muted) / 0.1)' } as React.CSSProperties;

return (
<div className="space-y-6 font-body">
<style>{`
@keyframes scanLine {
0% { top: 0%; opacity: 0; } 10% { opacity: 1; } 90% { opacity: 1; } 100% { top: 100%; opacity: 0; }
}
@keyframes scanPulse { 0%, 100% { opacity: 0.3; } 50% { opacity: 0.8; } }
.scan-line {
position: absolute; left: 0; right: 0; height: 2px;
background: linear-gradient(90deg, transparent, rgb(var(--gold)), transparent);
box-shadow: 0 0 12px 2px rgb(var(--gold) / 0.6);
animation: scanLine 2s ease-in-out infinite;
}
.scan-grid {
background-image: linear-gradient(rgb(var(--gold) / 0.08) 1px, transparent 1px),
linear-gradient(90deg, rgb(var(--gold) / 0.08) 1px, transparent 1px);
background-size: 20px 20px; animation: scanPulse 2s ease-in-out infinite;
}
.portrait-ring { filter: drop-shadow(0 0 22px rgb(var(--glow) / 0.3)); }
.score-bar-track { background: rgb(var(--muted) / 0.15); }
.score-bar-fill { transition: width 0.9s cubic-bezier(0.16, 1, 0.3, 1); }
`}</style>

{/* Header */}
<div className="flex items-center justify-between p-5 rounded-2xl" style={cardStyle}>
<div>
<span className="text-[10px] tracking-[0.3em] text-[rgb(var(--muted))] uppercase block mb-1.5">{t("Reading")}</span>
<h2 className="font-display text-xl text-[rgb(var(--gold))] font-semibold">{t("Facial Structure Scan")}</h2>
</div>
<div
className="flex items-center gap-2 px-3 py-1.5 rounded-full text-[11px] tracking-wide"
style={{
background: isPremium ? 'rgb(var(--gold) / 0.12)' : 'rgb(var(--muted) / 0.1)',
color: isPremium ? 'rgb(var(--gold))' : 'rgb(var(--muted))',
}}
>
{isPremium && <Crown className="w-3 h-3" />}
{isPremium ? t('Unlimited') : limitLabel}
</div>
</div>

<input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />

{/* Idle */}
{status === 'idle' && (
<div className="rounded-2xl p-10 flex flex-col items-center text-center" style={cardStyle}>
<div className="relative w-24 h-24 mb-6 portrait-ring">
<svg className="w-24 h-24 -rotate-90" viewBox="0 0 108 108">
<circle cx="54" cy="54" r="52" fill="none" style={{ stroke: 'rgb(var(--muted) / 0.2)' }} strokeWidth="1" />
<circle cx="54" cy="54" r="44" style={{ fill: 'rgb(var(--surface))', stroke: 'rgb(var(--gold) / 0.45)' }} strokeWidth="1" />
</svg>
<div className="absolute inset-0 flex items-center justify-center">
<ImageIcon className="w-7 h-7 text-[rgb(var(--gold))]" />
</div>
</div>
<h3 className="font-display text-lg text-[rgb(var(--gold))] font-semibold mb-2">{t("Measure your face")}</h3>
<p className="text-sm text-[rgb(var(--muted))] mb-2 max-w-xs">
{t("We map 478 facial landmarks and measure real ratios: symmetry, thirds, canthal tilt, eye spacing, jaw width.")}
</p>
<p className="text-[11px] text-[rgb(var(--muted))] mb-8 max-w-xs">
{L(
'Front-facing, neutral expression, hair off the face, even lighting. Measurements run on your device; one cropped face photo is checked by our AI judge (Google Gemini) and is not stored.',
'ရှေ့တည့်တည့်ကြည့်၊ မျက်နှာ ပုံမှန်ထား၊ ဆံပင် မျက်နှာပေါ် မကျစေနဲ့၊ အလင်း ညီညီ။ တိုင်းတာမှုတွေကို သင့်ဖုန်းပေါ်မှာ လုပ်ပြီး၊ မျက်နှာပုံ တစ်ပုံကို AI (Google Gemini) က စစ်ဆေးပါတယ်။ ပုံကို သိမ်းမထားပါ။'
)}
</p>

{canScan ? (
<div className="flex gap-3">
<button onClick={() => startCamera()} className="flex items-center gap-2 font-medium py-3 px-6 rounded-xl text-[13px] tracking-wide" style={primaryBtn}>
<Camera className="w-4 h-4" /> {t("Use Camera")}
</button>
<button onClick={openFilePicker} className="flex items-center gap-2 text-[rgb(var(--muted-hover))] font-medium py-3 px-6 rounded-xl text-[13px] tracking-wide" style={ghostBtn}>
<Upload className="w-4 h-4" /> {t("Upload")}
</button>
</div>
) : (
<div className="space-y-4">
<div className="flex items-center gap-2 text-[rgb(var(--muted))] text-sm justify-center">
<Lock className="w-4 h-4" /> {t('Your free scan is used. Next one in {h}h', { h: hoursUntilNext })}
</div>
<button onClick={onGoPremium} className="flex items-center gap-2 font-medium py-3 px-6 rounded-xl text-[13px] tracking-wide mx-auto" style={primaryBtn}>
<Crown className="w-4 h-4" /> {t("Unlock unlimited readings")}
</button>
</div>
)}
<button
onClick={() => setShowSide(true)}
className="mt-6 flex items-center gap-2 text-[12px] font-medium rounded-full px-4 py-2"
style={{ background: 'rgb(var(--gold) / 0.1)', color: 'rgb(var(--gold))', border: '1px solid rgb(var(--gold) / 0.3)' }}
>
{!isPremium && <Crown className="w-3.5 h-3.5" />} {t('Side profile scan')} →
</button>
<button
onClick={() => setShowGallery(true)}
className="mt-3 flex items-center gap-2 text-[12px] font-medium rounded-full px-4 py-2"
style={{ background: 'rgb(var(--gold) / 0.1)', color: 'rgb(var(--gold))', border: '1px solid rgb(var(--gold) / 0.3)' }}
>
{fullPlan ? <Images className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />} {L('My progress photos', 'ကျွန်ုပ်ရဲ့ တိုးတက်မှု ဓာတ်ပုံများ')}
</button>
</div>
)}


{guided && (
<GuidedCamera
mode="face"
lang={lang}
onClose={() => {
setGuided(false);
if (!imagePreview) cancelCapture();
}}
onNoCamera={() => alert(L('Camera access denied or unavailable. Try uploading a photo instead.', 'ကင်မရာ သုံးခွင့် မရပါ။ ဓာတ်ပုံ upload လုပ်ပါ။'))}
onCapture={({ frames, soft }) => {
setGuided(false);
setFrontBurst(frames);
setImagePreview(frames[0]);
setPhotoCheck({ hard: [], soft });
}}
/>
)}

{/* Capture: 3 steps (front, eye close-up, nose close-up) */}
{status === 'capture' && (
<div className="rounded-2xl p-6 flex flex-col items-center" style={cardStyle}>
<div className="w-full flex items-center justify-between mb-1">
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">
{t('Step {n} of 3', { n: STEP_COPY[step].n })}
</span>
<div className="flex gap-1.5">
{(['front', 'eye', 'nose'] as Step[]).map(st => (
<span
key={st}
className="h-1.5 w-6 rounded-full"
style={{
background:
STEP_COPY[st].n <= STEP_COPY[step].n ? 'rgb(var(--gold))' : 'rgb(var(--muted) / 0.25)',
}}
/>
))}
</div>
</div>
<h3 className="w-full font-display text-lg text-[rgb(var(--gold))] font-semibold">{t(STEP_COPY[step].title)}</h3>
<p className="w-full text-xs text-[rgb(var(--muted-hover))] leading-relaxed mb-5">{t(STEP_COPY[step].how)}</p>

<div
className={`relative w-full max-w-[300px] aspect-square overflow-hidden mb-6 ${step === 'front' ? 'rounded-full portrait-ring' : 'rounded-2xl'}`}
style={{ background: 'rgb(var(--bg))', border: '2px solid rgb(var(--gold) / 0.4)' }}
>
{cameraActive && !imagePreview && (
<video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover scale-x-[-1]" />
)}
{fullPlan && cameraActive && !imagePreview && step === 'front' && ghost && ghostOn && (
// eslint-disable-next-line @next/next/no-img-element
<img src={ghost} alt="" className="absolute inset-0 w-full h-full object-cover pointer-events-none" style={{ opacity: 0.28 }} />
)}
{imagePreview && (
// eslint-disable-next-line @next/next/no-img-element
<img src={imagePreview} alt="Captured preview" className="w-full h-full object-cover" />
)}
{!cameraActive && !imagePreview && (
<div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
<button onClick={() => startCamera()} className="flex items-center gap-2 font-medium py-2.5 px-5 rounded-xl text-xs" style={primaryBtn}>
<Camera className="w-4 h-4" /> {t("Use camera")}
</button>
<button
onClick={openFilePicker}
className="flex items-center gap-2 text-[rgb(var(--muted-hover))] font-medium py-2.5 px-5 rounded-xl text-xs"
style={ghostBtn}
>
<Upload className="w-4 h-4" /> {t("Upload photo")}
</button>
</div>
)}

{/* Guide boxes for close-ups */}
{step === 'eye' && (
<>
<div className="absolute pointer-events-none rounded-lg" style={{ left: '15%', top: '22%', width: '70%', height: '30%', border: '1.5px dashed rgb(var(--gold) / 0.8)' }}>
<span className="absolute -top-5 left-0 text-[10px] text-[rgb(var(--gold))]">{t("eye")}</span>
</div>
<div className="absolute pointer-events-none rounded-lg" style={{ left: '20%', top: '55%', width: '60%', height: '22%', border: '1.5px dashed rgb(var(--gold) / 0.5)' }}>
<span className="absolute -bottom-5 left-0 text-[10px] text-[rgb(var(--gold))]">{t("under-eye")}</span>
</div>
</>
)}
{step === 'nose' && (
<div className="absolute pointer-events-none rounded-xl" style={{ left: '28%', top: '28%', width: '44%', height: '44%', border: '1.5px dashed rgb(var(--gold) / 0.8)' }}>
<span className="absolute -top-5 left-0 text-[10px] text-[rgb(var(--gold))]">{t("nose")}</span>
</div>
)}

<button
onClick={cancelCapture}
aria-label="Cancel"
className="absolute top-3 right-3 w-8 h-8 rounded-full bg-black/50 backdrop-blur-sm flex items-center justify-center text-[rgb(var(--gold))]"
>
<X className="w-4 h-4" />
</button>
</div>

{fullPlan && cameraActive && !imagePreview && step === 'front' && ghost && (
<button
onClick={() => setGhostOn(v => !v)}
className="-mt-3 mb-4 text-[11px] font-medium rounded-full px-3 py-1.5"
style={{ background: 'rgb(var(--gold) / 0.1)', color: 'rgb(var(--gold))', border: '1px solid rgb(var(--gold) / 0.3)' }}
>
{ghostOn
? L('Line up with your last photo · hide', 'အရင်ပုံနဲ့ တန်းညှိပါ · ဖျောက်ရန်')
: L('Show last photo', 'အရင်ပုံ ပြရန်')}
</button>
)}

{cameraActive && !imagePreview && (
<button
onClick={capturePhoto}
disabled={capturing}
className="font-medium py-3 px-8 rounded-xl text-[13px] tracking-wide disabled:opacity-60"
style={primaryBtn}
>
{capturing ? t('Hold still…') : t("Capture")}
</button>
)}

{imagePreview && step === 'front' && photoCheck && (photoCheck.hard.length > 0 || photoCheck.soft.length > 0) && (
<div
className="w-full -mt-2 mb-4 rounded-xl px-3.5 py-2.5 text-[12px] font-semibold text-center"
style={{
background: photoCheck.hard.length ? 'rgb(var(--err) / 0.12)' : 'rgb(var(--gold) / 0.1)',
color: photoCheck.hard.length ? 'rgb(var(--err))' : 'rgb(var(--gold))',
}}
>
{photoCheck.hard.length
? L(`Can't score this photo: ${ISSUE_TEXT[topIssue(photoCheck.hard)!][0]}`, `ဒီပုံကို အမှတ်မပေးနိုင်ပါ: ${ISSUE_TEXT[topIssue(photoCheck.hard)!][1]}`)
: L(`Tip for next time: ${ISSUE_TEXT[topIssue(photoCheck.soft)!][0]}`, `နောက်တစ်ခါအတွက်: ${ISSUE_TEXT[topIssue(photoCheck.soft)!][1]}`)}
</div>
)}

{imagePreview && (
<div className="flex gap-3">
<button
onClick={retake}
className="flex items-center gap-2 text-[rgb(var(--muted-hover))] font-medium py-3 px-5 rounded-xl text-[13px] tracking-wide"
style={ghostBtn}
>
<RefreshCw className="w-4 h-4" /> {t("Retake")}
</button>
<button
onClick={nextStep}
disabled={step === 'front' && !!photoCheck?.hard.length}
className="flex items-center gap-2 font-medium py-3 px-6 rounded-xl text-[13px] tracking-wide disabled:opacity-40"
style={primaryBtn}
>
{step === 'nose' ? (
<>
<Sparkles className="w-4 h-4" /> {t("Analyze")}
</>
) : (
<>{step === 'front' ? t('Next: eye close-up') : t('Next: nose close-up')}</>
)}
</button>
</div>
)}

{(step === 'front' && imagePreview && !photoCheck?.hard.length) || step === 'eye' || (step === 'nose' && !imagePreview) ? (
<button onClick={analyzeNow} className="mt-4 text-[11px] text-[rgb(var(--muted))] underline underline-offset-4">
{t("Skip close-ups and analyze now")}
</button>
) : null}
</div>
)}

{/* Scanning */}
{status === 'scanning' && scanVis && (
<div className="rounded-2xl p-5 flex flex-col items-center" style={cardStyle}>
<FaceMeshView
src={scanVis.img}
landmarks={scanVis.lms}
variant="scan"
className="w-full max-w-[320px] rounded-2xl overflow-hidden mb-5"
imgClassName="block w-full h-auto"
/>
{(() => {
const phases: [string, string][] = [
['Mapping 478 points on your face', 'မျက်နှာပေါ်က အမှတ် ၄၇၈ ခု ဆွဲနေတယ်'],
['Measuring symmetry and facial thirds', 'အချိုးညီမှုနဲ့ မျက်နှာ သုံးပိုင်း တိုင်းနေတယ်'],
['Checking eyes, cheekbones and jaw', 'မျက်လုံး၊ ပါးရိုးနဲ့ မေးရိုး စစ်နေတယ်'],
['AI judge reviewing your photo', 'AI က ဓာတ်ပုံကို စစ်ဆေးနေတယ်'],
['Reading your skin', 'အသားအရေ ဖတ်နေတယ်'],
];
const k = Math.min(scanPhase, phases.length - 1);
return (
<>
<h3 className="font-display text-lg text-[rgb(var(--gold))] font-semibold mb-3 text-center">{L(...phases[k])}</h3>
<div className="flex gap-1.5">
{phases.map((_, i) => (
<span key={i} className="h-1.5 w-7 rounded-full transition-all" style={{ background: i <= k ? 'rgb(var(--gold))' : 'rgb(var(--muted) / 0.25)' }} />
))}
</div>
</>
);
})()}
</div>
)}
{status === 'scanning' && !scanVis && (
<div className="rounded-2xl p-6 flex flex-col items-center" style={cardStyle}>
<div
className="relative w-64 h-64 rounded-full overflow-hidden mb-6"
style={{ background: 'rgb(var(--bg))', border: '2px solid rgb(var(--gold) / 0.4)' }}
>
{(shots.front ?? imagePreview) && (
// eslint-disable-next-line @next/next/no-img-element
<img src={shots.front ?? imagePreview ?? ''} alt="Scanning" className="w-full h-full object-cover opacity-70" />
)}
<div className="absolute inset-0 scan-grid" />
<div className="scan-line" />
</div>
<h3 className="font-display text-lg text-[rgb(var(--gold))] font-semibold mb-2">{t("Mapping landmarks")}</h3>
<p className="text-sm text-[rgb(var(--muted))]">{t("First run downloads the face model (~4 MB)")}</p>
</div>
)}

{/* Error */}
{status === 'error' && (
<div className="rounded-2xl p-8 flex flex-col items-center text-center" style={cardStyle}>
<AlertTriangle className="w-8 h-8 mb-4" style={{ color: 'rgb(var(--err))' }} />
<h3 className="font-display text-lg text-[rgb(var(--gold))] font-semibold mb-2">{t("Could not read your face")}</h3>
<p className="text-sm text-[rgb(var(--muted))] mb-6 max-w-xs">{t(errorMsg)}</p>
<button onClick={resetScan} className="flex items-center gap-2 font-medium py-3 px-6 rounded-xl text-[13px] tracking-wide" style={primaryBtn}>
<RefreshCw className="w-4 h-4" /> {t("Try again")}
</button>
</div>
)}

{/* Result */}
{status === 'result' && result && (
<div className="space-y-6">
{/* Photo with landmark overlay */}
<div className="flex flex-col items-center p-6 rounded-2xl" style={cardStyle}>
<div
className="relative w-full max-w-xs rounded-2xl overflow-hidden"
style={{ border: '1px solid rgb(var(--gold) / 0.35)' }}
>
{(result.croppedImage || imagePreview) &&
(result.landmarks && result.landmarks.length >= 468 ? (
<FaceMeshView src={result.croppedImage || imagePreview || ''} landmarks={result.landmarks} variant="result" />
) : (
// eslint-disable-next-line @next/next/no-img-element
<img src={result.croppedImage || imagePreview || ''} alt="Scanned" className="block w-full h-auto" />
))}
</div>
{(() => {
if (!isCameraScan) {
return (
<div className="w-full mt-5 rounded-xl p-4 text-center" style={{ background: 'rgb(var(--muted) / 0.08)', border: '1px solid rgb(var(--muted) / 0.2)' }}>
<span className="text-[10px] tracking-[0.25em] text-[rgb(var(--muted))] uppercase block mb-1">{t('Your tier')}</span>
<p className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed">
{t('Tiers only come from live camera scans. Uploaded photos can be edited or filtered, so they are not ranked.')}
</p>
</div>
);
}
const tier = faceTier(shownOverall, gender, scanCount);
const pendingTop = topTierPending(shownOverall, gender, scanCount);
const ladder = faceTiers(gender);
const idx = ladder.findIndex(x => x.key === tier.key);
return (
<div className="w-full mt-5">
<div className="text-center mb-4">
<span className="text-[10px] tracking-[0.25em] text-[rgb(var(--muted))] uppercase block mb-1">{t('Your tier')}</span>
<span
className="font-display text-3xl font-bold text-[rgb(var(--gold))]"
style={{ textShadow: '0 0 18px rgb(var(--gold) / 0.45)' }}
>
{tier.label}
</span>
{tier.full !== tier.label && (
<span className="block text-[11px] text-[rgb(var(--muted-hover))] mt-0.5">{t(tier.full)}</span>
)}
</div>
{/* tier ladder: where you stand */}
<div className="flex gap-1">
{ladder.map((x, i) => (
<div key={x.key} className="flex-1 min-w-0">
<div
className="h-1.5 rounded-full"
style={{
background:
i < idx ? 'rgb(var(--gold) / 0.45)' : i === idx ? 'rgb(var(--gold))' : 'rgb(var(--muted) / 0.2)',
boxShadow: i === idx ? '0 0 8px rgb(var(--gold))' : 'none',
}}
/>
<span
className="block text-[8px] text-center mt-1 truncate"
style={{ color: i === idx ? 'rgb(var(--gold))' : 'rgb(var(--muted))', fontWeight: i === idx ? 700 : 400 }}
>
{x.label}
</span>
</div>
))}
</div>
{pendingTop ? (
<p className="text-[11px] text-[rgb(var(--gold))] text-center mt-3 font-medium">
{t('Your score is in {tier} range. Do {n} more camera scans to confirm it.', {
tier: faceTier(shownOverall, gender, TOP_TIER_MIN_SCANS).label,
n: TOP_TIER_MIN_SCANS - scanCount,
})}
</p>
) : idx < ladder.length - 1 && (
<p className="text-[11px] text-[rgb(var(--muted))] text-center mt-3">
{t('{n} points to {tier}', { n: (ladder[idx + 1].min - shownOverall).toFixed(1), tier: ladder[idx + 1].label })}
</p>
)}
</div>
);
})()}
<p className="text-xs text-[rgb(var(--muted-hover))] text-center mt-3 max-w-xs leading-relaxed">
{t(verdict(shownOverall))}
</p>
</div>

{/* AI judge breakdown */}
{aiRating?.sub && (
<div className="rounded-2xl p-5" style={cardStyle}>
<div className="flex items-center justify-between mb-4">
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{L('AI judge', 'AI အကဲဖြတ်ချက်')}</span>
{aiRating.bloat && aiRating.bloat !== 'none' && (
<span
className="text-[10px] font-semibold px-2 py-0.5 rounded-full"
style={{
background: aiRating.bloat === 'slight' ? 'rgb(var(--muted) / 0.15)' : 'rgb(var(--err) / 0.12)',
color: aiRating.bloat === 'slight' ? 'rgb(var(--muted-hover))' : 'rgb(var(--err))',
}}
>
{aiRating.bloat === 'slight'
? L('Slight bloat', 'အနည်းငယ် ဖောင်းနေ')
: aiRating.bloat === 'moderate'
? L('Bloated face', 'မျက်နှာ ဖောင်းနေ')
: L('Heavy bloat', 'အများကြီး ဖောင်းနေ')}
</span>
)}
</div>
<div className="space-y-2.5">
{AI_PARTS.map(p => {
const v = aiRating.sub![p.key];
return (
<div key={p.key}>
<div className="flex justify-between text-xs mb-1">
<span className="text-[rgb(var(--muted-hover))]">{L(p.en, p.my)}</span>
<span className="font-semibold" style={{ color: scoreColor(v) }}>{v.toFixed(1)}</span>
</div>
<div className="h-1.5 rounded-full overflow-hidden" style={{ background: 'rgb(var(--muted) / 0.15)' }}>
<div className="h-full rounded-full" style={{ width: `${v * 10}%`, background: scoreColor(v) }} />
</div>
</div>
);
})}
</div>
{showFull ? (
<div className="mt-4 grid gap-3">
{!!aiRating.strengths?.length && (
<div>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase block mb-1">{L('Strengths', 'အားသာချက်')}</span>
{aiRating.strengths.map((x, i) => (
<p key={i} className="text-xs text-[rgb(var(--gold))] leading-relaxed">+ {x}</p>
))}
</div>
)}
{!!aiRating.weaknesses?.length && (
<div>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase block mb-1">{L('Holding you back', 'နောက်ဆွဲနေတာ')}</span>
{aiRating.weaknesses.map((x, i) => (
<p key={i} className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed">− {x}</p>
))}
</div>
)}
</div>
) : (
<button onClick={onGoPremium} className="mt-4 w-full flex items-center justify-center gap-2 text-xs font-semibold py-2.5 rounded-xl" style={{ background: 'rgb(var(--gold) / 0.12)', color: 'rgb(var(--gold))' }}>
<Lock className="w-3.5 h-3.5" /> {L('See what’s holding you back', 'ဘာက နောက်ဆွဲနေလဲ ကြည့်ရန်')}
</button>
)}
</div>
)}

{/* Admin-only test view: raw numbers for tuning the scanner */}
{uid === ADMIN_ID && (
<div className="rounded-2xl p-4 font-mono text-[11px] leading-relaxed" style={{ ...cardStyle, border: '1px dashed rgb(var(--gold) / 0.5)' }}>
<p className="text-[rgb(var(--gold))] font-semibold mb-1">ADMIN TEST VIEW</p>
<p className="text-[rgb(var(--muted-hover))]">
final {result.overall.toFixed(1)} · shown {shownOverall.toFixed(1)} · geo {geoOverall?.toFixed(1) ?? '-'} · ai {aiRating?.score?.toFixed(1) ?? `off (${aiNote || '?'})`} · bloat {aiRating?.bloat ?? '-'} · scans {scanCount} · {isCameraScan ? 'camera' : 'upload'}
</p>
{aiRating?.sub && (
<p className="text-[rgb(var(--muted-hover))]">
{Object.entries(aiRating.sub).map(([k, v]) => `${k} ${v}`).join(' · ')}
</p>
)}
<div className="mt-2 grid grid-cols-1 gap-0.5">
{result.measurements.map(m => (
<span key={m.key} className="text-[rgb(var(--muted))]">
{m.key}: {m.value.toFixed(3)} → {m.score.toFixed(1)}
</span>
))}
</div>
</div>
)}

{/* The AI morph has its own tab now: a short link to it */}
{onOpenMorph && (
<button
onClick={onOpenMorph}
className="w-full rounded-2xl p-5 flex items-center justify-between gap-3 text-left"
style={{ ...cardStyle, border: '1px solid rgb(var(--gold) / 0.35)' }}
>
<span>
<span className="block text-sm font-semibold text-[rgb(var(--gold))]">{L('See your best version', 'သင့်အကောင်းဆုံးပုံစံကို ကြည့်ပါ')}</span>
<span className="block text-[11px] text-[rgb(var(--muted))] mt-0.5">
{L('AI morph of this scan: leaner face, sharper jaw, hunter eyes.', 'ဒီ scan ရဲ့ AI morph: မျက်နှာ ပိုသွယ်၊ မေးရိုး ပိုထက်၊ hunter eyes။')}
</span>
</span>
<span className="text-[rgb(var(--gold))]">→</span>
</button>
)}

<button
onClick={() => setShowSide(true)}
className="w-full rounded-2xl p-5 flex items-center justify-between gap-3 text-left"
style={cardStyle}
>
<span>
<span className="block text-sm font-semibold text-[rgb(var(--gold))]">{t('Now scan your side profile')}</span>
<span className="block text-[11px] text-[rgb(var(--muted))] mt-0.5">{t('Jawline, chin, neck, nose and posture from one side photo.')}</span>
</span>
{!isPremium ? <Crown className="w-5 h-5 text-[rgb(var(--gold))] flex-shrink-0" /> : <span className="text-[rgb(var(--gold))]">→</span>}
</button>

{/* Progress feedback: compares with your earlier scans (Premium only) */}
{showFull && feedback && (
<div
className="rounded-2xl p-5"
style={
feedback.trend === 'declining'
? { ...cardStyle, border: '1px solid rgb(var(--err) / 0.35)' }
: feedback.trend === 'improving'
? accentCardStyle
: cardStyle
}
>
<div className="flex items-center justify-between mb-2">
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">
Scan #{feedback.scanNumber}
</span>
{feedback.baseline !== null && (
<span
className="font-display text-sm font-semibold"
style={{
color:
feedback.trend === 'declining'
? 'rgb(var(--err))'
: feedback.trend === 'improving'
? 'rgb(var(--gold))'
: 'rgb(var(--muted-hover))',
}}
>
{feedback.delta > 0 ? '+' : ''}
{feedback.delta.toFixed(1)} vs your average {feedback.baseline.toFixed(1)}
</span>
)}
</div>
<h3 className="font-display text-lg font-semibold text-[rgb(var(--gold))] mb-1.5">{t(feedback.headline)}</h3>
<p className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed mb-3">{t(feedback.message)}</p>

{(feedback.wins.length > 0 || feedback.watch.length > 0) && (
<div className="flex flex-wrap gap-2 mb-3">
{feedback.wins.map(w => (
<span key={w} className="text-[11px] rounded-full px-3 py-1" style={{ background: 'rgb(var(--gold) / 0.12)', color: 'rgb(var(--gold))' }}>
▲ {tTag(w)}
</span>
))}
{feedback.watch.map(w => (
<span key={w} className="text-[11px] rounded-full px-3 py-1" style={{ background: 'rgb(var(--err) / 0.12)', color: 'rgb(var(--err))' }}>
▼ {tTag(w)}
</span>
))}
</div>
)}

{feedback.tips.length > 0 && (
<div>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase block mb-2">{t("Focus next")}</span>
<ul className="space-y-1.5">
{feedback.tips.map(tip => (
<li key={tip} className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed flex gap-2">
<span className="text-[rgb(var(--gold))]">•</span>
<span>{t(tip)}</span>
</li>
))}
</ul>
</div>
)}
</div>
)}

{/* Overall vs Potential (Potential is Premium) */}
<div className={`grid gap-4 ${showFull ? 'grid-cols-2' : 'grid-cols-1'}`}>
<div className="rounded-2xl p-5" style={cardStyle}>
<div className="flex items-center gap-1.5 mb-3">
<Gauge className="w-3.5 h-3.5 text-[rgb(var(--muted))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{t("Overall")}</span>
</div>
<div className="font-display text-3xl font-bold text-[rgb(var(--gold))] mb-3">
{shownOverall.toFixed(1)}
<span className="text-sm font-normal text-[rgb(var(--muted))] font-body">/10</span>
</div>
{(stableOverall !== null || (result.frames ?? 1) > 1) && (
<p className="text-[10px] text-[rgb(var(--muted))] -mt-1.5 mb-2.5 leading-snug">
{stableOverall !== null
? t('This photo {n} · averaged with your recent scans', { n: result.overall.toFixed(1) })
: t('Combined from {n} photos', { n: result.frames ?? 1 })}
</p>
)}
<div className="h-1.5 rounded-full score-bar-track overflow-hidden">
<div className="h-full rounded-full score-bar-fill" style={{ width: `${shownOverall * 10}%`, background: scoreColor(shownOverall) }} />
</div>
</div>
{showFull && (
<div className="rounded-2xl p-5" style={accentCardStyle}>
<div className="flex items-center gap-1.5 mb-3">
<TrendingUp className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--gold))] uppercase">{t("Potential (est.)")}</span>
</div>
<div className="font-display text-3xl font-bold text-[rgb(var(--gold))] mb-3">
{result.potential.toFixed(1)}
<span className="text-sm font-normal text-[rgb(var(--muted))] font-body">/10</span>
</div>
<div className="h-1.5 rounded-full score-bar-track overflow-hidden">
<div className="h-full rounded-full score-bar-fill" style={{ width: `${result.potential * 10}%`, background: scoreColor(result.potential) }} />
</div>
</div>
)}
</div>

{/* Free users: a real taste of each Premium feature, the rest blurred */}
{!showFull && (() => {
const groupKeys = Object.keys(GROUP_LABELS) as GroupKey[];
const weakestGroup = [...groupKeys].sort((a, b) => result.groups[a] - result.groups[b])[0];
const plan = buildPlan(result.measurements);
const topFocus = plan.focus[0];
const moreWeak = Math.max(0, result.levers.length - 1);
const blur: React.CSSProperties = { filter: 'blur(6px)', userSelect: 'none' };
const lockRow = (text: string) => (
<div
className="mt-4 pt-3 flex items-center gap-2 text-[11px] text-[rgb(var(--gold))]"
style={{ borderTop: '1px solid rgb(var(--muted) / 0.15)' }}
>
<Lock className="w-3 h-3" /> {text}
</div>
);
const lockedSkin = skin ? Math.max(0, skin.items.length - 1) : 0;
const lockedTotal = moreWeak + lockedSkin + result.measurements.length;
const dayPass = () => {
track('unlock_tap', { plan: '1day' });
try {
sessionStorage.setItem('potentia_plan', '1day');
} catch {
/* ignore */
}
onGoPremium();
};
return (
<>
{/* What is locked, counted */}
<button onClick={dayPass} className="w-full text-left rounded-2xl p-5" style={accentCardStyle}>
<div className="flex items-center gap-2 mb-1.5">
<Lock className="w-4 h-4 text-[rgb(var(--gold))]" />
<span className="font-display text-base font-semibold text-[rgb(var(--gold))]">
{L(`${lockedTotal} results about your face are locked`, `သင့်မျက်နှာအကြောင်း ရလဒ် ${lockedTotal} ခု ပိတ်ထားပါတယ်`)}
</span>
</div>
<p className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed">
{[
moreWeak > 0 ? L(`${moreWeak} weak points`, `အားနည်းချက် ${moreWeak} ခု`) : '',
lockedSkin > 0 ? L(`${lockedSkin} skin results`, `အသားအရေ ရလဒ် ${lockedSkin} ခု`) : '',
L(`${result.measurements.length} measurements`, `တိုင်းတာချက် ${result.measurements.length} ခု`),
L('your potential score', 'သင့် potential အမှတ်'),
L('your full plan', 'သင့်အတွက် plan အပြည့်အစုံ'),
]
.filter(Boolean)
.join(' · ')}
</p>
<p className="text-[12px] font-semibold text-[rgb(var(--gold))] mt-3">
{L(
`See your weak points, skin results and potential for 24 hours · ${fmtMMK(planMmk('1day'))}`,
`အားနည်းချက်၊ အသားအရေ ရလဒ်နဲ့ potential ကို ၂၄ နာရီ ကြည့်ရန် · ${fmtMMK(planMmk('1day'))}`
)}{' '}
→
</p>
<p className="text-[10px] text-[rgb(var(--muted))] mt-1">
{L('Full plan, measurements and AI morph: Silver and up.', 'Plan အပြည့်အစုံ၊ တိုင်းတာချက်များနဲ့ AI morph: Silver နှင့်အထက်။')}
</p>
</button>

{/* Potential: hidden */}
<button onClick={onGoPremium} className="w-full text-left rounded-2xl p-5" style={accentCardStyle}>
<div className="flex items-center justify-between">
<div className="flex items-center gap-1.5">
<TrendingUp className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--gold))] uppercase">{t("Your potential")}</span>
</div>
<Lock className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
</div>
<div className="flex items-baseline gap-3 mt-2">
<span className="font-display text-3xl font-bold text-[rgb(var(--gold))]" style={blur} aria-hidden>
8.8
</span>
<span className="text-xs text-[rgb(var(--muted-hover))]">{t("See how high you can realistically go.")}</span>
</div>
</button>

{/* Progress: show the verdict, hide the details */}
{feedback && feedback.trend !== 'first' && (
<div className="rounded-2xl p-5" style={cardStyle}>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase block mb-1.5">
{t("Since your last scans")}
</span>
<h3 className="font-display text-lg font-semibold text-[rgb(var(--gold))]">{t(feedback.headline)}</h3>
<p className="text-xs text-[rgb(var(--muted-hover))] mt-1" style={blur} aria-hidden>
{t("+0.4 vs your average \u00b7 Jaw up 0.6 \u00b7 Focus on sleep and leanness next")}
</p>
{lockRow(t('See exactly what changed and what to do next'))}
</div>
)}

{/* Breakdown: weakest area visible, the rest blurred */}
<div className="p-6 rounded-2xl" style={cardStyle}>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase block mb-4">{t("Breakdown")}</span>
<div className="grid grid-cols-2 gap-4">
{groupKeys.map(k => {
const open = k === weakestGroup;
return (
<div key={k}>
<div className="flex items-center justify-between mb-2.5">
<span className="text-xs text-[rgb(var(--muted-hover))]">
{t(GROUP_LABELS[k])}
{open && <span className="text-[rgb(var(--err))]"> {t("\u00b7 weakest")}</span>}
</span>
<span
className="font-display text-sm font-semibold text-[rgb(var(--gold))]"
style={open ? undefined : blur}
aria-hidden={!open}
>
{open ? result.groups[k].toFixed(1) : '7.7'}
</span>
</div>
<div className="h-1 rounded-full score-bar-track overflow-hidden">
<div
className="h-full rounded-full score-bar-fill"
style={{
width: open ? `${result.groups[k] * 10}%` : '70%',
background: open ? scoreColor(result.groups[k]) : 'rgb(var(--muted) / 0.4)',
}}
/>
</div>
</div>
);
})}
</div>
{lockRow(t('Unlock your full breakdown'))}
</div>

{/* Skin: one finding visible, the rest locked */}
{skin && skin.items.length > 0 && (
<div className="p-6 rounded-2xl" style={cardStyle}>
<div className="flex items-center justify-between mb-3">
<div className="flex items-center gap-2">
<Sparkles className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{t("Skin reading \u00b7 beta")}</span>
</div>
<span className="font-display text-lg font-semibold text-[rgb(var(--gold))]" style={blur} aria-hidden>
7.2
</span>
</div>
<p className="text-sm text-[rgb(var(--gold))] font-medium">{t(skin.items[0].label)}</p>
<p className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed mt-0.5">{t(skin.items[0].verdict)}</p>
{skin.items.length > 1
? lockRow(t('{n} more skin results and what to do about them', { n: skin.items.length - 1 }))
: lockRow(t('See what to do about it'))}
</div>
)}

{/* One real weak point */}
{result.levers.length > 0 && (
<div className="p-6 rounded-2xl" style={cardStyle}>
<div className="flex items-center gap-2 mb-3">
<Target className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{t("Your #1 weak point")}</span>
</div>
<p className="text-sm text-[rgb(var(--muted-hover))] leading-relaxed">{t(result.levers[0])}</p>
{moreWeak > 0 && lockRow(t('{n} more weak points found', { n: moreWeak }))}
</div>
)}

{/* Plan: show where it starts, hide the steps */}
{topFocus && (
<div className="p-6 rounded-2xl" style={accentCardStyle}>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--gold))] uppercase block mb-2">{t("Your plan is ready")}</span>
<p className="text-sm text-[rgb(var(--muted-hover))] mb-3">
{t('It starts with')} <span className="text-[rgb(var(--gold))] font-medium">{t(topFocus.label)}</span>
{topFocus.levers[0] ? <> : {t(topFocus.levers[0].title)}</> : null}
</p>
<ul className="space-y-1.5" style={blur} aria-hidden>
<li className="text-xs text-[rgb(var(--muted-hover))]">{t("\u2022 Step one of your personal routine for this area")}</li>
<li className="text-xs text-[rgb(var(--muted-hover))]">{t("\u2022 Step two with how often to do it")}</li>
<li className="text-xs text-[rgb(var(--muted-hover))]">{t("\u2022 What to avoid so it actually works")}</li>
</ul>
{lockRow(t('Plus {n} raw measurements and unlimited scans', { n: result.measurements.length }))}
</div>
)}

<button
onClick={dayPass}
className="w-full flex items-center justify-center gap-2 font-medium py-3.5 rounded-xl text-[13px]"
style={primaryBtn}
>
<Crown className="w-4 h-4" /> {L(`Try it for 24 hours · ${fmtMMK(planMmk('1day'))}`, `၂၄ နာရီ စမ်းကြည့်ရန် · ${fmtMMK(planMmk('1day'))}`)}
</button>
<button onClick={onGoPremium} className="w-full text-center text-[12px] font-medium text-[rgb(var(--gold))] py-1">
{L('See all plans', 'Plan အားလုံး ကြည့်ရန်')} →
</button>
</>
);
})()}

{showFull && (
<>

{lite && (
<button onClick={goFull} className="w-full text-left rounded-2xl p-5" style={accentCardStyle}>
<div className="flex items-center gap-2 mb-1.5">
<Crown className="w-4 h-4 text-[rgb(var(--gold))]" />
<span className="font-display text-base font-semibold text-[rgb(var(--gold))]">
{L('You are seeing a taste', 'အခု မြင်နေရတာက အစမ်းပါ')}
</span>
</div>
<p className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed">
{L(
'You know what is wrong. Silver and up shows how to fix it: your step-by-step plan, what to do for each skin result, all measurements against the ideal, your progress photos, and your AI morph.',
'ဘာတွေ လိုအပ်နေလဲ သိပြီ။ Silver နှင့်အထက် plan မှာ ဘယ်လို ပြင်ရမလဲ ပြပေးပါတယ်: တစ်ဆင့်ချင်း plan၊ အသားအရေ ရလဒ်တစ်ခုချင်းအတွက် လုပ်ရမယ့်အရာ၊ တိုင်းတာချက်အားလုံး၊ တိုးတက်မှု ဓာတ်ပုံများ နဲ့ AI morph။'
)}
</p>
<p className="text-[12px] font-semibold text-[rgb(var(--gold))] mt-3">
{L(`Get the full version · ${fmtMMK(planMmk('1month'))}`, `အပြည့်အစုံ ရယူရန် · ${fmtMMK(planMmk('1month'))}`)} →
</p>
</button>
)}

{/* Groups */}
<div className="p-6 rounded-2xl" style={cardStyle}>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase block mb-4">{t("Breakdown")}</span>
<div className="grid grid-cols-2 gap-4">
{(Object.keys(GROUP_LABELS) as GroupKey[]).map(k => (
<div key={k}>
<div className="flex items-center justify-between mb-2.5">
<span className="text-xs text-[rgb(var(--muted-hover))]">{t(GROUP_LABELS[k])}</span>
<span className="font-display text-sm font-semibold text-[rgb(var(--gold))]">{result.groups[k].toFixed(1)}</span>
</div>
<div className="h-1 rounded-full score-bar-track overflow-hidden">
<div className="h-full rounded-full score-bar-fill" style={{ width: `${result.groups[k] * 10}%`, background: scoreColor(result.groups[k]) }} />
</div>
</div>
))}
</div>
</div>

{/* Shop products matched to this scan (everyone sees this) */}
<ScanPicks scan={{ skin, ai: aiRating }} />

{/* Skin reading (Premium) */}
{skin && (
<div className="p-6 rounded-2xl" style={cardStyle}>
<div className="flex items-center justify-between mb-1">
<div className="flex items-center gap-2">
<Sparkles className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{t("Skin reading \u00b7 beta")}</span>
</div>
<span className="font-display text-lg font-semibold text-[rgb(var(--gold))]">
{skin.items.length ? skin.score.toFixed(1) : '–'}
<span className="text-xs font-normal text-[rgb(var(--muted))] font-body">/10</span>
</span>
</div>
<p className="text-[11px] text-[rgb(var(--muted))] mb-4">
{t("Rough reading. Light and camera change it a lot, so scan in the same light each time. Not part of your face score.")}
</p>
<div className="space-y-5">
{(['front', 'eye', 'nose'] as Step[]).map(src => {
if (!skin.given[src]) {
return src === 'front' ? null : (
<p key={src} className="text-[11px] text-[rgb(var(--muted))]">
{src === 'eye'
? t('Eye close-up skipped. Add it next scan for under-eye results.')
: t('Nose close-up skipped. Add it next scan for pore and oil results.')}
</p>
);
}
const list = skin.items.filter(it => it.source === src);
return (
<div key={src}>
<div className="flex items-center gap-3 mb-3">
{shots[src] && (
// eslint-disable-next-line @next/next/no-img-element
<img src={shots[src]} alt="" className="w-10 h-10 rounded-lg object-cover" />
)}
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--gold))] uppercase">
{t(src === 'front' ? 'Front photo' : src === 'eye' ? 'Eye close-up' : 'Nose close-up')}
</span>
</div>
{list.length === 0 ? (
<p className="text-[11px] leading-relaxed" style={{ color: 'rgb(var(--err))' }}>
{t('Could not read this photo. Retake it closer, in good light, inside the box.')}
</p>
) : (
<div className="space-y-4">
{list.map(it => (
<div key={it.key}>
<div className="flex items-center justify-between text-xs mb-1.5">
<span className="text-[rgb(var(--muted-hover))]">{t(it.label)}</span>
<span className="font-display text-[rgb(var(--gold))]">{it.score.toFixed(1)}</span>
</div>
<div className="h-1 rounded-full score-bar-track overflow-hidden mb-1.5">
<div className="h-full rounded-full score-bar-fill" style={{ width: `${it.score * 10}%`, background: scoreColor(it.score) }} />
</div>
<p className="text-[11px] text-[rgb(var(--muted-hover))] leading-relaxed">{t(it.verdict)}</p>
{it.score < 7.5 &&
(fullPlan ? (
<p className="text-[11px] text-[rgb(var(--muted))] leading-relaxed mt-1">→ {t(it.tip)}</p>
) : (
<button onClick={goFull} className="flex items-center gap-1.5 text-[11px] text-[rgb(var(--gold))] mt-1">
<Lock className="w-3 h-3" /> {L('What to do about it: Silver and up', 'ဘာလုပ်ရမလဲ: Silver နှင့်အထက်')}
</button>
))}
</div>
))}
</div>
)}
</div>
);
})}
</div>
</div>
)}

{/* Weak points */}
{result.levers.length > 0 && (
<div className="p-6 rounded-2xl" style={cardStyle}>
<div className="flex items-center gap-2 mb-4">
<Target className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{t("Weakest measurements")}</span>
</div>
<div className="space-y-3">
{(showFull ? result.levers : result.levers.slice(0, 1)).map((l, i) => (
<p key={i} className="text-sm text-[rgb(var(--muted-hover))] leading-relaxed">{t(l)}</p>
))}
</div>
{!showFull && result.levers.length > 1 && (
<div
className="mt-4 pt-4 flex items-center gap-2 text-xs text-[rgb(var(--gold))]"
style={{ borderTop: '1px solid rgb(var(--muted) / 0.15)', opacity: 0.8 }}
>
<Lock className="w-3 h-3" /> {t('Premium shows all weak points')}
</div>
)}
</div>
)}

{/* Personal improvement plan */}
<div>
<div className="flex items-center gap-2 mb-3 px-1">
<Target className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{t("Your improvement plan")}</span>
</div>
{fullPlan ? (
<PlanView measurements={result.measurements} />
) : (
<div className="rounded-2xl p-6 text-center" style={accentCardStyle}>
<Lock className="w-6 h-6 mx-auto mb-3 text-[rgb(var(--gold))]" />
<p className="text-sm text-[rgb(var(--muted-hover))] mb-1">
{t("Premium turns this scan into a plan for your weakest areas.")}
</p>
<p className="text-xs text-[rgb(var(--muted))] mb-4">
{t("Weak jaw? You get jaw, posture and leanness work. Weak symmetry? You get habits and styling for it.")}
</p>
<button onClick={goFull} className="inline-flex items-center gap-2 font-medium py-2.5 px-5 rounded-xl text-xs" style={primaryBtn}>
<Crown className="w-3.5 h-3.5" /> {lite ? L('Unlock my plan · Silver and up', 'ကျွန်ုပ်ရဲ့ plan ဖွင့်ရန် · Silver နှင့်အထက်') : t("Unlock my plan")}
</button>
</div>
)}
</div>

{/* Measurement table */}
<div className="p-6 rounded-2xl" style={cardStyle}>
<div className="flex items-center gap-2 mb-4">
<Ruler className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{t("Raw measurements")}</span>
</div>
{fullPlan ? (
<div className="space-y-3">
{result.measurements.map(m => (
<div key={m.key}>
<div className="flex items-center justify-between text-xs mb-1.5">
<span className="text-[rgb(var(--muted-hover))]">{t(m.label)}</span>
<span className="font-display text-[rgb(var(--gold))]">
{formatValue(m)}
<span className="text-[rgb(var(--muted))] font-body"> · {t('ideal')} {formatIdeal(m)}</span>
</span>
</div>
<div className="h-1 rounded-full score-bar-track overflow-hidden">
<div className="h-full rounded-full score-bar-fill" style={{ width: `${m.score * 10}%`, background: scoreColor(m.score) }} />
</div>
</div>
))}
</div>
) : (
<div className="text-center py-4">
<Lock className="w-5 h-5 mx-auto mb-2 text-[rgb(var(--muted))]" />
<p className="text-xs text-[rgb(var(--muted))] mb-4">
{t('See all {n} measurements against their ideal values.', { n: result.measurements.length })}
</p>
<button onClick={goFull} className="font-medium py-2 px-5 rounded-xl text-xs" style={primaryBtn}>
{lite ? L('Unlock full table · Silver and up', 'ဇယားအပြည့် ဖွင့်ရန် · Silver နှင့်အထက်') : t("Unlock full table")}
</button>
</div>
)}
</div>

</>
)}


{/* Honest footnote */}
<div className="px-2 text-[11px] leading-relaxed text-[rgb(var(--muted))]">
{t('This scores facial structure only, from landmark ratios. It does not measure hair, grooming, expression, body fat or style, which affect how people actually perceive you. Ratios are a weak predictor of attractiveness. Treat this as one data point. Potential is an estimate of grooming and leanness upside.')}
</div>

<div className="flex items-center gap-5">
<button onClick={resetScan} className="flex items-center gap-2 text-[rgb(var(--muted-hover))] text-xs font-medium">
<RefreshCw className="w-3 h-3" /> {t("Rescan")}
</button>
<button onClick={shareResult} className="flex items-center gap-2 text-[rgb(var(--muted))] text-xs font-medium">
<Share2 className="w-3 h-3" /> {t("Share")}
</button>
<button onClick={() => setShowGallery(true)} className="flex items-center gap-2 text-[rgb(var(--gold))] text-xs font-medium">
{fullPlan ? <Images className="w-3 h-3" /> : <Lock className="w-3 h-3" />} {L('Progress photos', 'တိုးတက်မှု ဓာတ်ပုံ')}
</button>
</div>
</div>
)}
{showGallery && (
<ProgressGallery
locked={!fullPlan}
onUpgrade={() => {
setShowGallery(false);
goFull();
}}
onClose={() => setShowGallery(false)}
/>
)}
{showSide && <SideProfileScan isPremium={isPremium} onGoPremium={onGoPremium} onClose={() => setShowSide(false)} />}
</div>
);
}


