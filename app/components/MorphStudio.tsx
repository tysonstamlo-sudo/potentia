'use client';

// app/components/MorphStudio.tsx — the Morph tab: "your best version" from your last scan photo,
// a new selfie, or a photo from your gallery. Silver, Gold and Platinum make the morph; others see the locked preview.

import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../lib/i18n';
import { lastPhoto } from '../../lib/gallery';
import MorphCard from './MorphCard';
import { Camera, ImagePlus, History, Wand2 } from 'lucide-react';

const cardStyle: React.CSSProperties = {
background: 'rgb(var(--surface) / 0.5)',
border: '1px solid rgb(var(--muted) / 0.14)',
backdropFilter: 'blur(10px)',
};

/** Read a picked file as a data URL, shrunk so it never overloads the phone (max 1400 px). */
function readPhoto(file: File): Promise<string> {
return new Promise((resolve, reject) => {
const url = URL.createObjectURL(file);
const img = new Image();
img.onload = () => {
const scale = Math.min(1, 1400 / Math.max(img.width, img.height));
const c = document.createElement('canvas');
c.width = Math.round(img.width * scale);
c.height = Math.round(img.height * scale);
c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
URL.revokeObjectURL(url);
resolve(c.toDataURL('image/jpeg', 0.9));
};
img.onerror = () => {
URL.revokeObjectURL(url);
reject(new Error('Could not read the photo'));
};
img.src = url;
});
}

export default function MorphStudio({ canMorph, onTrial, onGoPremium }: { canMorph: boolean; onTrial: boolean; onGoPremium: () => void }) {
const { lang } = useLang();
const L = (en: string, my: string) => (lang === 'my' ? my : en);
const [gender, setGender] = useState<'male' | 'female'>('male');
const [lastScan, setLastScan] = useState<string | null>(null);
const [photo, setPhoto] = useState<string | null>(null);
const [error, setError] = useState('');
const selfieRef = useRef<HTMLInputElement | null>(null);
const galleryRef = useRef<HTMLInputElement | null>(null);

useEffect(() => {
let alive = true;
lastPhoto().then(p => {
if (!alive || !p) return;
setLastScan(p.face);
setPhoto(cur => cur ?? p.face);
});
supabase.auth.getSession().then(async ({ data: { session } }: { data: { session: { user: { id: string } } | null } }) => {
if (!session) return;
const { data } = await supabase.from('profiles').select('gender').eq('id', session.user.id).single();
if (alive && (data?.gender === 'male' || data?.gender === 'female')) setGender(data.gender);
});
return () => {
alive = false;
};
}, []);

const pick = async (file: File | undefined) => {
if (!file) return;
setError('');
try {
setPhoto(await readPhoto(file));
} catch {
setError(L('That photo could not be opened. Try another one.', 'ဒီဓာတ်ပုံကို ဖွင့်လို့ မရပါ။ တခြားတစ်ပုံ စမ်းပါ။'));
}
};

const source = (active: boolean): React.CSSProperties => ({
background: active ? 'rgb(var(--gold) / 0.14)' : 'rgb(var(--surface) / 0.5)',
border: `1px solid ${active ? 'rgb(var(--gold) / 0.6)' : 'rgb(var(--muted) / 0.18)'}`,
color: active ? 'rgb(var(--gold))' : 'rgb(var(--muted-hover))',
});

return (
<div className="space-y-5 font-body max-w-xl mx-auto">
<style>{`@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@600;700&display=swap');`}</style>
{/* editorial masthead */}
<div className="text-center pt-1">
<p className="text-[10px] tracking-[0.28em] uppercase font-semibold text-[rgb(var(--muted))] flex items-center justify-center gap-1.5">
<Wand2 className="w-3 h-3" /> {L('AI morph', 'AI morph')}
</p>
<h2 className="text-[42px] leading-[1.02] mt-2 text-[rgb(var(--gold))]" style={{ fontFamily: "'Cormorant Garamond', 'Times New Roman', Georgia, serif", fontWeight: 600 }}>
{L('Your best version', 'သင့်အကောင်းဆုံးပုံစံ')}
</h2>
<p className="text-[13px] text-[rgb(var(--muted-hover))] mt-2 leading-relaxed max-w-xs mx-auto">
{L('Leaner face, sharper jaw, better eyes and brows, clear skin. Still you.', 'မျက်နှာ ပိုသွယ်၊ မေးရိုး ပိုထက်၊ မျက်လုံးနဲ့ မျက်ခုံး ပိုကောင်း၊ အသားအရေ ကြည်။ သင်ကိုယ်တိုင်ပါပဲ။')}
</p>
</div>

{/* photo source: round buttons (like the Her Fashion side rail) */}
<div className="flex items-start justify-center gap-6">
{(
[
['last', History, L('Last scan', 'နောက်ဆုံး scan'), () => lastScan && setPhoto(lastScan), !lastScan, !!lastScan && photo === lastScan],
['selfie', Camera, L('Selfie', 'Selfie'), () => selfieRef.current?.click(), false, false],
['upload', ImagePlus, L('Upload', 'Upload'), () => galleryRef.current?.click(), false, false],
] as const
).map(([k, Icon, label, onClick, disabled, active]) => (
<button key={k} type="button" disabled={disabled} onClick={onClick} className="flex flex-col items-center gap-1.5 disabled:opacity-40">
<span
className="w-14 h-14 rounded-full flex items-center justify-center"
style={
active
? { background: 'rgb(var(--gold))', color: 'rgb(var(--bg))', boxShadow: '0 6px 20px rgb(var(--gold) / 0.4)' }
: { background: 'rgb(var(--surface) / 0.6)', border: '1px solid rgb(var(--muted) / 0.18)', color: 'rgb(var(--muted-hover))' }
}
>
<Icon className="w-5 h-5" />
</span>
<span className="text-[11px] text-[rgb(var(--muted-hover))]">{label}</span>
</button>
))}
</div>
<input ref={selfieRef} type="file" accept="image/*" capture="user" className="hidden" onChange={e => pick(e.target.files?.[0])} />
<input ref={galleryRef} type="file" accept="image/*" className="hidden" onChange={e => pick(e.target.files?.[0])} />
<p className="text-[11px] text-[rgb(var(--muted))] text-center leading-relaxed -mt-1">
{L('Best results: face the camera, neutral face, even light, hair off your forehead.', 'အကောင်းဆုံးအတွက်: ကင်မရာကို တည့်တည့်ကြည့်၊ အလင်းညီညီ၊ ဆံပင် နဖူးပေါ် မကျစေနဲ့။')}
</p>
{error && (
<p className="text-xs text-center" style={{ color: 'rgb(var(--err))' }}>
{error}
</p>
)}

{photo ? (
<MorphCard key={photo.slice(-64)} photo={photo} gender={gender} canMorph={canMorph} onTrial={onTrial} onGoPremium={onGoPremium} />
) : (
<div className="rounded-[28px] p-8 text-center text-sm text-[rgb(var(--muted-hover))]" style={cardStyle}>
{L('Take a selfie or upload a photo to start.', 'စတင်ဖို့ selfie ရိုက်ပါ (သို့) ဓာတ်ပုံ upload လုပ်ပါ။')}
</div>
)}
</div>
);
}

