'use client';

// app/components/MorphCard.tsx — "Your best version": AI glow-up of the user's own scan photo.
// Paid Premium only. Free and trial users see their own photo blurred with a lock (no AI cost).

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useLang } from '../../lib/i18n';
import { track } from '../../lib/track';
import { toAiImage, callAi, aiErrorText, matchPhotoGrain } from '../../lib/aiClient';
import { saveMorph } from '../../lib/morphStore';
import { makeShareCard, shareCard, saveCard, type CardFormat } from '../../lib/shareCard';
import { Sparkles, Lock, Loader2, Download, Share2, RefreshCw, Crown, X } from 'lucide-react';

const CONSENT_KEY = 'ptn_morph_ok';
// What the AI changes (kept in sync with the numbered list in app/api/ai/morph/route.ts)
const CHANGES: Record<'male' | 'female', { k: string; en: [string, string]; my: [string, string] }[]> = {
male: [
{ k: 'face', en: ['Face', 'Leaner, less puffy'], my: ['မျက်နှာ', 'ပိုသွယ်၊ ဖောင်းမှု လျော့'] },
{ k: 'jaw', en: ['Jawline', 'Cleaner and more visible'], my: ['မေးရိုး', 'ပိုသပ်ရပ်ပြီး ပိုထင်ရှား'] },
{ k: 'cheek', en: ['Cheekbones', 'More visible, less fat'], my: ['ပါးရိုး', 'အဆီလျော့ပြီး ပိုထင်ရှား'] },
{ k: 'eyes', en: ['Eyes', 'Rested, no puffiness'], my: ['မျက်လုံး', 'လန်းဆန်း၊ မဖောင်း'] },
{ k: 'brows', en: ['Brows', 'Groomed, a little fuller'], my: ['မျက်ခုံး', 'သပ်ရပ်၊ နည်းနည်း ပိုထူ'] },
{ k: 'skin', en: ['Skin', 'Clear and even, real texture'], my: ['အသားအရေ', 'ကြည်လင်ညီညာ၊ သဘာဝ'] },
],
female: [
{ k: 'face', en: ['Face', 'Leaner and more sculpted'], my: ['မျက်နှာ', 'ပိုသွယ်ပြီး ပုံကျ'] },
{ k: 'cheek', en: ['Cheekbones', 'Higher, soft contour'], my: ['ပါးရိုး', 'ပိုမြင့်၊ သဘာဝ contour'] },
{ k: 'jaw', en: ['Jaw & chin', 'Refined, still soft'], my: ['မေးရိုးနဲ့ မေးစေ့', 'သပ်ရပ်ပြီး နူးညံ့'] },
{ k: 'eyes', en: ['Eyes', 'Rested and bright'], my: ['မျက်လုံး', 'လန်းဆန်း တောက်ပ'] },
{ k: 'brows', en: ['Brows', 'Fuller, soft natural arch'], my: ['မျက်ခုံး', 'ပိုထူ၊ သဘာဝ ကွေး'] },
{ k: 'skin', en: ['Skin', 'Calmer, real texture'], my: ['အသားအရေ', 'ငြိမ်ပြီး သဘာဝ'] },
],
};

const STEPS = ['Reading your face...', 'Calming skin...', 'Leaning out the jawline...', 'Grooming brows...', 'Matching your camera...'];

function Compare({ before, after }: { before: string; after: string }) {
const { t } = useLang();
const [pos, setPos] = useState(50);
const box = useRef<HTMLDivElement | null>(null);
const dragging = useRef(false);
const move = (clientX: number) => {
const r = box.current?.getBoundingClientRect();
if (!r) return;
setPos(Math.max(0, Math.min(100, ((clientX - r.left) / r.width) * 100)));
};
// small intro sweep so people understand they can drag
useEffect(() => {
let x = 50;
let dir = 1;
let steps = 0;
const id = setInterval(() => {
x += dir * 2.5;
if (x >= 72 || x <= 28) dir *= -1;
setPos(x);
if (++steps > 40) {
clearInterval(id);
setPos(50);
}
}, 22);
return () => clearInterval(id);
}, [after]);

return (
<div
ref={box}
className="relative w-full rounded-[28px] overflow-hidden select-none touch-none"
style={{ aspectRatio: '3 / 4', background: '#000', boxShadow: '0 24px 50px rgb(0 0 0 / 0.45)' }}
onPointerDown={e => {
dragging.current = true;
(e.target as HTMLElement).setPointerCapture?.(e.pointerId);
move(e.clientX);
}}
onPointerMove={e => dragging.current && move(e.clientX)}
onPointerUp={() => (dragging.current = false)}
onPointerCancel={() => (dragging.current = false)}
>
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={after} alt="Your best version" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
<div className="absolute inset-0 overflow-hidden" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}>
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={before} alt="Now" className="absolute inset-0 w-full h-full object-cover" draggable={false} />
</div>
<div className="absolute top-0 bottom-0 w-0.5" style={{ left: `${pos}%`, background: '#fff', boxShadow: '0 0 12px rgb(var(--gold))' }}>
<div
className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-10 h-10 rounded-full flex items-center justify-center text-[11px] font-bold"
style={{ background: '#fff', color: '#000', boxShadow: '0 0 18px rgb(var(--gold))' }}
>
⇆
</div>
</div>
<span className="absolute bottom-3 left-3 text-[10px] font-semibold tracking-[0.15em] uppercase rounded-lg px-2.5 py-1" style={{ background: 'rgb(0 0 0 / 0.6)', color: '#fff' }}>
{t('Now')}
</span>
<span className="absolute bottom-3 right-3 text-[10px] font-semibold tracking-[0.15em] uppercase rounded-lg px-2.5 py-1" style={{ background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' }}>
{t('Your potential')}
</span>
</div>
);
}

export default function MorphCard({
photo,
gender,
canMorph,
onTrial,
onGoPremium,
}: {
photo: string | null;
gender: 'male' | 'female';
canMorph: boolean; // paid Premium
onTrial: boolean;
onGoPremium: () => void;
}) {
const { t, lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
const [state, setState] = useState<'idle' | 'consent' | 'loading' | 'done' | 'error'>('idle');
const [result, setResult] = useState<string | null>(null);
const [before, setBefore] = useState<string | null>(null);
const [error, setError] = useState('');
const [left, setLeft] = useState<number | null>(null);
const [step, setStep] = useState(0);
const [mode, setMode] = useState<'before' | 'compare' | 'after'>('after');
// share picture: before + after side by side with Potentia branding
const [sheet, setSheet] = useState(false);
const [fmt, setFmt] = useState<CardFormat>('story');
const [card, setCard] = useState<string | null>(null);
const [cardBusy, setCardBusy] = useState(false);

useEffect(() => {
if (!sheet || !before || !result) return;
let alive = true;
setCardBusy(true);
setCard(null);
makeShareCard(before, result, fmt)
.then(u => alive && setCard(u))
.catch(() => alive && setCard(null))
.finally(() => alive && setCardBusy(false));
return () => {
alive = false;
};
}, [sheet, fmt, before, result]);

useEffect(() => {
if (state !== 'loading') return;
setStep(0);
const id = setInterval(() => setStep(s => Math.min(STEPS.length - 1, s + 1)), 3500);
return () => clearInterval(id);
}, [state]);

if (!photo) return null;

const cardStyle: CSSProperties = {
background: 'linear-gradient(160deg, rgb(var(--gold) / 0.14), rgb(var(--surface) / 0.5))',
border: '1px solid rgb(var(--gold) / 0.4)',
boxShadow: '0 0 30px rgb(var(--gold) / 0.12)',
};
const primaryBtn: CSSProperties = { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))', boxShadow: '0 0 22px rgb(var(--gold) / 0.35)' };

const run = async () => {
let ok = false;
try {
ok = localStorage.getItem(CONSENT_KEY) === '1';
} catch {
/* ignore */
}
if (!ok) return setState('consent');
setState('loading');
setError('');
try {
// more pixels in = real skin texture out (1536 px keeps the upload small enough)
const img = await toAiImage(photo, 1536, 0.92);
setBefore(img);
track('morph_try');
const ratio = await new Promise<number>(res => {
const i = new Image();
i.onload = () => res(i.naturalWidth / (i.naturalHeight || 1));
i.onerror = () => res(1);
i.src = img;
});
const r = await callAi<{ image: string; left: number }>('/api/ai/morph', { image: img, gender, ratio });
if (!r.ok) {
setError(r.code === 'limit' ? t("You've used today's {n} morphs. Try again tomorrow.", { n: r.perDay ?? 5 }) : t(aiErrorText(r.code)));
setState('error');
return;
}
// put back the phone-camera grain the AI smooths away, so it reads as a real photo
const real = await matchPhotoGrain(img, r.data.image);
setResult(real);
void saveMorph(real); // shown on the Premium screen (stays on this phone)
setLeft(r.data.left);
setState('done');
} catch {
setError(t(aiErrorText('error')));
setState('error');
}
};

const share = () => {
if (!result || !before) return;
setSheet(true);
};
const sendCard = async () => {
if (!card) return;
await shareCard(card, `My potential 👀 ${window.location.origin}`);
};

/* ---------- locked (free + trial) ---------- */
if (!canMorph) {
return (
<div className="rounded-[32px] p-5" style={cardStyle}>
<div className="flex items-center gap-2 mb-3">
<Sparkles className="w-4 h-4 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.25em] text-[rgb(var(--gold))] uppercase font-semibold">{t('Your best version')}</span>
</div>
<div className="relative rounded-[28px] overflow-hidden mb-4" style={{ aspectRatio: '3 / 4' }}>
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={photo} alt="" className="absolute inset-0 w-full h-full object-cover scale-110" style={{ filter: 'blur(22px) brightness(1.15) saturate(1.2)' }} />
<div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 40%, rgb(var(--gold) / 0.35), transparent 65%)' }} />
<div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
<span className="w-14 h-14 rounded-2xl flex items-center justify-center mb-3" style={{ background: 'rgb(0 0 0 / 0.55)', border: '1px solid rgb(var(--gold) / 0.6)' }}>
<Lock className="w-6 h-6 text-[rgb(var(--gold))]" />
</span>
<p className="font-display text-xl font-bold text-white" style={{ textShadow: '0 2px 12px rgb(0 0 0 / 0.6)' }}>
{t('See yourself at your peak')}
</p>
<p className="text-xs text-white/85 mt-1.5 max-w-[240px]" style={{ textShadow: '0 1px 8px rgb(0 0 0 / 0.6)' }}>
{L('See yourself at your peak: leaner face, sharper jaw, rested eyes, groomed brows, clear skin. Still you.', 'အကောင်းဆုံး သင့်ကိုယ်သင် ကြည့်ပါ: မျက်နှာသွယ်၊ မေးရိုးထင်ရှား၊ မျက်လုံးလန်းဆန်း၊ မျက်ခုံးသပ်ရပ်၊ အသားအရေကြည်။ သင်ပဲ ဖြစ်နေဆဲ။')}
</p>
</div>
</div>
<button onClick={onGoPremium} className="w-full flex items-center justify-center gap-2 font-semibold py-4 rounded-full text-[15px]" style={primaryBtn}>
<Crown className="w-4 h-4" /> {onTrial ? t('Unlock with paid Premium') : t('Unlock my best version')}
</button>
{onTrial && <p className="text-[11px] text-[rgb(var(--muted))] text-center mt-2">{t('The morph is for paid Premium members. Your trial includes everything else.')}</p>}
</div>
);
}

/* ---------- paid ---------- */
return (
<div className="rounded-[32px] p-5" style={cardStyle}>
<div className="flex items-center justify-between mb-3">
<span className="flex items-center gap-2">
<Sparkles className="w-4 h-4 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.25em] text-[rgb(var(--gold))] uppercase font-semibold">{t('Your best version')}</span>
</span>
{left !== null && <span className="text-[10px] text-[rgb(var(--muted))]">{t('{n} left today', { n: left })}</span>}
</div>

{state === 'done' && result && before ? (
<>
{/* Before / Compare / After (like the 3D / AR switch) */}
<div className="flex justify-end mb-3">
<div className="inline-flex rounded-full p-1" style={{ background: 'rgb(var(--muted) / 0.14)', border: '1px solid rgb(var(--muted) / 0.14)' }}>
{(
[
['before', L('Before', 'အရင်')],
['compare', '⇆'],
['after', L('After', 'အခု')],
] as const
).map(([k, label]) => (
<button
key={k}
onClick={() => setMode(k)}
className="rounded-full px-3.5 py-1.5 text-[12px] font-semibold transition-all"
style={mode === k ? { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' } : { color: 'rgb(var(--muted-hover))' }}
>
{label}
</button>
))}
</div>
</div>
<div className="relative mx-auto" style={{ maxWidth: 360 }}>
{mode === 'compare' ? (
<Compare before={before} after={result} />
) : (
<div className="relative w-full rounded-[28px] overflow-hidden" style={{ aspectRatio: '3 / 4', boxShadow: '0 24px 50px rgb(0 0 0 / 0.45)' }}>
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={mode === 'after' ? result : before} alt={mode === 'after' ? 'Your best version' : 'Now'} className="absolute inset-0 w-full h-full object-cover" />
<span
className="absolute bottom-3 left-3 text-[10px] font-semibold tracking-[0.15em] uppercase rounded-full px-3 py-1"
style={mode === 'after' ? { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' } : { background: 'rgb(0 0 0 / 0.6)', color: '#fff' }}
>
{mode === 'after' ? t('Your potential') : t('Now')}
</span>
</div>
)}
{/* pedestal */}
<div aria-hidden className="mx-auto mt-2 h-6 rounded-[50%]" style={{ width: '82%', background: 'radial-gradient(closest-side, rgb(var(--gold) / 0.28), transparent)' }} />
</div>
<p className="text-[11px] text-[rgb(var(--muted))] text-center">{mode === 'compare' ? t('Drag to compare') : L('Tap ⇆ to compare side by side', 'ဘေးချင်းယှဉ်ဖို့ ⇆ ကို နှိပ်ပါ')}</p>

{/* What changed (like "Your look") */}
<div className="mt-5 rounded-[24px] p-4" style={{ background: 'rgb(var(--muted) / 0.07)', border: '1px solid rgb(var(--muted) / 0.12)' }}>
<p className="text-[10px] tracking-[0.24em] uppercase font-semibold text-[rgb(var(--muted))] mb-2">{L('What changed', 'ဘာတွေ ပြောင်းလဲလဲ')}</p>
{CHANGES[gender].map((c, i) => (
<div key={c.k} className="flex items-center gap-3 py-2.5" style={i ? { borderTop: '1px solid rgb(var(--muted) / 0.1)' } : undefined}>
<span className="w-8 h-8 rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0" style={{ background: 'rgb(var(--gold) / 0.14)', color: 'rgb(var(--gold))' }}>
{i + 1}
</span>
<span className="flex-1 min-w-0">
<span className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[rgb(var(--gold))]">{lang === 'my' ? c.my[0] : c.en[0]}</span>
<span className="block text-[13px] text-[rgb(var(--muted-hover))]">{lang === 'my' ? c.my[1] : c.en[1]}</span>
</span>
</div>
))}
</div>

<div className="flex items-center gap-2.5 mt-4">
<button onClick={share} className="flex-1 flex items-center justify-center gap-2 rounded-full py-4 text-[14px] font-semibold" style={primaryBtn}>
<Share2 className="w-4 h-4" /> {t('Share')}
</button>
<button onClick={share} aria-label={t('Save')} className="w-[52px] h-[52px] rounded-full flex items-center justify-center" style={{ background: 'rgb(var(--muted) / 0.14)', color: 'rgb(var(--muted-hover))' }}>
<Download className="w-5 h-5" />
</button>
<button onClick={run} aria-label={t('Again')} className="w-[52px] h-[52px] rounded-full flex items-center justify-center" style={{ background: 'rgb(var(--muted) / 0.14)', color: 'rgb(var(--muted-hover))' }}>
<RefreshCw className="w-5 h-5" />
</button>
</div>

{sheet && (
<div className="fixed inset-0 flex items-end sm:items-center justify-center" style={{ zIndex: 9998, background: 'rgb(0 0 0 / 0.7)', backdropFilter: 'blur(6px)' }} onClick={() => setSheet(false)}>
<div
className="w-full max-w-md rounded-t-[28px] sm:rounded-[28px] p-5"
style={{ background: 'rgb(var(--bg))', border: '1px solid rgb(var(--muted) / 0.2)', paddingBottom: 'max(env(safe-area-inset-bottom), 20px)' }}
onClick={e => e.stopPropagation()}
>
<div className="flex items-center justify-between mb-3">
<span className="font-display text-[17px] font-bold text-[rgb(var(--gold))]">{L('Share your before & after', 'အရင်နဲ့ အခု မျှဝေပါ')}</span>
<button onClick={() => setSheet(false)} aria-label={t('Close')} className="w-9 h-9 rounded-full flex items-center justify-center" style={{ background: 'rgb(var(--muted) / 0.14)', color: 'rgb(var(--muted-hover))' }}>
<X className="w-4 h-4" />
</button>
</div>
<div className="flex justify-center mb-3">
<div className="inline-flex rounded-full p-1" style={{ background: 'rgb(var(--muted) / 0.14)' }}>
{(
[
['story', L('Story 9:16', 'Story 9:16')],
['post', L('Post 4:5', 'Post 4:5')],
] as const
).map(([k, label]) => (
<button
key={k}
onClick={() => setFmt(k)}
className="rounded-full px-4 py-1.5 text-[12px] font-bold transition-all"
style={fmt === k ? { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' } : { color: 'rgb(var(--muted-hover))' }}
>
{label}
</button>
))}
</div>
</div>
<div className="mx-auto rounded-2xl overflow-hidden flex items-center justify-center" style={{ aspectRatio: fmt === 'story' ? '9 / 16' : '4 / 5', maxHeight: '52vh', background: 'rgb(var(--muted) / 0.1)' }}>
{card && !cardBusy ? (
// eslint-disable-next-line @next/next/no-img-element
<img src={card} alt={L('Before and after', 'အရင်နဲ့ အခု')} className="w-full h-full object-contain" />
) : (
<Loader2 className="w-6 h-6 animate-spin text-[rgb(var(--gold))]" />
)}
</div>
<div className="flex items-center gap-2.5 mt-4">
<button onClick={sendCard} disabled={!card} className="flex-1 flex items-center justify-center gap-2 rounded-full py-4 text-[14px] font-semibold disabled:opacity-50" style={primaryBtn}>
<Share2 className="w-4 h-4" /> {L('Share to story or post', 'Story / Post မှာ မျှဝေ')}
</button>
<button onClick={() => card && saveCard(card)} disabled={!card} aria-label={t('Save')} className="w-[52px] h-[52px] rounded-full flex items-center justify-center disabled:opacity-50" style={{ background: 'rgb(var(--muted) / 0.14)', color: 'rgb(var(--muted-hover))' }}>
<Download className="w-5 h-5" />
</button>
</div>
<p className="text-[11px] text-[rgb(var(--muted))] text-center mt-2">{L('Only shared if you choose to. Instagram, Facebook, TikTok, Messenger…', 'သင် ရွေးမှသာ မျှဝေမယ်။ Instagram, Facebook, TikTok, Messenger…')}</p>
</div>
</div>
)}
</>
) : state === 'loading' ? (
<div className="relative rounded-[28px] overflow-hidden" style={{ aspectRatio: '3 / 4' }}>
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={before ?? photo} alt="" className="absolute inset-0 w-full h-full object-cover" />
<div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgb(0 0 0 / 0.2), rgb(0 0 0 / 0.65))' }} />
<div className="absolute left-0 right-0 h-1 morph-scan" style={{ background: 'rgb(var(--gold))', boxShadow: '0 0 24px 6px rgb(var(--gold))' }} />
<style>{`@keyframes morphScan{0%{top:0}50%{top:calc(100% - 4px)}100%{top:0}} .morph-scan{animation:morphScan 2.4s ease-in-out infinite}`}</style>
<div className="absolute inset-x-0 bottom-6 text-center">
<Loader2 className="w-6 h-6 animate-spin text-white mx-auto mb-2" />
<p className="text-sm text-white font-medium">{t(STEPS[step])}</p>
<p className="text-[11px] text-white/70 mt-1">{t('This takes about 15 seconds')}</p>
</div>
</div>
) : state === 'consent' ? (
<div className="rounded-2xl p-4" style={{ background: 'rgb(var(--muted) / 0.08)' }}>
<p className="text-sm text-[rgb(var(--gold))] font-semibold mb-2">{t('Before we start')}</p>
<p className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed mb-4">
{L('To make your best version, your scan photo is sent to Google’s AI. Potentia does not store it. The result is an AI picture of your peak potential, not a promise of results.', 'သင့်အကောင်းဆုံးပုံစံ ဖန်တီးဖို့ စကင်န်ပုံကို Google AI ဆီ ပို့ပါတယ်။ Potentia က မသိမ်းပါ။ ရလဒ်က သင့်အမြင့်ဆုံး အလားအလာကို ပြတဲ့ AI ပုံသာဖြစ်ပြီး ရလဒ်အာမခံချက် မဟုတ်ပါ။')}
</p>
<button
onClick={() => {
try {
localStorage.setItem(CONSENT_KEY, '1');
} catch {
/* ignore */
}
run();
}}
className="w-full font-semibold py-4 rounded-full text-sm"
style={primaryBtn}
>
{t('I agree, show me')}
</button>
<button onClick={() => setState('idle')} className="w-full text-xs text-[rgb(var(--muted))] py-3">
{t('Not now')}
</button>
</div>
) : (
<>
<div className="relative rounded-[28px] overflow-hidden mb-4" style={{ aspectRatio: '3 / 4' }}>
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={photo} alt="" className="absolute inset-0 w-full h-full object-cover" />
<div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, transparent 50%, rgb(0 0 0 / 0.7))' }} />
<p className="absolute bottom-4 inset-x-4 text-center text-white text-sm font-medium">
{L('See what you could look like at your absolute peak.', 'သင့်အမြင့်ဆုံး အခြေအနေမှာ ဘယ်လိုပုံပေါက်မလဲ ကြည့်ပါ။')}
</p>
</div>
{error && <p className="text-xs text-[rgb(var(--err))] mb-3">{error}</p>}
<button onClick={run} className="w-full flex items-center justify-center gap-2 font-semibold py-4 rounded-full text-[15px]" style={primaryBtn}>
<Sparkles className="w-4 h-4" /> {t('Show my best version')}
</button>
</>
)}
<p className="text-[10px] text-[rgb(var(--muted))] text-center mt-3 leading-relaxed">
{L('AI picture of your max potential. Some changes take years of work or can’t be reached naturally. Not a guarantee.', 'သင့်အမြင့်ဆုံး အလားအလာကို ပြတဲ့ AI ပုံ။ တချို့အပြောင်းအလဲတွေက နှစ်ချီကြာနိုင်ပြီး သဘာဝအတိုင်း မရောက်နိုင်တာလည်း ရှိပါတယ်။ အာမခံချက် မဟုတ်ပါ။')}
</p>
</div>
);
}


