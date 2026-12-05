'use client';

// Floating pill nav (RedotPay + Biorg style). The open tab grows into a pill with its name;
// the others are round icons. Everything uses the app colour, so all 6 colours work.

import React from 'react';
import { LayoutGrid, ScanFace, Wand2, Trophy, Users, ShoppingBag } from 'lucide-react';
import { useLang } from '../../lib/i18n';

export type TabKey = 'dashboard' | 'scan' | 'morph' | 'rankings' | 'friends' | 'marketplace';

type BottomNavProps = {
activeTab: TabKey;
onChange: (tab: TabKey) => void;
};

const TABS: { key: TabKey; en: string; my: string; icon: React.ElementType }[] = [
{ key: 'dashboard', en: 'Home', my: 'ပင်မ', icon: LayoutGrid },
{ key: 'scan', en: 'Scan', my: 'Scan', icon: ScanFace },
{ key: 'morph', en: 'Morph', my: 'Morph', icon: Wand2 },
{ key: 'rankings', en: 'Ranks', my: 'အဆင့်', icon: Trophy },
{ key: 'friends', en: 'Friends', my: 'သူငယ်ချင်း', icon: Users },
{ key: 'marketplace', en: 'Shop', my: 'ဆိုင်', icon: ShoppingBag },
];

export default function BottomNav({ activeTab, onChange }: BottomNavProps) {
const { lang } = useLang();
return (
<nav
className="fixed left-0 right-0 z-30 md:hidden px-3 pointer-events-none"
style={{ bottom: 'max(env(safe-area-inset-bottom), 10px)' }}
aria-label="Main"
>
<div
className="pointer-events-auto mx-auto max-w-md flex items-center justify-between gap-1 rounded-full p-1.5"
style={{
background: 'rgb(var(--surface) / 0.82)',
border: '1px solid rgb(var(--muted) / 0.16)',
backdropFilter: 'blur(22px) saturate(1.4)',
WebkitBackdropFilter: 'blur(22px) saturate(1.4)',
boxShadow: '0 10px 30px rgb(0 0 0 / 0.35), inset 0 1px 0 rgb(255 255 255 / 0.05)',
}}
>
{TABS.map(({ key, en, my, icon: Icon }) => {
const active = activeTab === key;
const label = lang === 'my' ? my : en;
return (
<button
key={key}
onClick={() => onChange(key)}
aria-label={label}
aria-current={active ? 'page' : undefined}
className="flex items-center justify-center gap-1.5 h-11 rounded-full transition-all duration-300 ease-out"
style={{
flex: active ? '1 1 auto' : '0 0 44px',
minWidth: 44,
padding: active ? '0 14px' : 0,
background: active ? 'rgb(var(--gold))' : 'transparent',
boxShadow: active ? '0 0 18px rgb(var(--gold) / 0.45)' : 'none',
}}
>
<Icon
className="w-[19px] h-[19px] flex-shrink-0 transition-colors"
strokeWidth={active ? 2.2 : 1.8}
style={{ color: active ? 'rgb(var(--bg))' : 'rgb(var(--muted-hover))' }}
/>
{active && (
<span className="text-[12px] font-semibold whitespace-nowrap" style={{ color: 'rgb(var(--bg))' }}>
{label}
</span>
)}
</button>
);
})}
</div>
</nav>
);
}

