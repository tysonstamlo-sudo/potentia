// app/api/push/alert/route.ts — sends the right notification when something happens:
// new premium payment -> you (admin) · new order -> the seller (or you, for old orders) ·
// seller confirms / refuses payment -> buyer · order shipped -> buyer · seller approved -> seller ·
// seller paid their monthly bill -> you · you opened a friend's progress -> "X checked you" ·
// your new scan passed a friend's score -> "X passed you".
// The server checks the database itself, so nobody can use this to spam people.

import { adminDb, sendTo, ADMIN_USER_ID, type Sub, type Message } from '../../../../lib/pushServer';
import { PLANS, fmt, type Currency } from '../../../../lib/payments';

export const dynamic = 'force-dynamic';

async function pushUser(userId: string, msg: Message) {
const db = adminDb();
const { data } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth').eq('user_id', userId);
let sent = 0;
for (const sub of (data ?? []) as Sub[]) if (await sendTo(sub, msg)) sent++;
return sent;
}

const recent = (iso: string) => Date.now() - new Date(iso).getTime() < 30 * 60 * 1000;

type Order = {
id: string;
buyer_id: string;
seller_id: string;
product_name: string;
qty: number;
total_mmk: number;
currency: Currency;
amount_due: number;
status: string;
created_at: string;
paid_at: string | null;
shipped_at: string | null;
pay_to: string | null;
cancel_reason: string | null;
};

export async function POST(req: Request) {
const token = req.headers.get('authorization')?.replace('Bearer ', '');
if (!token) return new Response('Unauthorized', { status: 401 });

const db = adminDb();
const { data: who } = await db.auth.getUser(token);
const me = who?.user?.id;
if (!me) return new Response('Unauthorized', { status: 401 });

const { event, id } = (await req.json().catch(() => ({}))) as { event?: string; id?: string };
if (!event || !id) return Response.json({ error: 'event and id required' }, { status: 400 });

try {
if (event === 'premium_request') {
const { data: r } = await db
.from('premium_requests')
.select('user_id, plan, status, currency, created_at, amount_paid, promo')
.eq('id', id)
.single();
if (!r || r.user_id !== me || r.status !== 'pending' || !recent(r.created_at)) return Response.json({ sent: 0 });
const { data: p } = await db.from('profiles').select('username').eq('id', me).single();
const plan = PLANS[r.plan] ?? PLANS['1month'];
const cur = (r.currency as Currency) ?? 'MMK';
const amount = Number(r.amount_paid ?? 0);
const sent = await pushUser(ADMIN_USER_ID, {
title: `💳 ${fmt(amount, cur)} · ${p?.username ?? 'New payment'}`,
body: `${plan.label}${r.promo === 'trial_offer' ? ' (trial offer)' : ''} · ${cur === 'THB' ? '🇹🇭 Thai' : '🇲🇲 Myanmar'} bank. Tap to check the screenshot and approve in one tap.`,
url: `/admin?approve=${id}`, // opens the one-tap approve screen for this payment
});
return Response.json({ sent });
}

if (event === 'premium_approved' || event === 'premium_rejected') {
if (me !== ADMIN_USER_ID) return new Response('Forbidden', { status: 403 });
const { data: r } = await db.from('premium_requests').select('user_id, plan, status, reject_reason').eq('id', id).single();
if (!r) return Response.json({ sent: 0 });
if (event === 'premium_approved' && r.status === 'approved') {
const skin = String(r.plan).startsWith('skin_');
const sent = await pushUser(
r.user_id,
skin
? {
title: 'Potentia Skin is on ✨',
body: 'Your payment is confirmed. Open Scan → Skin to see your skin maps.\nငွေလက်ခံရရှိပါပြီ။ Scan → Skin မှာ သင့်အသားအရေ မြေပုံကို ကြည့်ပါ။',
url: '/?tab=scan&mode=skin',
}
: {
title: 'Premium is on 👑',
body: 'Your payment is confirmed. Everything is unlocked.\nငွေလက်ခံရရှိပါပြီ။ Premium ဖွင့်ပေးလိုက်ပါပြီ။',
url: '/',
}
);
return Response.json({ sent });
}
if (event === 'premium_rejected' && r.status === 'rejected') {
const reason = r.reject_reason || 'Payment not found';
const sent = await pushUser(r.user_id, {
title: 'Payment not accepted',
body: `${reason}. Open the app to pay again with a real screenshot.\nငွေပေးချေမှုကို လက်မခံနိုင်ပါ။ App ထဲမှာ ပြန်ပေးချေပါ။`,
url: '/',
});
return Response.json({ sent });
}
return Response.json({ sent: 0 });
}

if (event === 'affiliate_applied' || event === 'affiliate_approved' || event === 'affiliate_rejected') {
const { data: ap } = await db
.from('affiliate_applications')
.select('user_id, name, platform, followers, status, wanted_code, reject_reason, created_at')
.eq('id', id)
.single();
if (!ap) return Response.json({ sent: 0 });
if (event === 'affiliate_applied') {
if (ap.user_id !== me || ap.status !== 'pending' || !recent(ap.created_at)) return Response.json({ sent: 0 });
const sent = await pushUser(ADMIN_USER_ID, {
title: '🤝 New affiliate application',
body: `${ap.name}${ap.platform ? ` · ${ap.platform}` : ''}${ap.followers ? ` · ${ap.followers} followers` : ''}. Review it in Admin → Revenue.`,
url: '/admin',
});
return Response.json({ sent });
}
if (me !== ADMIN_USER_ID) return new Response('Forbidden', { status: 403 });
if (event === 'affiliate_approved' && ap.status === 'approved') {
const sent = await pushUser(ap.user_id, {
title: "You're a Potentia affiliate 🎉",
body: `Your code is ${ap.wanted_code}. Open Settings to share your link and see your earnings.\nAffiliate အဖြစ် လက်ခံပါပြီ။ Settings ထဲမှာ သင့်ကုဒ်နဲ့ ဝင်ငွေကို ကြည့်ပါ။`,
url: '/',
});
return Response.json({ sent });
}
if (event === 'affiliate_rejected' && ap.status === 'rejected') {
const sent = await pushUser(ap.user_id, {
title: 'Affiliate application',
body: `Not approved this time${ap.reject_reason ? `: ${ap.reject_reason}` : '.'} You can apply again later.\nဒီတစ်ကြိမ် လက်မခံနိုင်ပါ။ နောက်မှ ပြန်လျှောက်နိုင်ပါတယ်။`,
url: '/',
});
return Response.json({ sent });
}
return Response.json({ sent: 0 });
}

if (event === 'seller_approved') {
if (me !== ADMIN_USER_ID) return new Response('Forbidden', { status: 403 });
const { data: a } = await db.from('seller_applications').select('user_id, status').eq('id', id).single();
if (!a || a.status !== 'approved') return Response.json({ sent: 0 });
const sent = await pushUser(a.user_id, {
title: "You're approved to sell 🎉",
body: 'Open the Shop tab and add your first product.\nရောင်းချခွင့် ရပါပြီ။ Shop ထဲမှာ ပစ္စည်း စတင်ထည့်ပါ။',
url: '/?tab=marketplace',
});
return Response.json({ sent });
}

if (event === 'bill_paid') {
const { data: b } = await db.from('seller_bills').select('seller_id, shop_name, status, commission_mmk, month').eq('id', id).single();
if (!b || b.seller_id !== me || b.status !== 'pending') return Response.json({ sent: 0 });
const sent = await pushUser(ADMIN_USER_ID, {
title: '🧾 Seller paid their bill',
body: `${b.shop_name || 'A seller'} sent ${Number(b.commission_mmk).toLocaleString('en-US')} MMK for ${String(b.month).slice(0, 7)}. Check your bank, then approve in Sellers.`,
url: '/admin',
});
return Response.json({ sent });
}

// a friend opened your progress page (at most one alert per friend per day)
if (event === 'friend_viewed') {
const day = new Date(Date.now() + 6.5 * 3600 * 1000).toISOString().slice(0, 10); // Myanmar date
const { data: v } = await db
.from('profile_views')
.update({ notified: true })
.eq('viewer', me)
.eq('viewed', id)
.eq('day', day)
.eq('notified', false)
.select('viewed')
.maybeSingle();
if (!v) return Response.json({ sent: 0 }); // already told today, or no real view
const [{ data: them }, { data: mine }] = await Promise.all([
db.from('profiles').select('friend_alerts').eq('id', id).single(),
db.from('profiles').select('username').eq('id', me).single(),
]);
if (!them || them.friend_alerts === false) return Response.json({ sent: 0 });
const name = mine?.username || 'A friend';
const sent = await pushUser(id, {
title: `${name} checked your progress 👀`,
body: `See how you compare.
${name} က သင့် progress ကို ကြည့်သွားပါတယ်။`,
url: '/?tab=friends',
});
return Response.json({ sent });
}

// you just scanned: did you pass any friend's score?
if (event === 'scan_done') {
const { data: last } = await db
.from('scans')
.select('created_at, source')
.eq('user_id', me)
.order('created_at', { ascending: false })
.limit(1)
.maybeSingle();
if (!last || last.source === 'upload' || !recent(last.created_at)) return Response.json({ sent: 0 });
const { data: meRow } = await db.from('profiles').select('username, show_score_to_friends').eq('id', me).single();
if (!meRow || meRow.show_score_to_friends === false) return Response.json({ sent: 0 });
const [{ data: before }, { data: after }] = await Promise.all([
db.rpc('steady_score', { p_uid: me, p_before: last.created_at }),
db.rpc('steady_score', { p_uid: me }),
]);
const b = before == null ? null : Number(before);
const a = after == null ? null : Number(after);
if (b == null || a == null || a <= b) return Response.json({ sent: 0 });

const { data: links } = await db
.from('friendships')
.select('requester_id, addressee_id')
.eq('status', 'accepted')
.or(`requester_id.eq.${me},addressee_id.eq.${me}`);
const friendIds = ((links ?? []) as { requester_id: string; addressee_id: string }[]).map(l =>
l.requester_id === me ? l.addressee_id : l.requester_id
);
let sent = 0;
for (const fid of friendIds.slice(0, 200)) {
const [{ data: fs }, { data: fp }] = await Promise.all([
db.rpc('steady_score', { p_uid: fid }),
db.from('profiles').select('friend_alerts').eq('id', fid).single(),
]);
const f = fs == null ? null : Number(fs);
if (f == null || fp?.friend_alerts === false) continue;
if (b <= f && a > f) {
sent += await pushUser(fid, {
title: `${meRow.username || 'A friend'} just passed your score 😤`,
body: `${a.toFixed(1)} vs your ${f.toFixed(1)}. Scan to take it back.
${meRow.username || 'သူငယ်ချင်း'} က သင့်အမှတ်ကို ကျော်သွားပြီ။ Scan ပြန်လုပ်ပြီး ပြန်ယူပါ။`,
url: '/?tab=scan',
});
}
}
return Response.json({ sent });
}

// order events
const { data: o } = await db
.from('orders')
.select('id, buyer_id, seller_id, product_name, qty, total_mmk, currency, amount_due, status, created_at, paid_at, shipped_at, pay_to, cancel_reason')
.eq('id', id)
.single();
const order = o as Order | null;
if (!order) return Response.json({ sent: 0 });

if (event === 'order_placed') {
if (order.buyer_id !== me || order.status !== 'pending' || !recent(order.created_at)) return Response.json({ sent: 0 });
if (order.pay_to === 'seller') {
const sent = await pushUser(order.seller_id, {
title: '🛍️ New order! Check the payment',
body: `${order.qty} × ${order.product_name} · ${fmt(order.amount_due, order.currency)}. Check your bank, then tap "Payment received" in your shop.\nအော်ဒါအသစ် ရပါပြီ။ ဘဏ်မှာ ငွေစစ်ပြီး Shop ထဲမှာ အတည်ပြုပါ။`,
url: '/?tab=marketplace',
});
return Response.json({ sent });
}
const sent = await pushUser(ADMIN_USER_ID, {
title: '🛍️ New shop order',
body: `${order.qty} × ${order.product_name} · ${fmt(order.amount_due, order.currency)}. Check the payment, then confirm.`,
url: '/admin',
});
return Response.json({ sent });
}

if (event === 'order_paid') {
if (me !== ADMIN_USER_ID || order.status !== 'paid') return Response.json({ sent: 0 });
const a = await pushUser(order.seller_id, {
title: '📦 New order to ship',
body: `${order.qty} × ${order.product_name} is paid. Open your shop to see the address.\nငွေချေပြီးပါပြီ။ ပို့ရန် လိပ်စာကို Shop ထဲမှာ ကြည့်ပါ။`,
url: '/?tab=marketplace',
});
const b = await pushUser(order.buyer_id, {
title: 'Payment confirmed ✅',
body: `Your order for ${order.product_name} is confirmed. The seller will ship it soon.\nငွေလက်ခံရရှိပါပြီ။ မကြာခင် ပို့ပေးပါမယ်။`,
url: '/?tab=marketplace',
});
return Response.json({ sent: a + b });
}

if (event === 'order_confirmed') {
if (order.seller_id !== me || order.status !== 'paid') return Response.json({ sent: 0 });
const sent = await pushUser(order.buyer_id, {
title: 'Payment confirmed ✅',
body: `The seller got your payment for ${order.product_name} and will ship it soon.\nရောင်းသူ ငွေလက်ခံရရှိပါပြီ။ မကြာခင် ပို့ပေးပါမယ်။`,
url: '/?tab=marketplace',
});
return Response.json({ sent });
}

if (event === 'order_rejected') {
if (order.seller_id !== me || order.status !== 'cancelled') return Response.json({ sent: 0 });
const sent = await pushUser(order.buyer_id, {
title: 'Order not accepted',
body: `${order.product_name}: ${order.cancel_reason ?? 'Payment not received'}. If you did pay, tap Report in My orders.\nငွေချေခဲ့ပြီးရင် My orders ထဲမှာ Report နှိပ်ပါ။`,
url: '/?tab=marketplace',
});
return Response.json({ sent });
}

if (event === 'order_shipped') {
if (order.seller_id !== me || order.status !== 'shipped') return Response.json({ sent: 0 });
const sent = await pushUser(order.buyer_id, {
title: 'Your order is on the way 🚚',
body: `${order.product_name} has been shipped.\nသင့်ပစ္စည်း ပို့လိုက်ပါပြီ။`,
url: '/?tab=marketplace',
});
return Response.json({ sent });
}

return Response.json({ error: 'Unknown event' }, { status: 400 });
} catch (e) {
console.error('alert failed', e);
return Response.json({ error: (e as Error).message }, { status: 500 });
}
}

