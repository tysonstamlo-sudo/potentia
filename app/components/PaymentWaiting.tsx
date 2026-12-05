'use client';

// app/components/PaymentWaiting.tsx
// PaymentWaiting — after paying: a live "checking your payment" card. It checks every few seconds
// (and whenever the app comes back to the front) and fires onApproved / onRejected.
// PremiumWelcome — the "You're Premium 👑" moment, shown the second the payment is approved.

import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../lib/i18n';
import { PLANS, PLAN_LENGTH, planName, fmt, type Currency } from '../../lib/payments';
import { PAYMENT_HOURS, PAYMENT_SPEED } from '../../lib/brand';
import { payCode } from '../../lib/payCode';
import { Check, Crown, Sparkles, ShieldCheck } from 'lucide-react';

type Req = { id: string; plan: string; status: string; created_at: string; currency: string | null; amount_paid: number | null };

export function PaymentWaiting({ userId, onApproved, onRejected }: { userId: string; onApproved: (plan: string, id: string) => void; onRejected: () => void }) {
const { lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
const [req, setReq] = useState<Req | null>(null);

const check = useCallback(async () => {
const { data } = await supabase
.from('premium_requests')
.select('id, plan, status, created_at, currency, amount_paid')
.eq('user_id', userId)
.order('created_at', { ascending: false })
.limit(1);
const r = (data?.[0] as Req | undefined) ?? null;
if (!r) return;
if (r.status === 'approved') onApproved(r.plan, r.id);
else if (r.status === 'rejected') onRejected();
else setReq(r);
}, [userId, onApproved, onRejected]);

useEffect(() => {
check();
const t = setInterval(check, 12000);
const onShow = () => document.visibilityState === 'visible' && check();
document.addEventListener('visibilitychange', onShow);
return () => {
clearInterval(t);
document.removeEventListener('visibilitychange', onShow);
};
}, [check]);

const sentAt = req ? new Date(req.created_at).toLocaleTimeString(lang === 'my' ? 'my-MM' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
const steps: { label: string; sub: string; state: 'done' | 'now' | 'next' }[] = [
{ label: L('Payment sent', 'ငွေလွှဲ ပို့ပြီး'), sub: sentAt, state: 'done' },
{
label: L('Checking your transfer', 'ငွေလွှဲမှု စစ်ဆေးနေ'),
sub:
req?.plan === '1year'
? L('💎 Platinum: you’re first in line', '💎 Platinum: အရင်ဆုံး စစ်ပေးနေ')
: req?.plan === '6months'
? L('👑 Gold: priority check', '👑 Gold: ဦးစားပေး စစ်ပေးနေ')
: L(`Usually ${PAYMENT_SPEED.en}`, `ပုံမှန် ${PAYMENT_SPEED.my}`),
state: 'now',
},
{ label: req?.plan.startsWith('skin_') ? L('Potentia Skin on', 'Potentia Skin ဖွင့်') : L('Premium on', 'Premium ဖွင့်'), sub: L("We'll notify you", 'Notification ပို့ပေးမယ်'), state: 'next' },
];

return (
<div
className="rounded-[28px] p-5 mb-5"
style={{
background: 'linear-gradient(150deg, rgb(var(--gold) / 0.16), rgb(var(--surface) / 0.6))',
border: '1px solid rgb(var(--gold) / 0.35)',
backdropFilter: 'blur(14px)',
WebkitBackdropFilter: 'blur(14px)',
}}
role="status"
aria-live="polite"
>
<style>{`@keyframes pwPulse{0%{box-shadow:0 0 0 0 rgb(var(--gold) / .55)}70%{box-shadow:0 0 0 12px rgb(var(--gold) / 0)}100%{box-shadow:0 0 0 0 rgb(var(--gold) / 0)}} .pw-now{animation:pwPulse 1.8s infinite}`}</style>
<div className="flex items-start justify-between gap-3">
<div className="min-w-0">
<p className="text-[10px] tracking-[0.22em] uppercase text-[rgb(var(--muted))] font-semibold">{L('Payment', 'ငွေပေးချေမှု')}</p>
<p className="font-display text-lg font-semibold text-[rgb(var(--gold))] leading-tight mt-0.5">{L('We’re checking your payment', 'ငွေပေးချေမှုကို စစ်ဆေးနေပါတယ်')}</p>
</div>
{req && (
<div className="text-right flex-shrink-0">
<p className="font-display text-base font-semibold text-[rgb(var(--gold))]">
{req.amount_paid != null ? fmt(Number(req.amount_paid), (req.currency === 'THB' ? 'THB' : 'MMK') as Currency) : ''}
</p>
<p className="text-[11px] text-[rgb(var(--muted-hover))]">{PLANS[req.plan] ? planName(req.plan) : req.plan}</p>
</div>
)}
</div>

<div className="mt-4">
{steps.map((s, i) => (
<div key={s.label} className="flex gap-3">
<div className="flex flex-col items-center">
<span
className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${s.state === 'now' ? 'pw-now' : ''}`}
style={
s.state === 'done'
? { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' }
: s.state === 'now'
? { border: '2px solid rgb(var(--gold))', background: 'rgb(var(--gold) / 0.15)' }
: { border: '1.5px solid rgb(var(--muted) / 0.4)' }
}
>
{s.state === 'done' ? <Check className="w-4 h-4" /> : s.state === 'now' ? <span className="w-2 h-2 rounded-full" style={{ background: 'rgb(var(--gold))' }} /> : null}
</span>
{i < steps.length - 1 && <span className="w-0.5 flex-1 min-h-[18px] my-1 rounded-full" style={{ background: s.state === 'done' ? 'rgb(var(--gold))' : 'rgb(var(--muted) / 0.25)' }} />}
</div>
<div className="pb-3 min-w-0">
<p className="text-[14px] font-medium leading-tight" style={{ color: s.state === 'next' ? 'rgb(var(--muted))' : 'rgb(var(--gold))' }}>
{s.label}
</p>
{s.sub && <p className="text-[11px] text-[rgb(var(--muted))] mt-0.5">{s.sub}</p>}
</div>
</div>
))}
</div>

<p className="text-[11px] text-[rgb(var(--muted))] mb-2">
{L('Your payment code', 'သင့် ငွေပေးချေမှု ကုဒ်')}: <b className="tracking-wider text-[rgb(var(--gold))]">{payCode(userId)}</b>
</p>
<p className="flex items-center gap-1.5 text-[11px] text-[rgb(var(--muted))] mt-1">
<ShieldCheck className="w-3.5 h-3.5 flex-shrink-0" />
{L(`We check payments ${PAYMENT_HOURS.en}. You can close the app — this updates by itself.`, `${PAYMENT_HOURS.my} အတွင်း စစ်ပါတယ်။ App ပိတ်ထားလည်း ရပါတယ် — အလိုအလျောက် ပြောင်းပါမယ်။`)}
</p>
</div>
);
}

export function PremiumWelcome({ plan, onDone }: { plan: string; onDone: () => void }) {
const { lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
const skin = plan.startsWith('skin_');
const perks = skin
? [
L('All 4 skin maps and your skin age', 'အသားအရေ မြေပုံ ၄ ခုနဲ့ အသားအရေ အသက်'),
L('Your routine, with products', 'ပစ္စည်းများနဲ့ သင့် routine'),
L('Dark-patch tracker and Glow Challenge', 'တင်းကွက် စောင့်ကြည့်ခြင်းနဲ့ Glow Challenge'),
]
: [
L('Unlimited scans and full reports', 'Scan အကန့်အသတ်မရှိ၊ report အပြည့်'),
L('Your complete improvement plan', 'သင့် improvement plan အပြည့်အစုံ'),
L('Progress photos and more', 'တိုးတက်မှု ဓာတ်ပုံများ နဲ့ အခြား'),
];
return (
<div className="fixed inset-0 z-[70] flex items-center justify-center p-6" style={{ background: 'rgb(0 0 0 / 0.8)', backdropFilter: 'blur(8px)' }}>
<style>{`
@keyframes pwIn{from{opacity:0;transform:scale(.92) translateY(10px)}to{opacity:1;transform:none}}
@keyframes pwPop{0%{transform:scale(.4);opacity:0}60%{transform:scale(1.12);opacity:1}100%{transform:scale(1)}}
@keyframes pwRay{from{transform:rotate(0)}to{transform:rotate(360deg)}}
.pw-card{animation:pwIn .5s cubic-bezier(.2,.8,.2,1) both}
.pw-icon{animation:pwPop .7s .15s cubic-bezier(.2,.8,.2,1) both}
.pw-rays{animation:pwRay 18s linear infinite}
`}</style>
<div className="pw-card relative w-full max-w-sm rounded-[32px] p-7 text-center overflow-hidden" style={{ background: 'rgb(var(--bg))', border: '1px solid rgb(var(--gold) / 0.45)' }}>
<div
aria-hidden
className="pw-rays absolute left-1/2 top-16 w-[520px] h-[520px] -translate-x-1/2 -translate-y-1/2 pointer-events-none"
style={{ background: 'repeating-conic-gradient(from 0deg, rgb(var(--gold) / 0.10) 0deg 8deg, transparent 8deg 24deg)', maskImage: 'radial-gradient(circle, black 0%, transparent 60%)', WebkitMaskImage: 'radial-gradient(circle, black 0%, transparent 60%)' }}
/>
<div className="relative">
<span className="pw-icon mx-auto w-20 h-20 rounded-full flex items-center justify-center" style={{ background: 'rgb(var(--gold))', boxShadow: '0 0 50px rgb(var(--gold) / 0.55)' }}>
{skin ? <Sparkles className="w-9 h-9" style={{ color: 'rgb(var(--bg))' }} /> : <Crown className="w-9 h-9" style={{ color: 'rgb(var(--bg))' }} />}
</span>
<p className="mt-5 text-[10px] tracking-[0.25em] uppercase text-[rgb(var(--muted))] font-semibold">{L('Payment confirmed', 'ငွေလက်ခံရရှိပြီ')}</p>
<h2 className="font-display text-[28px] font-bold text-[rgb(var(--gold))] leading-tight mt-1">{skin ? L('Potentia Skin is on ✨', 'Potentia Skin ဖွင့်ပြီ ✨') : L('You’re Premium 👑', 'Premium ဖြစ်ပါပြီ 👑')}</h2>
<p className="text-[13px] text-[rgb(var(--muted-hover))] mt-1">
{PLANS[plan] ? planName(plan) : plan}
{PLAN_LENGTH[plan] ? ` · ${lang === 'my' ? PLAN_LENGTH[plan][1] : PLAN_LENGTH[plan][0]}` : ''}
</p>
<ul className="mt-5 space-y-2 text-left">
{perks.map(p => (
<li key={p} className="flex items-center gap-2.5 text-[13px] text-[rgb(var(--muted-hover))]">
<span className="w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--gold) / 0.18)' }}>
<Check className="w-3 h-3 text-[rgb(var(--gold))]" />
</span>
{p}
</li>
))}
</ul>
<button onClick={onDone} className="mt-6 w-full rounded-full py-4 font-semibold text-[15px]" style={{ background: 'rgb(var(--gold))', color: 'rgb(var(--bg))', boxShadow: '0 10px 28px rgb(var(--gold) / 0.35)' }}>
{L('Let’s go', 'စလိုက်ရအောင်')}
</button>
</div>
</div>
</div>
);
}

