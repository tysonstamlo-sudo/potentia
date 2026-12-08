'use client';

// app/components/HomeHero.tsx — top of Home, RedotPay style:
// your score big like a balance, a level strip, round quick buttons, swipeable offers, recent scans.
// Colours come only from the app colour (--gold), so all 6 colours and light mode work.

import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../lib/i18n';
import { Eye, EyeOff, ChevronRight, ScanFace, Sparkles, ListChecks, Share2, Utensils, Flame, Camera, Upload, ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';

export type HomeBanner = {
key: string;
icon: React.ElementType;
title: string;
sub: string;
onClick?: () => void;
strong?: boolean; // filled, for the most important offer
};

type ScanRow = { overall: number; created_at: string; source: string | null };

const glass: React.CSSProperties = {
background: 'rgb(var(--surface) / 0.55)',
border: '1px solid rgb(var(--muted) / 0.14)',
backdropFilter: 'blur(14px)',
WebkitBackdropFilter: 'blur(14px)',
};

const HIDE_KEY = 'ptn_hide_score';

export default function HomeHero({
userId,
score,
tierLabel,
level,
rank,
streak,
xp,
banners,
onScan,
onSkin,
onPlan,
onShare,
onFood,
onSeeAll,
}: {
userId: string | null;
score: number | null;
tierLabel: string | null;
level: number;
rank: string;
streak: number;
xp: number;
banners: HomeBanner[];
onScan: () => void;
onSkin: () => void;
onPlan: () => void;
onShare: () => void;
onFood: () => void;
onSeeAll: () => void;
}) {
const { lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
const [hidden, setHidden] = useState(false);
const [scans, setScans] = useState<ScanRow[]>([]);
const [slide, setSlide] = useState(0);
const rail = useRef<HTMLDivElement | null>(null);

useEffect(() => {
try {
setHidden(localStorage.getItem(HIDE_KEY) === '1');
} catch {}
}, []);
const toggleHidden = () => {
setHidden(h => {
try {
localStorage.setItem(HIDE_KEY, h ? '0' : '1');
} catch {}
return !h;
});
};

useEffect(() => {
if (!userId) return;
let alive = true;
supabase
.from('scans')
.select('overall, created_at, source')
.eq('user_id', userId)
.order('created_at', { ascending: false })
.limit(5)
.then(({ data }) => {
if (alive) setScans((data as ScanRow[]) ?? []);
});
return () => {
alive = false;
};
}, [userId]);

const onRail = () => {
const el = rail.current;
if (!el) return;
setSlide(Math.round(el.scrollLeft / Math.max(1, el.clientWidth)));
};

const whole = score != null ? Math.floor(score) : null;
const dec = score != null ? (Math.round((score - Math.floor(score)) * 10) % 10).toString() : null;

const actions: { key: string; icon: React.ElementType; label: string; onClick: () => void; main?: boolean }[] = [
{ key: 'scan', icon: ScanFace, label: L('Scan', 'Scan'), onClick: onScan, main: true },
{ key: 'skin', icon: Sparkles, label: L('Skin', 'အသားအရေ'), onClick: onSkin },
{ key: 'food', icon: Utensils, label: L('Food', 'အစား'), onClick: onFood },
{ key: 'plan', icon: ListChecks, label: L('Plan', 'အစီအစဉ်'), onClick: onPlan },
{ key: 'share', icon: Share2, label: L('Share', 'Share'), onClick: onShare },
];

const fmtDate = (s: string) =>
new Date(s).toLocaleDateString(lang === 'my' ? 'my-MM' : 'en-GB', { day: 'numeric', month: 'short' }) +
' · ' +
new Date(s).toLocaleTimeString(lang === 'my' ? 'my-MM' : 'en-GB', { hour: '2-digit', minute: '2-digit' });

return (
<div className="space-y-5">
{/* score, like a balance */}
<div className="text-center pt-2">
<button onClick={toggleHidden} className="inline-flex items-center gap-1.5 text-[13px] text-[rgb(var(--muted-hover))]">
{L('Your face score', 'သင့် မျက်နှာ အမှတ်')}
{hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
</button>
{score == null ? (
<div className="mt-2">
<p className="font-display text-6xl font-bold tracking-tight text-[rgb(var(--gold))] leading-none">—</p>
<button onClick={onScan} className="mt-3 text-[13px] font-semibold text-[rgb(var(--gold))] underline underline-offset-4">
{L('Scan your face to get your score', 'အမှတ်ရဖို့ မျက်နှာ scan လိုက်ပါ')}
</button>
</div>
) : (
<p className="mt-1.5 font-display font-bold tracking-tight leading-none" style={{ textShadow: '0 0 40px rgb(var(--gold) / 0.35)' }}>
{hidden ? (
<span className="text-6xl text-[rgb(var(--gold))]">••••</span>
) : (
<>
<span className="text-[68px] text-[rgb(var(--gold))]">{whole}</span>
<span className="text-[68px] text-[rgb(var(--gold))]" style={{ opacity: 0.45 }}>
.{dec}
</span>
<span className="text-xl text-[rgb(var(--muted-hover))] ml-1.5 font-semibold">/10</span>
</>
)}
</p>
)}
{tierLabel && (
<span
className="inline-block mt-3 rounded-full px-3 py-1 text-[11px] font-semibold"
style={{ background: 'rgb(var(--gold) / 0.14)', color: 'rgb(var(--gold))', border: '1px solid rgb(var(--gold) / 0.3)' }}
>
{tierLabel}
</span>
)}
</div>

{/* level strip + quick buttons, one card (like "My card" sitting on the action panel) */}
<div>
<button
onClick={onPlan}
className="w-full flex items-center justify-between rounded-t-2xl px-4 py-3 mx-auto"
style={{ background: 'linear-gradient(90deg, rgb(var(--gold) / 0.22), rgb(var(--gold) / 0.08))', borderTop: '1px solid rgb(var(--gold) / 0.3)', borderLeft: '1px solid rgb(var(--gold) / 0.2)', borderRight: '1px solid rgb(var(--gold) / 0.2)' }}
>
<span className="flex items-center gap-1 text-[13px] font-semibold text-[rgb(var(--gold))]">
{L(`Level ${level}`, `အဆင့် ${level}`)} · {rank} <ChevronRight className="w-4 h-4" />
</span>
<span className="flex items-center gap-3 text-[12px] text-[rgb(var(--muted-hover))]">
<span className="flex items-center gap-1">
<Flame className="w-3.5 h-3.5" style={{ color: '#FF9F43' }} /> {streak}
</span>
<span>{xp} XP</span>
</span>
</button>
<div className="rounded-b-2xl rounded-t-none px-1 py-4 grid grid-cols-5" style={{ ...glass, borderTop: 'none' }}>
{actions.map(({ key, icon: Icon, label, onClick, main }) => (
<button key={key} onClick={onClick} className="flex flex-col items-center gap-2">
<span
className="w-[52px] h-[52px] rounded-full flex items-center justify-center transition-transform active:scale-95"
style={
main
? { background: 'rgb(var(--gold))', boxShadow: '0 6px 22px rgb(var(--gold) / 0.45)' }
: { background: 'rgb(var(--muted) / 0.14)', border: '1px solid rgb(var(--muted) / 0.12)' }
}
>
<Icon className="w-[21px] h-[21px]" style={{ color: main ? 'rgb(var(--bg))' : 'rgb(var(--muted-hover))' }} />
</span>
<span className="text-[12px] text-[rgb(var(--muted-hover))]">{label}</span>
</button>
))}
</div>
</div>

{/* swipeable offers */}
{banners.length > 0 && (
<div>
<div ref={rail} onScroll={onRail} className="flex overflow-x-auto snap-x snap-mandatory gap-3 no-scrollbar" style={{ scrollbarWidth: 'none' }}>
{banners.map(b => {
const Icon = b.icon;
return (
<button
key={b.key}
onClick={b.onClick}
disabled={!b.onClick}
className="snap-center flex-shrink-0 w-full flex items-center gap-4 rounded-2xl p-4 text-left"
style={
b.strong
? { background: 'linear-gradient(120deg, rgb(var(--gold) / 0.32), rgb(var(--gold) / 0.1))', border: '1px solid rgb(var(--gold) / 0.55)' }
: { background: 'linear-gradient(120deg, rgb(var(--gold) / 0.16), rgb(var(--surface) / 0.5))', border: '1px solid rgb(var(--gold) / 0.25)' }
}
>
<span className="w-12 h-12 rounded-2xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--muted) / 0.16)' }}>
<Icon className="w-5 h-5 text-[rgb(var(--gold))]" />
</span>
<span className="min-w-0">
<span className="block text-[15px] font-semibold text-[rgb(var(--gold))] leading-snug">{b.title}</span>
<span className="block text-[12px] text-[rgb(var(--muted-hover))] mt-0.5 leading-snug">{b.sub}</span>
</span>
</button>
);
})}
</div>
{banners.length > 1 && (
<div className="flex justify-center gap-1.5 mt-2.5">
{banners.map((b, i) => (
<span
key={b.key}
className="h-1.5 rounded-full transition-all"
style={{ width: i === slide ? 18 : 6, background: i === slide ? 'rgb(var(--gold))' : 'rgb(var(--muted) / 0.35)' }}
/>
))}
</div>
)}
</div>
)}

{/* recent scans, like transactions */}
<div className="rounded-3xl p-4" style={glass}>
<div className="flex items-center justify-between px-1 mb-2">
<span className="text-[16px] font-semibold text-[rgb(var(--gold))]">{L('Recent scans', 'နောက်ဆုံး scan များ')}</span>
{scans.length > 0 && (
<button onClick={onSeeAll} className="text-[13px] font-medium text-[rgb(var(--gold))]" style={{ opacity: 0.85 }}>
{L('See all', 'အားလုံး')}
</button>
)}
</div>
{scans.length === 0 ? (
<button onClick={onScan} className="w-full flex items-center gap-3 rounded-2xl p-3 text-left">
<span className="w-11 h-11 rounded-full flex items-center justify-center" style={{ background: 'rgb(var(--gold) / 0.14)' }}>
<Camera className="w-5 h-5 text-[rgb(var(--gold))]" />
</span>
<span className="text-[13px] text-[rgb(var(--muted-hover))]">{L('No scans yet. Take your first one.', 'Scan မရှိသေးပါ။ ပထမဆုံး scan လိုက်ပါ။')}</span>
</button>
) : (
<div>
{scans.slice(0, 4).map((s, i) => {
const prev = scans[i + 1];
const diff = prev ? Math.round((Number(s.overall) - Number(prev.overall)) * 10) / 10 : null;
const up = diff != null && diff > 0;
const down = diff != null && diff < 0;
const Arrow = up ? ArrowUpRight : down ? ArrowDownRight : Minus;
const upload = (s.source ?? 'camera') === 'upload';
return (
<div key={s.created_at} className="flex items-center gap-3 px-1 py-3" style={i ? { borderTop: '1px solid rgb(var(--muted) / 0.1)' } : undefined}>
<span className="w-11 h-11 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--muted) / 0.12)' }}>
{upload ? <Upload className="w-[18px] h-[18px] text-[rgb(var(--muted-hover))]" /> : <ScanFace className="w-[18px] h-[18px] text-[rgb(var(--gold))]" />}
</span>
<span className="flex-1 min-w-0">
<span className="block text-[14px] font-medium text-[rgb(var(--gold))]">{upload ? L('Uploaded photo', 'တင်ထားသော ဓာတ်ပုံ') : L('Face scan', 'မျက်နှာ scan')}</span>
<span className="block text-[12px] text-[rgb(var(--muted))]">{fmtDate(s.created_at)}</span>
</span>
<span className="text-right">
<span className="block font-display text-[15px] font-semibold text-[rgb(var(--gold))]">{hidden ? '••' : Number(s.overall).toFixed(1)}</span>
<span className="flex items-center justify-end gap-0.5 text-[12px]" style={{ color: up ? '#1FA971' : down ? 'rgb(var(--err))' : 'rgb(var(--muted))' }}>
<Arrow className="w-3 h-3" />
{diff == null ? L('First', 'ပထမ') : hidden ? '' : `${up ? '+' : ''}${diff.toFixed(1)}`}
</span>
</span>
</div>
);
})}
</div>
)}
</div>
</div>
);
}


