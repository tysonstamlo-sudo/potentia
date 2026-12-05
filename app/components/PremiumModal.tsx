'use client';

// app/components/PremiumModal.tsx — pick a plan, pick a bank (Myanmar or Thai), scan the QR, tell us you paid.

import React, { useEffect, useRef, useState } from 'react';
import { track } from '../../lib/track';
import { X, Crown, Loader2, Check, Gift, Sparkles, ChevronLeft, ShieldCheck } from 'lucide-react';
import { LOGO_SRC } from '../../lib/logo';
import { lastMorph } from '../../lib/morphStore';
import ProofUpload from './ProofUpload';
import { useLang } from '../../lib/i18n';
import {
PLANS,
PLAN_IDS,
LITE_TIERS,
SKIN_PLAN_IDS,
isSkinPlan,
PLAN_LENGTH,
planName,
BANKS,
fmt,
fmtMMK,
fmtTHB,
planPrice,
planThb,
planMmk,
regularMmk,
trialOfferMmk,
promoActive,
percentOff,
PROMO_ENDS,
type Currency,
} from '../../lib/payments';
import { useThbRate } from '../../lib/fx';
import { applyAffiliateCode, checkAffiliateCode, cleanCode, savedAffiliate } from '../../lib/affiliate';
import { PAYMENT_HOURS, PAYMENT_SPEED } from '../../lib/brand';
import { supabase } from '../../lib/supabase';
import { payCode } from '../../lib/payCode';
import { Copy } from 'lucide-react';

type PremiumModalProps = {
onClose: () => void;
onConfirm: (plan: string, currency: Currency, proofPath: string, promo?: 'trial_offer') => void;
/** the first-month deal right after the free trial ends */
offer?: boolean;
submitting: boolean;
/** Shown only to people who have never used their free trial */
onStartTrial?: () => void;
startingTrial?: boolean;
/** show the Potentia Skin packages instead of Premium */
skin?: boolean;
};

const primaryBtn: React.CSSProperties = { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' };
/** how many days each plan lasts (for the "per day" price) */
const DAYS: Record<string, number> = { '1week': 7, '1month': 30, '6months': 180, '1year': 365, skin_1week: 7, skin_1month: 30, skin_6months: 180 };

export function QrBox({ src }: { src: string }) {
const [missing, setMissing] = useState(false);
return (
<div className="w-full aspect-square bg-white flex items-center justify-center rounded-2xl overflow-hidden">
{missing ? (
<span style={{ color: '#999', fontSize: 12, padding: 16, textAlign: 'center' }}>
QR not found. Add {src.replace('/', '')} to your public folder.
</span>
) : (
// eslint-disable-next-line @next/next/no-img-element
<img key={src} src={src} alt="Payment QR code" className="w-full h-full object-contain" onError={() => setMissing(true)} />
)}
</div>
);
}

export function BankPicker({ value, onChange }: { value: Currency; onChange: (c: Currency) => void }) {
const { t } = useLang();
return (
<div className="grid grid-cols-2 gap-2">
{BANKS.map(b => {
const active = value === b.id;
return (
<button
key={b.id}
type="button"
onClick={() => onChange(b.id)}
className="flex items-center justify-center gap-2 rounded-xl py-3 text-[13px] transition-all"
style={{
background: active ? 'rgb(var(--gold) / 0.12)' : 'rgb(var(--surface) / 0.5)',
border: `1px solid ${active ? 'rgb(var(--gold) / 0.65)' : 'rgb(var(--muted) / 0.2)'}`,
color: active ? 'rgb(var(--gold))' : 'rgb(var(--muted-hover))',
fontWeight: active ? 600 : 400,
}}
>
<span className="text-base">{b.flag}</span> {t(b.label)}
</button>
);
})}
</div>
);
}

export default function PremiumModal({ onClose, onConfirm, submitting, onStartTrial: trialFn, startingTrial, offer: offerIn = false, skin = false }: PremiumModalProps) {
const onStartTrial = skin ? undefined : trialFn;
const offer = skin ? false : offerIn;
const rate = useThbRate();
const { t, lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
// The scan result's "Unlock for 24 hours" button asks for the 24-Hour Pass to be picked already.
const [selectedPlan, setSelectedPlan] = useState(() => {
try {
const want = sessionStorage.getItem('potentia_plan');
sessionStorage.removeItem('potentia_plan');
if (want && PLANS[want] && isSkinPlan(want) === skin) return want;
} catch {
/* ignore */
}
return skin ? 'skin_1month' : '1month';
});
// affiliate code (optional). Pre-filled if they opened an affiliate's link.
const [affCode, setAffCode] = useState(savedAffiliate());
const [affName, setAffName] = useState<string | null>(null);
const [affError, setAffError] = useState('');
const [sending, setSending] = useState(false);
useEffect(() => {
const c = cleanCode(affCode);
setAffError('');
if (c.length < 3) return setAffName(null);
const id = setTimeout(async () => setAffName(await checkAffiliateCode(c)), 400);
return () => clearTimeout(id);
}, [affCode]);

const sendPayment = async () => {
if (!proofPath || sending) return;
const c = cleanCode(affCode);
if (c) {
setSending(true);
const res = await applyAffiliateCode(c);
setSending(false);
if (res === 'invalid') return setAffError(L('That code does not exist. Check it or leave it empty.', 'ဒီကုဒ် မရှိပါ။ ပြန်စစ်ပါ (သို့) အလွတ်ထားပါ။'));
if (res === 'own') return setAffError(L('You cannot use your own code.', 'ကိုယ့်ကုဒ်ကို ကိုယ်တိုင် သုံးလို့ မရပါ။'));
// 'already' = they are linked to someone else already: keep going, nothing changes
}
onConfirm(selectedPlan, currency, proofPath, useOffer ? 'trial_offer' : undefined);
};
const [currency, setCurrency] = useState<Currency>('MMK');
const [step, setStep] = useState<'select' | 'pay'>('select');
const [proofPath, setProofPath] = useState<string | null>(null);
// Count who opens payment, and which plan was showing (Admin -> Stats)
const opened = useRef(false);
useEffect(() => {
if (opened.current) return;
opened.current = true;
track('pay_open', { plan: selectedPlan, offer: !!offer });
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

// Kio-style hero: your latest AI morph ("your best version"), never a plain selfie. No morph yet: the P logo.
const [hero, setHero] = useState<string | null>(null);
const [uid, setUid] = useState<string | null>(null);
const [codeCopied, setCodeCopied] = useState(false);
useEffect(() => {
supabase.auth.getSession().then(({ data }: { data: { session: { user: { id: string } } | null } }) => setUid(data.session?.user.id ?? null));
}, []);
const code = payCode(uid);
useEffect(() => {
if (skin) return; // Skin keeps the logo: no faces there
let alive = true;
lastMorph().then(img => {
if (alive && img) setHero(img);
});
return () => {
alive = false;
};
}, [skin]);

const plan = PLANS[selectedPlan];
const useOffer = offer && selectedPlan === '1month';
const bank = BANKS.find(b => b.id === currency)!;

return (
<div className="fixed inset-0 flex items-stretch md:items-center justify-center z-50" style={{ background: 'rgb(0 0 0 / 0.75)', backdropFilter: 'blur(6px)' }}>
<div
className="w-full md:max-w-sm md:rounded-[36px] relative font-body overflow-y-auto"
style={{
background: 'rgb(var(--bg))',
border: '1px solid rgb(var(--muted) / 0.14)',
paddingBottom: 'max(env(safe-area-inset-bottom), 20px)',
maxHeight: '100dvh',
}}
>
{step === 'select' && (
<div className="p-3 pb-0" style={{ paddingTop: 'max(env(safe-area-inset-top), 12px)' }}>
{/* hero card */}
<div
className="relative rounded-[32px] overflow-hidden"
style={{ height: 'min(46vh, 380px)', background: 'radial-gradient(120% 90% at 50% 20%, rgb(var(--gold) / 0.28), rgb(var(--surface)) 70%)' }}
>
{hero ? (
// eslint-disable-next-line @next/next/no-img-element
<img src={hero} alt="" className="absolute inset-0 w-full h-full object-cover" style={{ filter: 'grayscale(1) contrast(1.08) brightness(0.92)' }} />
) : (
<div className="absolute inset-0 flex items-center justify-center">
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={LOGO_SRC} alt="" className="h-28 w-auto" style={{ filter: 'drop-shadow(0 10px 30px rgb(0 0 0 / 0.55)) drop-shadow(0 0 20px rgb(var(--gold) / 0.25))' }} />
</div>
)}
<div className="absolute inset-0" style={{ background: 'linear-gradient(180deg, rgb(0 0 0 / 0.35) 0%, transparent 30%, transparent 45%, rgb(0 0 0 / 0.78) 100%)' }} />
<button
onClick={onClose}
aria-label="Close"
className="absolute top-4 left-4 w-10 h-10 rounded-full flex items-center justify-center"
style={{ background: 'rgb(0 0 0 / 0.45)', backdropFilter: 'blur(10px)', border: '1px solid rgb(255 255 255 / 0.15)' }}
>
<ChevronLeft className="w-5 h-5 text-white" />
</button>
<div className="absolute left-5 right-5 bottom-5">
<span
className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-medium text-white"
style={{ background: 'rgb(255 255 255 / 0.16)', backdropFilter: 'blur(10px)', border: '1px solid rgb(255 255 255 / 0.2)' }}
>
{skin ? <Sparkles className="w-3 h-3" /> : <Crown className="w-3 h-3" />}
{skin ? 'Potentia Skin' : 'Potentia Premium'}
</span>
<h2 className="mt-2 font-display text-[30px] leading-[1.05] font-semibold text-white">
{skin ? L('Your skin, mapped', 'သင့်အသားအရေ မြေပုံ') : L('Your best version', 'သင့်ရဲ့ အကောင်းဆုံး ပုံစံ')}
<Check className="inline w-5 h-5 ml-1.5 -mt-1 rounded-full p-0.5" style={{ background: 'white', color: 'black' }} />
</h2>
<p className="mt-1 text-[12px] text-white/75 leading-snug">
{skin
? L('Every map, skin age, dark-patch tracker and your routine.', 'မြေပုံအားလုံး၊ အသားအရေ အသက်၊ တင်းကွက် စောင့်ကြည့်ခြင်းနဲ့ သင့် routine။')
: t('Unlimited scans, full measurement tables and all weak-point reports. Choose your plan.')}
</p>
</div>
</div>
</div>
)}

{step === 'pay' && (
<div className="flex items-center justify-between px-5 pb-2" style={{ paddingTop: 'max(env(safe-area-inset-top), 16px)' }}>
<button
onClick={() => setStep('select')}
aria-label={t('Back')}
className="w-10 h-10 rounded-full flex items-center justify-center"
style={{ background: 'rgb(var(--muted) / 0.12)', border: '1px solid rgb(var(--muted) / 0.14)' }}
>
<ChevronLeft className="w-5 h-5 text-[rgb(var(--gold))]" />
</button>
<span className="font-display text-[15px] font-semibold text-[rgb(var(--gold))]">{planName(selectedPlan)}</span>
<button
onClick={onClose}
aria-label="Close"
className="w-10 h-10 rounded-full flex items-center justify-center"
style={{ background: 'rgb(var(--muted) / 0.12)', border: '1px solid rgb(var(--muted) / 0.14)' }}
>
<X className="w-4 h-4 text-[rgb(var(--muted-hover))]" />
</button>
</div>
)}

<div className="px-5 pt-5">
{step === 'select' ? (
<>
{onStartTrial && (
<button
onClick={onStartTrial}
disabled={startingTrial}
className="w-full flex items-center gap-3 rounded-[22px] p-4 mb-4 text-left disabled:opacity-60"
style={{ background: 'linear-gradient(135deg, rgb(var(--gold) / 0.22), rgb(var(--gold) / 0.06))', border: '1px solid rgb(var(--gold) / 0.6)' }}
>
<span className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--gold))' }}>
{startingTrial ? (
<Loader2 className="w-5 h-5 animate-spin" style={{ color: 'rgb(var(--bg))' }} />
) : (
<Gift className="w-5 h-5" style={{ color: 'rgb(var(--bg))' }} />
)}
</span>
<span>
<span className="block text-sm font-semibold text-[rgb(var(--gold))]">{t('Try Premium free for 7 days')}</span>
<span className="block text-[11px] text-[rgb(var(--muted-hover))]">{t('No payment needed. It ends by itself.')}</span>
</span>
</button>
)}
{offer && (
<div
className="rounded-[22px] p-4 mb-4"
style={{ background: 'linear-gradient(135deg, rgb(var(--gold) / 0.25), rgb(var(--gold) / 0.06))', border: '1px solid rgb(var(--gold) / 0.7)' }}
>
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--gold))] uppercase font-bold block mb-1">🎁 {t('Trial offer · 48 hours only')}</span>
<span className="text-sm text-[rgb(var(--muted-hover))]">
{t('Your first month for {price} instead of {old}.', { price: fmtMMK(trialOfferMmk()), old: fmtMMK(planMmk('1month')) })}
</span>
</div>
)}
{promoActive() && !offer && !skin && (
<div
className="rounded-full px-4 py-2.5 mb-4 flex items-center justify-between gap-3"
style={{ background: 'linear-gradient(135deg, rgb(var(--gold) / 0.22), rgb(var(--gold) / 0.05))', border: '1px solid rgb(var(--gold) / 0.6)' }}
>
<span className="text-[11px] tracking-[0.15em] text-[rgb(var(--gold))] uppercase font-bold">🔥 {t('Launch promo')}</span>
<span className="text-[11px] text-[rgb(var(--muted-hover))]">
{t('Until {date}', { date: PROMO_ENDS.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Yangon' }) })}
</span>
</div>
)}
<p className="text-center text-[15px] font-semibold text-[rgb(var(--gold))] mb-4">{L('Select your plan', 'Plan ရွေးပါ')}</p>
<div className="space-y-3.5 mb-6">
{(skin ? SKIN_PLAN_IDS : PLAN_IDS).map(id => {
const active = selectedPlan === id;
const was = regularMmk(id);
const now = offer && id === '1month' ? trialOfferMmk() : planMmk(id);
const off = percentOff(now, was);
const days = DAYS[id];
const best = id === '1year' || id === 'skin_6months';
const tag = off > 0 ? L(`Save ${off}%`, `${off}% သက်သာ`) : best ? L('Best value', 'အတန်ဆုံး') : id === '1day' ? L('Cheapest', 'ဈေးအသက်သာဆုံး') : null;
return (
<div key={id} className="relative pt-2">
{tag && (
<span
className="absolute left-4 top-0 z-10 rounded-full px-2.5 py-0.5 text-[10px] font-bold"
style={active || off > 0 ? { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))' } : { background: 'rgb(var(--muted-hover))', color: 'rgb(var(--bg))' }}
>
{tag}
</span>
)}
<button
onClick={() => {
setSelectedPlan(id);
track('plan_pick', { plan: id });
}}
className="w-full flex items-center gap-3 px-4 py-4 rounded-[22px] transition-all text-left"
style={{
background: active ? 'rgb(var(--gold) / 0.1)' : 'rgb(var(--surface) / 0.6)',
border: `1.5px solid ${active ? 'rgb(var(--gold))' : 'rgb(var(--muted) / 0.16)'}`,
}}
>
<span
className="w-[22px] h-[22px] rounded-full flex items-center justify-center flex-shrink-0"
style={{ border: `2px solid ${active ? 'rgb(var(--gold))' : 'rgb(var(--muted) / 0.45)'}` }}
>
{active && <span className="w-[10px] h-[10px] rounded-full" style={{ background: 'rgb(var(--gold))' }} />}
</span>
<span className="flex-1 min-w-0">
<span className="block text-[16px] font-semibold text-[rgb(var(--gold))] leading-tight">{planName(id)}</span>
<span className="block text-[11px] text-[rgb(var(--muted))]">{L(PLAN_LENGTH[id][0], PLAN_LENGTH[id][1])}</span>
</span>
<span className="text-right flex-shrink-0">
{now < was && <s className="block text-[10px] text-[rgb(var(--muted))] opacity-70">{fmtMMK(was)}</s>}
<span className="block text-[15px] font-bold text-[rgb(var(--gold))] leading-tight">{fmtMMK(now)}</span>
<span className="block text-[10px] text-[rgb(var(--muted))]">
{days ? L(`≈ ${fmtMMK(Math.round(now / days))} / day`, `တစ်ရက် ≈ ${fmtMMK(Math.round(now / days))}`) : fmtTHB(planThb(now, rate))}
</span>
</span>
</button>
{active && (
<p className="px-4 pt-2 text-[11px] text-[rgb(var(--muted-hover))] leading-relaxed">
{isSkinPlan(id)
? id === 'skin_report'
? L('One full skin report: all maps, skin age and your skin in 10 years.', 'အသားအရေ report တစ်ခု အပြည့်အစုံ: မြေပုံအားလုံး၊ အသားအရေ အသက်နဲ့ ၁၀ နှစ်နောက် သင့်အသားအရေ။')
: L('Unlimited skin scans, all maps, skin age, dark-patch tracker, Glow Challenge, your routine, 10-year preview.', 'Skin scan အကန့်အသတ်မရှိ၊ မြေပုံအားလုံး၊ အသားအရေ အသက်၊ တင်းကွက် စောင့်ကြည့်ခြင်း၊ Glow Challenge၊ routine၊ ၁၀ နှစ် preview။')
: LITE_TIERS.includes(id)
? L(
'A taste: unlimited scans, all weak points, skin results, potential score. No plan, no progress photos, no AI morph.',
'အစမ်း: scan အကန့်အသတ်မရှိ၊ အားနည်းချက်အားလုံး၊ အသားအရေ ရလဒ်၊ potential အမှတ်။ Plan၊ တိုးတက်မှု ဓာတ်ပုံနဲ့ AI morph မပါပါ။'
)
: id === '1year'
? L(
'Everything in Gold, plus 20 AI morphs a day, a 💎 Platinum badge on Rankings & Friends, and always first in line when we check payments. Lowest price per day.',
'Gold ထဲက အားလုံး + တစ်ရက် AI morph ၂၀ ကြိမ်၊ Rankings နဲ့ Friends မှာ 💎 Platinum badge၊ ငွေပေးချေမှု အမြဲ အရင်ဆုံး စစ်ပေး။ တစ်ရက်စာ ဈေးအသက်သာဆုံး။'
)
: id === '6months'
? L(
'Everything in Silver, plus 10 AI morphs a day, a 👑 Gold badge on Rankings & Friends, and priority payment checks.',
'Silver ထဲက အားလုံး + တစ်ရက် AI morph ၁၀ ကြိမ်၊ Rankings နဲ့ Friends မှာ 👑 Gold badge၊ ငွေပေးချေမှု ဦးစားပေး စစ်ပေး။'
)
: L(
'Everything: your full plan, what to do for your skin, all measurements, progress photos, AI morph 5 a day.',
'အားလုံးပါ: plan အပြည့်အစုံ၊ အသားအရေအတွက် လုပ်ရမယ့်အရာ၊ တိုင်းတာချက်အားလုံး၊ တိုးတက်မှု ဓာတ်ပုံများ၊ တစ်ရက် AI morph ၅ ကြိမ်။'
)}
</p>
)}
</div>
);
})}
</div>
{!skin && (
<div className="mb-6 rounded-[22px] overflow-hidden" style={{ border: '1px solid rgb(var(--muted) / 0.16)' }}>
<div className="grid grid-cols-4 text-center text-[11px] font-semibold py-2.5" style={{ background: 'rgb(var(--muted) / 0.08)' }}>
<span />
<span className="text-[rgb(var(--muted-hover))]">Silver</span>
<span style={{ color: '#E8B93A' }}>Gold</span>
<span style={{ color: '#C9D4DE' }}>Platinum</span>
</div>
{(
[
[L('AI morphs / day', 'တစ်ရက် AI morph'), '5', '10', '20'],
[L('Badge', 'Badge'), '–', '👑', '💎'],
[L('Payment check', 'ငွေ စစ်ချိန်'), L('Normal', 'ပုံမှန်'), L('Priority', 'ဦးစားပေး'), L('First', 'အရင်ဆုံး')],
] as const
).map(([k, ...v]) => (
<div key={k} className="grid grid-cols-4 text-center text-[12px] py-2.5" style={{ borderTop: '1px solid rgb(var(--muted) / 0.1)' }}>
<span className="text-left pl-3 text-[11px] text-[rgb(var(--muted))]">{k}</span>
{v.map((x, i) => (
<span key={i} className="text-[rgb(var(--gold))] font-medium">
{x}
</span>
))}
</div>
))}
</div>
)}
<button
onClick={() => {
track('pay_step', { plan: selectedPlan, currency });
setStep('pay');
}}
className="w-full font-semibold py-4 rounded-full text-[15px]"
style={{ ...primaryBtn, boxShadow: '0 10px 28px rgb(var(--gold) / 0.35)' }}
>
{t('Continue')}
</button>
<p className="flex items-center justify-center gap-1.5 text-center text-[12px] text-[rgb(var(--muted-hover))] mt-3">
<ShieldCheck className="w-3.5 h-3.5" /> {L('Pay with your bank app QR · no card needed', 'ဘဏ် app QR နဲ့ ပေးချေ · ကတ် မလို')}
</p>
<p className="text-center text-[11px] text-[rgb(var(--muted))] mt-1.5 mb-2">
<a href="/terms" target="_blank" className="underline underline-offset-2">
{t('Terms of Use')}
</a>
</p>
</>
) : (
<>
<span className="text-[11px] text-[rgb(var(--muted))] block mb-2">{t('Which bank will you pay from?')}</span>
<div className="mb-4">
<BankPicker value={currency} onChange={setCurrency} />
</div>

<p className="text-sm text-[rgb(var(--muted-hover))] mb-4 leading-relaxed">
{t('Scan with your banking app to pay for the {plan} plan. Once done, tap "I\'ve Sent Payment" below.', { plan: planName(selectedPlan) })}
</p>

<div className="mb-4">
<QrBox src={bank.qr} />
</div>

<p className="text-center text-xs text-[rgb(var(--muted))] mb-5">
{t('Amount')}:{' '}
<span className="text-[rgb(var(--gold))] font-semibold text-sm">{fmt(planPrice(selectedPlan, currency, rate, useOffer), currency)}</span>
</p>

{code && (
<div className="mb-5 rounded-[22px] p-4 text-center" style={{ background: 'rgb(var(--gold) / 0.1)', border: '1px dashed rgb(var(--gold) / 0.6)' }}>
<p className="text-[12px] text-[rgb(var(--muted-hover))]">
{L('Write this code in the transfer note', 'ငွေလွှဲ မှတ်ချက် (note) ထဲမှာ ဒီကုဒ် ရေးပါ')}
</p>
<button
onClick={() => {
navigator.clipboard?.writeText(code).then(() => {
setCodeCopied(true);
setTimeout(() => setCodeCopied(false), 1800);
});
}}
className="mt-2 inline-flex items-center gap-2 rounded-full px-4 py-2 font-display text-[22px] font-bold tracking-[0.12em] text-[rgb(var(--gold))]"
style={{ background: 'rgb(var(--bg) / 0.5)' }}
>
{code}
{codeCopied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4 opacity-70" />}
</button>
<p className="text-[11px] text-[rgb(var(--muted))] mt-2">
{L('So we can find your payment fast. It’s the same code every time.', 'သင့်ငွေလွှဲကို မြန်မြန် ရှာနိုင်ဖို့ပါ။ အမြဲ ဒီကုဒ်ပဲ။')}
</p>
</div>
)}

<div className="mb-5">
<ProofUpload
onChange={p => {
setProofPath(p);
if (p) track('proof_uploaded', { plan: selectedPlan, currency });
}}
/>
</div>

<div className="mb-5">
<label className="text-[11px] text-[rgb(var(--muted))] block mb-1.5">{L('Affiliate code (optional)', 'Affiliate ကုဒ် (မထည့်လည်းရ)')}</label>
<input
value={affCode}
onChange={e => setAffCode(cleanCode(e.target.value))}
placeholder="HTOO"
autoCapitalize="characters"
autoCorrect="off"
spellCheck={false}
className="w-full rounded-full px-5 py-3 bg-transparent text-[rgb(var(--gold))] tracking-[0.15em] focus:outline-none"
style={{ border: '1px solid rgb(var(--muted) / 0.25)', fontSize: 16 }}
/>
{affName && !affError && (
<p className="text-[11px] text-[rgb(var(--gold))] mt-1.5 flex items-center gap-1">
<Check className="w-3.5 h-3.5" /> {L(`Code from ${affName}`, `${affName} ၏ ကုဒ်`)}
</p>
)}
{affError && <p className="text-[11px] mt-1.5" style={{ color: 'rgb(var(--err))' }}>{affError}</p>}
</div>

<button
onClick={sendPayment}
disabled={submitting || sending || !proofPath}
className="w-full flex items-center justify-center gap-2 disabled:opacity-50 font-semibold py-4 rounded-full text-[15px]"
style={{ ...primaryBtn, boxShadow: '0 10px 28px rgb(var(--gold) / 0.3)' }}
>
{submitting || sending ? <Loader2 className="w-4 h-4 animate-spin" /> : t("I've Sent Payment")}
</button>
<p className="text-center text-[11px] text-[rgb(var(--gold))] mt-3">
⚡ {L(
`Usually confirmed ${PAYMENT_SPEED.en} (${PAYMENT_HOURS.en}).`,
`ပုံမှန်အားဖြင့် ${PAYMENT_SPEED.my} အတည်ပြုပေးပါတယ် (${PAYMENT_HOURS.my})။`
)}
</p>
<p className="text-center text-[11px] text-[rgb(var(--muted))] mt-2">
{t('By paying you agree to our')}{' '}
<a href="/terms" target="_blank" className="underline underline-offset-2">
{t('Terms of Use')}
</a>
</p>

</>
)}
</div>
</div>
</div>
);
}

