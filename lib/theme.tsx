'use client';

import React, { useEffect, useState } from 'react';
import { Sun, Moon } from 'lucide-react';

/* Two looks: 'light' is shown to people as "Minimal" (warm paper, white cards, your colour as the only pop),
'dark' is the original dark look. The saved look is applied before the page paints (see themeBoot below),
so it stays after closing the app, not only after opening Settings. */
export type Theme = 'dark' | 'light';
const KEY = 'potentia-theme';

function apply(t: Theme) {
document.documentElement.setAttribute('data-theme', t);
}

function readTheme(): Theme {
let saved: string | null = null;
try {
saved = localStorage.getItem(KEY);
} catch {}
if (saved === 'light' || saved === 'dark') return saved;
return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function useTheme() {
const [theme, setThemeState] = useState<Theme>('dark');

useEffect(() => {
const t = readTheme();
apply(t);
setThemeState(t);
}, []);

const setTheme = (t: Theme) => {
apply(t);
setThemeState(t);
try {
localStorage.setItem(KEY, t);
} catch {}
};
const toggle = () => setTheme(theme === 'dark' ? 'light' : 'dark');

return { theme, toggle, setTheme };
}

/* Colors are stored as "R G B" channels so Tailwind opacity works:
text-[rgb(var(--gold))] border-[rgb(var(--gold)/0.5)]
(Variable names kept as --gold/--muted/etc. so nothing elsewhere needs to change.) */

/* ---------- app colour (chosen in Settings) ---------- */
export type Accent = 'blue' | 'gold' | 'green' | 'purple' | 'pink' | 'red' | 'mono';
const ACCENT_KEY = 'potentia-accent';
// v = [dark look main, dark hover, Minimal main, Minimal hover] as "R G B".
// The Minimal shades are the deeper ones, so they look rich on paper and stay easy to read.
export const ACCENTS: Record<Accent, { en: string; my: string; swatch: string; dot: string; v: [string, string, string, string] }> = {
blue: { en: 'Ice blue', my: 'အပြာ', swatch: '#4FD8FF', dot: '#4FD8FF', v: ['79 216 255', '130 232 255', '8 112 148', '6 86 114'] },
gold: { en: 'Gold', my: 'ရွှေရောင်', swatch: '#F2C94C', dot: '#F2C94C', v: ['242 201 76', '247 219 130', '150 106 8', '118 82 4'] },
green: { en: 'Emerald', my: 'အစိမ်း', swatch: '#3EE0A0', dot: '#3EE0A0', v: ['62 224 160', '120 236 190', '8 124 82', '5 96 63'] },
purple: { en: 'Violet', my: 'ခရမ်း', swatch: '#B18CFF', dot: '#B18CFF', v: ['177 140 255', '204 178 255', '98 56 204', '78 40 168'] },
pink: { en: 'Rose', my: 'ပန်းရောင်', swatch: '#F2A6BC', dot: '#F2A6BC', v: ['242 166 188', '248 196 211', '184 52 94', '150 36 74'] },
red: { en: 'Crimson', my: 'အနီ', swatch: '#FF6B6B', dot: '#FF6B6B', v: ['255 107 107', '255 150 150', '186 34 46', '150 24 34'] },
// Mono (was Ivory): black ink on paper in Minimal, white on pure black in Dark. No coloured glow.
mono: { en: 'Mono', my: 'အဖြူအမည်း', swatch: '#8A8580', dot: 'linear-gradient(135deg, #141414 50%, #F3EEE4 50%)', v: ['244 242 238', '255 255 255', '22 21 20', '0 0 0'] },
};
const isAccent = (a: string | null): a is Accent => !!a && a in ACCENTS;

function applyAccent(a: Accent) {
document.documentElement.setAttribute('data-accent', a);
}

export function useAccent() {
const [accent, setAccentState] = useState<Accent>('blue');
useEffect(() => {
let saved: string | null = null;
try {
saved = localStorage.getItem(ACCENT_KEY);
} catch {}
if (isAccent(saved)) setAccentState(saved);
}, []);
const setAccent = (a: Accent) => {
applyAccent(a);
setAccentState(a);
try {
localStorage.setItem(ACCENT_KEY, a);
} catch {}
};
return { accent, setAccent };
}

// Editorial scope (Potentia Skin): cream paper, ink buttons, serif headings. Uses the Minimal shade of the
// chosen app colour, so every colour works and stays readable on cream.
const editorialCss =
`
.editorial {
color-scheme: light;
--bg: 246 243 238;
--surface: 255 255 255;
--gold: 8 112 148;
--gold-hover: 6 86 114;
--muted: 128 120 112;
--muted-hover: 62 56 50;
--err: 190 48 60;
--ink: 26 24 22;
--glow: 8 112 148;
background: rgb(var(--bg));
color: rgb(var(--muted-hover));
}
.editorial .serif { font-family: 'Cormorant Garamond', 'Times New Roman', Georgia, serif; font-weight: 700; letter-spacing: -0.01em; }
.editorial .eyebrow { font-size: 10px; letter-spacing: 0.24em; text-transform: uppercase; color: rgb(var(--muted)); font-weight: 700; }
` +
(Object.keys(ACCENTS) as Accent[])
.map(a => `:root[data-accent="${a}"] .editorial { --gold: ${ACCENTS[a].v[2]}; --gold-hover: ${ACCENTS[a].v[3]}; --glow: ${ACCENTS[a].v[2]}; }`)
.join('\n');

const accentCss =
(Object.keys(ACCENTS) as Accent[])
.map(a => {
const [d, dh, l, lh] = ACCENTS[a].v;
return `:root[data-accent="${a}"], :root[data-accent="${a}"][data-theme="dark"] { --gold: ${d}; --gold-hover: ${dh}; --glow: ${d}; }
:root[data-accent="${a}"][data-theme="light"] { --gold: ${l}; --gold-hover: ${lh}; --glow: ${l}; }`;
})
.join('\n') +
`
/* Mono: pure black in Dark, and no coloured glow in either look */
:root[data-accent="mono"]:not([data-theme="light"]) { --bg: 0 0 0; --surface: 17 17 17; --muted: 120 120 120; --muted-hover: 178 178 178; }
:root[data-accent="mono"] { --glow-a: 0; }`;

// runs before the page paints, so the saved look and colour show with no flash
const boot = `try{var d=document.documentElement,a=localStorage.getItem('${ACCENT_KEY}'),t=localStorage.getItem('${KEY}');if(a)d.setAttribute('data-accent',a);if(t!=='light'&&t!=='dark')t=window.matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';d.setAttribute('data-theme',t)}catch(e){}`;

export function ThemeStyles() {
useEffect(() => {
try {
const a = localStorage.getItem(ACCENT_KEY);
if (isAccent(a)) applyAccent(a);
if (!document.documentElement.getAttribute('data-theme')) apply(readTheme());
} catch {}
}, []);
return (
<>
<script dangerouslySetInnerHTML={{ __html: boot }} />
<style>{`
:root, :root[data-theme="dark"] {
color-scheme: dark;
--bg: 6 7 8;
--surface: 15 17 19;
--gold: 79 216 255;
--gold-hover: 130 232 255;
--muted: 107 118 128;
--muted-hover: 155 166 175;
--err: 255 107 107;
--glow: 79 216 255;
--glow-a: 0.09;
}
/* Minimal: warm paper, white cards, ink text, your colour as the only pop */
:root[data-theme="light"] {
color-scheme: light;
--bg: 247 245 240;
--surface: 255 255 255;
--gold: 8 112 148;
--gold-hover: 6 86 114;
--muted: 122 116 108;
--muted-hover: 48 45 41;
--err: 190 40 52;
--glow: 8 112 148;
--glow-a: 0.06;
}
${accentCss}
${editorialCss}
html { background: rgb(var(--bg)); }
`}</style>
</>
);
}

/** Seven colour dots for Settings. */
export function AccentPicker({ lang = 'en' }: { lang?: string }) {
const { accent, setAccent } = useAccent();
return (
<div className="grid grid-cols-3 gap-2">
{(Object.keys(ACCENTS) as Accent[]).map(a => {
const on = accent === a;
return (
<button
key={a}
type="button"
onClick={() => setAccent(a)}
aria-pressed={on}
className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-[12px] font-semibold transition-all"
style={{
border: on ? `1.5px solid ${ACCENTS[a].swatch}` : '1px solid rgb(var(--muted) / 0.2)',
background: on ? 'rgb(var(--muted) / 0.12)' : 'transparent',
color: 'rgb(var(--muted-hover))',
}}
>
<span
className="w-4 h-4 rounded-full shrink-0"
style={{ background: ACCENTS[a].dot, border: a === 'mono' ? '1px solid rgb(var(--muted) / 0.5)' : 'none', boxShadow: on && a !== 'mono' ? `0 0 10px ${ACCENTS[a].swatch}` : 'none' }}
/>
{lang === 'my' ? ACCENTS[a].my : ACCENTS[a].en}
</button>
);
})}
</div>
);
}

/** "Look: Minimal / Dark" switch for Settings. */
export function LookToggle({ lang = 'en' }: { lang?: string }) {
const { theme, setTheme } = useTheme();
const opts: { id: Theme; en: string; my: string }[] = [
{ id: 'light', en: 'Minimal', my: 'Minimal' },
{ id: 'dark', en: 'Dark', my: 'အမှောင်' },
];
return (
<div className="flex items-center rounded-full p-0.5 text-[11px]" style={{ background: 'rgb(var(--surface) / 0.7)', border: '1px solid rgb(var(--muted) / 0.2)' }}>
{opts.map(o => (
<button
key={o.id}
type="button"
onClick={() => setTheme(o.id)}
aria-pressed={theme === o.id}
className="px-3 py-1 rounded-full transition-all font-semibold"
style={{ background: theme === o.id ? 'rgb(var(--gold))' : 'transparent', color: theme === o.id ? 'rgb(var(--bg))' : 'rgb(var(--muted-hover))' }}
>
{lang === 'my' ? o.my : o.en}
</button>
))}
</div>
);
}

export function ThemeToggle({ className = '' }: { className?: string }) {
const { theme, toggle } = useTheme();
return (
<button
type="button"
onClick={toggle}
aria-label={theme === 'dark' ? 'Switch to Minimal look' : 'Switch to dark look'}
className={`p-2 rounded-full border border-[rgb(var(--muted)/0.3)] text-[rgb(var(--gold))] hover:border-[rgb(var(--gold))] transition-all ${className}`}
>
{theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
</button>
);
}

/* Soft corner glows in your app colour (off for Mono). Same export name so existing imports keep working. */
export function MarbleBackground() {
return (
<>
<div
aria-hidden="true"
className="fixed inset-0 pointer-events-none"
style={{
background:
'radial-gradient(circle at 15% 0%, rgb(var(--glow) / var(--glow-a)), transparent 55%), radial-gradient(circle at 100% 30%, rgb(var(--glow) / calc(var(--glow-a) * 0.6)), transparent 50%)',
}}
/>
</>
);
}

/* Kept as a real (no-op) component so `<MarbleImage />` in pages already shipped doesn't need touching. */
export function MarbleImage() {
return null;
}

