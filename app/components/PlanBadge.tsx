'use client';

// app/components/PlanBadge.tsx — the little badge next to a name on Rankings and Friends.
// Gold plan (6 months) -> gold crown · Platinum plan (1 year) -> platinum diamond. Silver and below: nothing.
// Fixed metal colours on purpose, so they look the same whatever app colour someone picked.

import React from 'react';

const STYLE: Record<string, { label: string; icon: string; bg: string; fg: string; ring: string }> = {
gold: { label: 'Gold', icon: '👑', bg: 'linear-gradient(135deg, #F7D774, #C8961E)', fg: '#2A1D00', ring: '#F2C94C' },
platinum: { label: 'Platinum', icon: '💎', bg: 'linear-gradient(135deg, #F4F7FA, #A9B6C4)', fg: '#1C2530', ring: '#DCE3EA' },
};

export default function PlanBadge({ badge, compact = false }: { badge?: string | null; compact?: boolean }) {
const s = badge ? STYLE[badge] : null;
if (!s) return null;
return (
<span
title={`${s.label} member`}
className="inline-flex items-center gap-0.5 rounded-full font-bold align-middle flex-shrink-0"
style={{
background: s.bg,
color: s.fg,
fontSize: compact ? 9 : 10,
padding: compact ? '1px 5px' : '2px 7px',
letterSpacing: '0.04em',
boxShadow: `0 0 10px ${s.ring}55`,
}}
>
<span aria-hidden style={{ fontSize: compact ? 9 : 10 }}>
{s.icon}
</span>
{!compact && s.label.toUpperCase()}
</span>
);
}

