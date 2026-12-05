'use client';

// app/components/ScanPicks.tsx — "Picked for your face": Shop products matched to what the scan found.
// Used on the scan result (pass skin + ai) and at the top of the Shop (uses your last scan).

import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../lib/i18n';
import { fmtMMK } from '../../lib/payments';
import { concernsFromScan, picksFor, concernLabel } from '../../lib/recommend';
import { ProductImage, cardStyle, type Product } from './shopShared';
import { Sparkles } from 'lucide-react';
import { track } from '../../lib/track';

// loaded only when someone taps a product
const ProductSheet = lazy(() => import('./Marketplace').then(m => ({ default: m.ProductSheet })));

type Scan = { skin?: unknown; ai?: unknown };

export default function ScanPicks({
scan,
products: given,
onOpen,
avoid,
skin = false,
row = false,
}: {
/** the scan to use. Leave out to use the person's last saved scan. */
scan?: Scan;
/** products already loaded by the parent (the Shop). Leave out to load them here. */
products?: Product[];
/** the Shop opens the product itself. Leave out and this card opens it. */
onOpen?: (p: Product) => void;
/** words that rule a product out (mom mode passes MOM_AVOID) */
avoid?: string[];
/** on Potentia Skin: says "skin" instead of "face" */
skin?: boolean;
/** editorial "Recommended for you" strip (Potentia Skin) */
row?: boolean;
}) {
const { lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
const [loaded, setLoaded] = useState<Product[]>([]);
const [last, setLast] = useState<Scan | null>(null);
const [uid, setUid] = useState<string | null>(null);
const [open, setOpen] = useState<Product | null>(null);

useEffect(() => {
let alive = true;
(async () => {
const {
data: { session },
} = await supabase.auth.getSession();
if (!alive) return;
setUid(session?.user.id ?? null);
if (!given) {
const { data } = await supabase
.from('products')
.select('*')
.eq('active', true)
.eq('hidden_by_admin', false)
.order('created_at', { ascending: false })
.limit(200);
if (alive) setLoaded((data as Product[]) ?? []);
}
if (!scan && session) {
const { data } = await supabase
.from('scans')
.select('skin, ai')
.eq('user_id', session.user.id)
.order('created_at', { ascending: false })
.limit(1)
.maybeSingle();
if (alive) setLast((data as Scan | null) ?? null);
}
})();
return () => {
alive = false;
};
// eslint-disable-next-line react-hooks/exhaustive-deps
}, []);

const src = scan ?? last;
const products = given ?? loaded;
const picks = useMemo(() => {
if (!src) return [];
const concerns = concernsFromScan(src.skin as Parameters<typeof concernsFromScan>[0], src.ai as Parameters<typeof concernsFromScan>[1]);
return picksFor(products.filter(p => p.seller_id !== uid), concerns, 2, avoid);
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [src, products, uid, avoid?.length]);

// Count who sees product picks (once per screen)
const where = scan ? 'scan' : 'shop';
useEffect(() => {
if (picks.length) track('picks_seen', { where, n: picks.reduce((a, g) => a + g.products.length, 0) });
// eslint-disable-next-line react-hooks/exhaustive-deps
}, [picks.length > 0]);

if (!picks.length) return null;

if (row) {
const seen = new Set<string>();
const items = picks.flatMap(g => g.products.map(p => ({ p, concern: g.concern }))).filter(x => (seen.has(x.p.id) ? false : (seen.add(x.p.id), true)));
return (
<div className="rounded-[24px] p-5" style={{ background: 'rgb(var(--surface))', border: '1px solid rgb(var(--muted) / 0.12)', boxShadow: '0 1px 2px rgb(0 0 0 / 0.04), 0 10px 28px rgb(0 0 0 / 0.05)' }}>
<p className="flex items-center gap-2 text-[15px] font-semibold" style={{ color: 'rgb(var(--ink, var(--gold)))' }}>
<Sparkles className="w-4 h-4" /> {L('Recommended for you', 'သင့်အတွက် အကြံပြု')}
</p>
{avoid?.length ? <p className="text-[11px] text-[rgb(var(--muted))] mt-1">{L('Pregnancy-unsafe ingredients left out.', 'ကိုယ်ဝန်ဆောင်အတွက် မသင့်တာတွေ ဖယ်ထားပါတယ်။')}</p> : null}
<div className="flex gap-3 overflow-x-auto mt-3 -mx-1 px-1 pb-1" style={{ scrollbarWidth: 'none' }}>
{items.map(({ p, concern }) => (
<button
key={p.id}
onClick={() => {
track('pick_open', { where, concern });
if (onOpen) onOpen(p);
else setOpen(p);
}}
className="flex-shrink-0 w-[120px] text-left"
>
<div className="w-[120px] h-[140px] rounded-[16px] overflow-hidden" style={{ background: 'rgb(var(--muted) / 0.08)' }}>
<ProductImage src={p.image_url} alt={p.name} className="w-full h-full" />
</div>
<p className="mt-2 text-[9px] font-semibold uppercase tracking-[0.14em] truncate" style={{ color: 'rgb(var(--ink, var(--gold)))' }}>
{p.shop_name}
</p>
<p className="text-[11px] text-[rgb(var(--muted))] leading-snug line-clamp-2">{p.name}</p>
<p className="text-[12px] font-medium mt-0.5" style={{ color: 'rgb(var(--ink, var(--gold)))' }}>{fmtMMK(p.price_mmk)}</p>
</button>
))}
</div>
<p className="text-[10px] text-[rgb(var(--muted))] mt-3">{L('Sold by independent sellers. Suggestions only, not medical advice.', 'သီးခြား ရောင်းသူများ ရောင်းချပါတယ်။ အကြံပြုချက်သာ ဖြစ်ပါတယ်။')}</p>
{open && (
<Suspense fallback={null}>
<ProductSheet product={open} isMine={false} onClose={() => setOpen(null)} onOrdered={() => {}} />
</Suspense>
)}
</div>
);
}

return (
<div className="p-5 rounded-2xl" style={{ ...cardStyle, border: '1px solid rgb(var(--gold) / 0.3)' }}>
<div className="flex items-center gap-2 mb-1">
<Sparkles className="w-3.5 h-3.5 text-[rgb(var(--gold))]" />
<span className="text-[10px] tracking-[0.2em] text-[rgb(var(--muted))] uppercase">{skin ? L('Picked for your skin', 'သင့်အသားအရေအတွက် ရွေးထားသည်') : L('Picked for your face', 'သင့်မျက်နှာအတွက် ရွေးထားသည်')}</span>
</div>
<p className="text-xs text-[rgb(var(--muted-hover))] leading-relaxed mb-4">
{avoid?.length
? L('Based on your scan. Pregnancy-unsafe ingredients left out.', 'သင့် scan ရလဒ်အရ။ ကိုယ်ဝန်ဆောင်/နို့တိုက်မိခင်အတွက် မသင့်တဲ့ ပါဝင်ပစ္စည်းများ ဖယ်ထားပါတယ်။')
: L('Based on your scan, these can help most.', 'သင့် scan ရလဒ်အရ ဒါတွေက အကူညီဆုံး ဖြစ်နိုင်ပါတယ်။')}
</p>

<div className="space-y-4">
{picks.map(g => (
<div key={g.concern}>
<p className="text-[12px] font-medium text-[rgb(var(--gold))] mb-2">
{L('For', 'အတွက်')}: {concernLabel(g.concern, lang)}
</p>
<div className="space-y-2">
{g.products.map(p => (
<button
key={p.id}
onClick={() => {
track('pick_open', { where, concern: g.concern });
if (onOpen) onOpen(p);
else setOpen(p);
}}
className="w-full flex items-center gap-3 rounded-xl p-2 text-left"
style={{ background: 'rgb(var(--muted) / 0.08)' }}
>
<div className="w-14 h-14 rounded-lg overflow-hidden flex-shrink-0">
<ProductImage src={p.image_url} alt={p.name} className="w-full h-full" />
</div>
<div className="min-w-0 flex-1">
<p className="text-[13px] text-[rgb(var(--muted-hover))] leading-snug line-clamp-2">{p.name}</p>
<p className="text-[10px] text-[rgb(var(--muted))] truncate">{p.shop_name}</p>
</div>
<div className="text-right flex-shrink-0">
<p className="font-display text-sm font-semibold text-[rgb(var(--gold))]">{fmtMMK(p.price_mmk)}</p>
<p className="text-[10px] text-[rgb(var(--gold))]">{L('View', 'ကြည့်ရန်')} →</p>
</div>
</button>
))}
</div>
</div>
))}
</div>

<p className="text-[10px] text-[rgb(var(--muted))] mt-4 leading-relaxed">
{L(
'Sold by independent sellers. Suggestions only, not medical advice.',
'သီးခြား ရောင်းသူများက ရောင်းချပါတယ်။ အကြံပြုချက်သာ ဖြစ်ပြီး ဆေးဘက်ဆိုင်ရာ အကြံဉာဏ် မဟုတ်ပါ။'
)}
</p>

{open && (
<Suspense fallback={null}>
<ProductSheet product={open} isMine={false} onClose={() => setOpen(null)} onOrdered={() => {}} />
</Suspense>
)}
</div>
);
}

