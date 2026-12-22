'use client';

// app/components/InstallPrompt.tsx — "Install Potentia" sheet. No app store, 0% to Apple or Google.
// - Android Chrome: one tap, the browser's own install.
// - iPhone Safari: illustrated steps (iOS 26: ··· → Share → Add to Home Screen → Add; older iOS: Share → …).
// - iPhone Chrome, and in-app browsers (Facebook, Messenger, Instagram, TikTok, Telegram, Viber, LINE):
// the right steps for each, with "Copy link" as a backup.
// English / မြန်မာ switch inside. Never shows once installed; "Not now" hides it for 5 days.

import { useEffect, useState } from 'react';
import { X, Download, Maximize2, Bell, Zap, Copy, Check, PlusSquare, Share, MoreVertical } from 'lucide-react';
import { useLang } from '../../lib/i18n';

type Kind = 'android' | 'android-manual' | 'ios26' | 'ios' | 'ios-chrome' | 'inapp-ios' | 'inapp-android';
type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> };

const HIDE_KEY = 'potentia-install-hidden';
const HIDE_DAYS = 5;

function installed() {
try {
return window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
} catch {
return false;
}
}

function detect(): Kind | null {
const ua = navigator.userAgent || '';
const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const android = /Android/i.test(ua);
const inApp = /FBAN|FBAV|FB_IAB|Messenger|Instagram|TikTok|musical_ly|Bytedance|Line\/|Telegram|Viber|Snapchat|Twitter/i.test(ua);
if (ios) {
if (inApp) return 'inapp-ios';
if (/CriOS/i.test(ua)) return 'ios-chrome';
if (/FxiOS|EdgiOS|OPiOS/i.test(ua)) return 'inapp-ios';
// Safari 26+ moved Share into the ··· menu (the iOS number in the user agent is frozen, Safari's isn't)
const v = Number((ua.match(/Version\/(\d+)/) || [])[1] || 0);
return v >= 26 ? 'ios26' : 'ios';
}
if (android) return inApp ? 'inapp-android' : 'android';
return null; // computers: no prompt
}

/* ---------- small pictures of what to tap ---------- */
const Glow = ({ children, round = false }: { children: React.ReactNode; round?: boolean }) => (
<span
className={`inline-flex items-center justify-center gap-1 ${round ? 'rounded-full w-6 h-6' : 'rounded-md px-1.5 h-6'} text-[10px] font-bold animate-pulse`}
style={{ background: 'rgb(var(--gold))', color: 'rgb(var(--bg))', boxShadow: '0 0 0 3px rgb(var(--gold) / 0.25)' }}
>
{children}
</span>
);
const Mini = ({ children }: { children: React.ReactNode }) => (
<div className="w-[104px] h-[44px] rounded-xl flex items-center justify-center gap-1.5 px-2 flex-shrink-0" style={{ background: 'rgb(var(--muted) / 0.1)', border: '1px solid rgb(var(--muted) / 0.15)' }}>
{children}
</div>
);
const Faint = ({ w }: { w: number }) => <span className="h-2 rounded-full" style={{ width: w, background: 'rgb(var(--muted) / 0.3)' }} />;
const ShareGlyph = () => <Share className="w-3.5 h-3.5" />;

export default function InstallPrompt({ delayMs = 9000 }: { delayMs?: number }) {
const { lang, setLang } = useLang();
const my = lang === 'my';
const L = (en: string, mm: string) => (my ? mm : en);
const [kind, setKind] = useState<Kind | null>(null);
const [show, setShow] = useState(false);
const [open, setOpen] = useState(false); // slide-up animation
const [bip, setBip] = useState<BIP | null>(null);
const [copied, setCopied] = useState(false);

useEffect(() => {
navigator.serviceWorker?.register('/sw.js').catch(() => {});
if (installed()) return;
try {
if (Date.now() < Number(localStorage.getItem(HIDE_KEY) || 0)) return;
} catch {}
const k = detect();
if (!k) return;
setKind(k === 'android' ? 'android-manual' : k);
const onBip = (e: Event) => {
e.preventDefault();
setBip(e as BIP);
setKind('android');
};
const onInstalled = () => close(false);
window.addEventListener('beforeinstallprompt', onBip);
window.addEventListener('appinstalled', onInstalled);
const t = setTimeout(() => {
setShow(true);
requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
}, delayMs);
return () => {
clearTimeout(t);
window.removeEventListener('beforeinstallprompt', onBip);
window.removeEventListener('appinstalled', onInstalled);
};
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [delayMs]);

const close = (remember = true) => {
setOpen(false);
setTimeout(() => setShow(false), 280);
if (remember)
try {
localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 86400000));
} catch {}
};

const installAndroid = async () => {
if (!bip) return;
await bip.prompt();
const r = await bip.userChoice.catch(() => null);
if (r?.outcome === 'accepted') close(false);
setBip(null);
setKind('android-manual');
};

const copyLink = async () => {
try {
await navigator.clipboard.writeText(window.location.origin);
setCopied(true);
setTimeout(() => setCopied(false), 2000);
} catch {}
};

if (!show || !kind) return null;

type StepT = { text: React.ReactNode; pic: React.ReactNode };
const B = ({ children }: { children: React.ReactNode }) => <b className="text-[rgb(var(--gold))] font-semibold">{children}</b>;

const steps: Record<Exclude<Kind, 'android'>, StepT[]> = {
ios26: [
{
text: my ? <>Address bar ဘေးက <B>···</B> ကို နှိပ်ပါ</> : <>Tap <B>···</B> next to the address bar</>,
pic: <Mini><span className="flex-1 h-6 rounded-full flex items-center px-2" style={{ background: 'rgb(var(--muted) / 0.18)' }}><Faint w={34} /></span><Glow round>···</Glow></Mini>,
},
{ text: my ? <><B>Share</B> ကို နှိပ်ပါ</> : <>Tap <B>Share</B></>, pic: <Mini><Glow><ShareGlyph /> Share</Glow></Mini> },
{
text: my ? <>အောက်ဆွဲပြီး <B>Add to Home Screen</B> ကို နှိပ်ပါ</> : <>Scroll down, tap <B>Add to Home Screen</B></>,
pic: <Mini><Glow><PlusSquare className="w-3.5 h-3.5" /> Add to Home</Glow></Mini>,
},
{
text: my ? <><B>Open as Web App</B> ဖွင့်ထားပြီး <B>Add</B> ကို နှိပ်ပါ</> : <>Keep <B>Open as Web App</B> on, tap <B>Add</B></>,
pic: (
<Mini>
<span className="w-7 h-4 rounded-full relative" style={{ background: '#34C759' }}>
<span className="absolute right-0.5 top-0.5 w-3 h-3 rounded-full bg-white" />
</span>
<Glow>Add</Glow>
</Mini>
),
},
],
ios: [
{
text: my ? <>Safari အောက်ခြေက <B>Share</B> ကို နှိပ်ပါ</> : <>Tap <B>Share</B> at the bottom of Safari</>,
pic: <Mini><Faint w={10} /><Faint w={10} /><Glow round><ShareGlyph /></Glow><Faint w={10} /><Faint w={10} /></Mini>,
},
{
text: my ? <>အောက်ဆွဲပြီး <B>Add to Home Screen</B> ကို နှိပ်ပါ</> : <>Scroll down, tap <B>Add to Home Screen</B></>,
pic: <Mini><Glow><PlusSquare className="w-3.5 h-3.5" /> Add to Home</Glow></Mini>,
},
{ text: my ? <>ညာဘက်အပေါ်က <B>Add</B> ကို နှိပ်ပါ</> : <>Tap <B>Add</B> at the top right</>, pic: <Mini><Faint w={30} /><Glow>Add</Glow></Mini> },
],
'ios-chrome': [
{
text: my ? <>Address bar ထဲက <B>Share</B> ကို နှိပ်ပါ</> : <>Tap <B>Share</B> in the address bar</>,
pic: <Mini><span className="flex-1 h-6 rounded-full flex items-center justify-end px-1" style={{ background: 'rgb(var(--muted) / 0.18)' }}><Glow round><ShareGlyph /></Glow></span></Mini>,
},
{
text: my ? <><B>Add to Home Screen</B> ကို နှိပ်ပါ</> : <>Tap <B>Add to Home Screen</B></>,
pic: <Mini><Glow><PlusSquare className="w-3.5 h-3.5" /> Add to Home</Glow></Mini>,
},
{ text: my ? <><B>Add</B> ကို နှိပ်ပါ</> : <>Tap <B>Add</B></>, pic: <Mini><Faint w={30} /><Glow>Add</Glow></Mini> },
],
'android-manual': [
{
text: my ? <>Chrome ညာဘက်အပေါ်က <B>⋮</B> ကို နှိပ်ပါ</> : <>Tap <B>⋮</B> at the top right of Chrome</>,
pic: <Mini><span className="flex-1 h-6 rounded-full flex items-center px-2" style={{ background: 'rgb(var(--muted) / 0.18)' }}><Faint w={30} /></span><Glow round><MoreVertical className="w-3.5 h-3.5" /></Glow></Mini>,
},
{
text: my ? <><B>Install app</B> (သို့) <B>Add to Home screen</B> ကို နှိပ်ပါ</> : <>Tap <B>Install app</B> or <B>Add to Home screen</B></>,
pic: <Mini><Glow><Download className="w-3.5 h-3.5" /> Install app</Glow></Mini>,
},
{ text: my ? <><B>Install</B> ကို နှိပ်ပါ</> : <>Tap <B>Install</B></>, pic: <Mini><Faint w={30} /><Glow>Install</Glow></Mini> },
],
'inapp-ios': [
{
text: my ? <>ဒီ screen ထောင့်က <B>···</B> ကို နှိပ်ပါ</> : <>Tap <B>···</B> in the corner of this screen</>,
pic: <Mini><Faint w={44} /><Glow round>···</Glow></Mini>,
},
{ text: my ? <><B>Open in Safari</B> ကို ရွေးပါ</> : <>Choose <B>Open in Safari</B></>, pic: <Mini><Glow>Open in Safari</Glow></Mini> },
{ text: my ? <>Safari ထဲမှာ ဒီ card ပြန်ပေါ်ပြီး ထည့်လို့ရပါပြီ</> : <>This card opens there, install in a few taps</>, pic: <Mini><Glow><Download className="w-3.5 h-3.5" /> Install</Glow></Mini> },
],
'inapp-android': [
{
text: my ? <>ဒီ screen ထောင့်က <B>⋮</B> ကို နှိပ်ပါ</> : <>Tap <B>⋮</B> in the corner of this screen</>,
pic: <Mini><Faint w={44} /><Glow round><MoreVertical className="w-3.5 h-3.5" /></Glow></Mini>,
},
{ text: my ? <><B>Open in Chrome</B> (သို့) <B>Open in browser</B> ကို ရွေးပါ</> : <>Choose <B>Open in Chrome</B> or <B>Open in browser</B></>, pic: <Mini><Glow>Open in Chrome</Glow></Mini> },
{ text: my ? <>Chrome ထဲမှာ တစ်ချက်နှိပ်ရုံနဲ့ ထည့်လို့ရပါပြီ</> : <>Then install with one tap in Chrome</>, pic: <Mini><Glow><Download className="w-3.5 h-3.5" /> Install</Glow></Mini> },
],
};

const perks = [
{ icon: Maximize2, en: 'Full screen', mm: 'Screen အပြည့်' },
{ icon: Bell, en: 'Notifications', mm: 'အသိပေးချက်' },
{ icon: Zap, en: 'Opens instantly', mm: 'ချက်ချင်းဖွင့်' },
];

return (
<div className="fixed inset-0 flex items-end justify-center" style={{ zIndex: 70 }}>
<div
className="absolute inset-0 transition-opacity duration-300"
style={{ background: 'rgb(0 0 0 / 0.55)', backdropFilter: 'blur(4px)', opacity: open ? 1 : 0 }}
onClick={() => close()}
/>
<div
role="dialog"
aria-label={L('Install Potentia', 'Potentia ထည့်သွင်းရန်')}
className="relative w-full max-w-md rounded-t-[30px] px-5 pt-3 transition-transform duration-300 ease-out"
style={{
background: 'rgb(var(--bg))',
borderTop: '1px solid rgb(var(--gold) / 0.3)',
boxShadow: '0 -20px 60px rgb(0 0 0 / 0.5)',
transform: open ? 'translateY(0)' : 'translateY(100%)',
paddingBottom: 'max(env(safe-area-inset-bottom), 18px)',
}}
>
<div className="mx-auto w-10 h-1.5 rounded-full mb-3" style={{ background: 'rgb(var(--muted) / 0.3)' }} />

{/* language + close */}
<div className="flex items-center justify-between">
<div className="flex rounded-full p-0.5 text-[11px]" style={{ background: 'rgb(var(--muted) / 0.12)' }}>
{(['en', 'my'] as const).map(l => (
<button
key={l}
onClick={() => setLang(l)}
className="px-3 py-1 rounded-full font-semibold transition-all"
style={lang === l ? { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' } : { color: 'rgb(var(--muted-hover))' }}
>
{l === 'en' ? 'English' : 'မြန်မာ'}
</button>
))}
</div>
<button onClick={() => close()} aria-label={L('Close', 'ပိတ်')} className="w-8 h-8 rounded-full flex items-center justify-center" style={{ background: 'rgb(var(--muted) / 0.14)', color: 'rgb(var(--muted-hover))' }}>
<X className="w-4 h-4" />
</button>
</div>

{/* hero */}
<div className="flex flex-col items-center text-center mt-2">
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src="/apple-touch-icon.png" alt="Potentia" className="w-[72px] h-[72px] rounded-[20px]" style={{ boxShadow: '0 10px 40px rgb(var(--gold) / 0.35), 0 0 0 1px rgb(var(--gold) / 0.3)' }} />
<h2 className="font-display text-[22px] font-bold text-[rgb(var(--gold))] mt-3 leading-tight">{L('Install Potentia', 'Potentia ကို ထည့်သွင်းပါ')}</h2>
<p className="text-[13px] text-[rgb(var(--muted-hover))] mt-1 max-w-[290px] leading-snug">
{L('Get the full app on your home screen. Free, no app store needed.', 'Home screen ပေါ်မှာ app အပြည့်အစုံ ရယူပါ။ အခမဲ့၊ App Store မလိုပါ။')}
</p>
</div>

{/* perks */}
<div className="grid grid-cols-3 gap-2 mt-4">
{perks.map(p => (
<div key={p.en} className="flex flex-col items-center gap-1.5 rounded-2xl py-2.5" style={{ background: 'rgb(var(--muted) / 0.08)' }}>
<p.icon className="w-4 h-4 text-[rgb(var(--gold))]" />
<span className="text-[11px] font-semibold text-[rgb(var(--muted-hover))]">{my ? p.mm : p.en}</span>
</div>
))}
</div>

{/* action */}
{kind === 'android' && bip ? (
<div className="mt-5">
<button onClick={installAndroid} className="w-full flex items-center justify-center gap-2 rounded-2xl py-4 text-[15px] font-bold" style={{ background: 'rgb(var(--gold))', color: 'rgb(var(--bg))', boxShadow: '0 8px 26px rgb(var(--gold) / 0.35)' }}>
<Download className="w-5 h-5" /> {L('Install Potentia', 'Potentia ထည့်မယ်')}
</button>
<p className="text-[11px] text-[rgb(var(--muted))] text-center mt-2">{L('Installs in 2 seconds. No Play Store needed.', '၂ စက္ကန့်အတွင်း ထည့်ပြီးမယ်။ Play Store မလိုပါ။')}</p>
</div>
) : (
<div className="mt-5 space-y-2">
{steps[kind === 'android' ? 'android-manual' : kind].map((s, i) => (
<div key={i} className="flex items-center gap-3 rounded-2xl p-2.5" style={{ background: 'rgb(var(--surface) / 0.7)', border: '1px solid rgb(var(--muted) / 0.12)' }}>
<span className="w-7 h-7 rounded-full flex items-center justify-center text-[12px] font-bold flex-shrink-0" style={{ border: '1.5px solid rgb(var(--gold))', color: 'rgb(var(--gold))' }}>
{i + 1}
</span>
<span className="flex-1 text-[13px] text-[rgb(var(--muted-hover))] leading-snug">{s.text}</span>
{s.pic}
</div>
))}
{(kind === 'inapp-ios' || kind === 'inapp-android') && (
<button onClick={copyLink} className="w-full flex items-center justify-center gap-2 rounded-2xl py-3 text-[13px] font-semibold" style={{ background: 'rgb(var(--muted) / 0.12)', color: 'rgb(var(--muted-hover))' }}>
{copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
{copied ? L('Link copied. Paste it in Safari or Chrome', 'Link ကူးပြီးပါပြီ။ Safari / Chrome မှာ paste လုပ်ပါ') : L('Or copy the link', 'သို့မဟုတ် link ကူးပါ')}
</button>
)}
</div>
)}

<button onClick={() => close()} className="w-full mt-3 py-2 text-[13px] font-semibold text-[rgb(var(--muted))]">
{L('Not now', 'နောက်မှ')}
</button>
</div>
</div>
);
}

