'use client';

// app/components/UpdateWatcher.tsx — keeps every phone on the newest version.
// - Checks /api/version when the app opens, when it comes back to the screen, and every 5 minutes.
// - If the app sat in the background for 20+ minutes and there's a new version: reloads straight away
// (nobody is in the middle of anything).
// - Otherwise: shows a small "New version ready · Update" bar, so a scan or a payment isn't cut off.
// - If an old screen tries to load a file that no longer exists after a deploy, it reloads once.

import { useEffect, useRef, useState } from 'react';

const MINE = process.env.NEXT_PUBLIC_APP_VERSION ?? '';
const AWAY_MS = 20 * 60 * 1000;
const EVERY_MS = 5 * 60 * 1000;

function reloadFresh() {
try {
sessionStorage.setItem('potentia-updated-at', String(Date.now()));
} catch {}
// ask the service worker to update too, then reload
navigator.serviceWorker?.getRegistration?.('/sw.js').then(r => r?.update()).catch(() => {});
window.location.reload();
}

export default function UpdateWatcher() {
const [ready, setReady] = useState(false);
const hiddenAt = useRef<number | null>(null);
const checking = useRef(false);

useEffect(() => {
if (!MINE) return;
const check = async (fromBackground = false) => {
if (checking.current) return;
checking.current = true;
try {
const r = await fetch(`/api/version?t=${Date.now()}`, { cache: 'no-store' });
const { v } = (await r.json()) as { v?: string };
if (v && v !== MINE) {
if (fromBackground) reloadFresh();
else setReady(true);
}
} catch {
/* offline: try again later */
} finally {
checking.current = false;
}
};

const onVisible = () => {
if (document.visibilityState === 'hidden') {
hiddenAt.current = Date.now();
return;
}
const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0;
hiddenAt.current = null;
void check(away > AWAY_MS);
};

// old screens after a deploy: a missing code file means "reload"
const isStale = (m: string) => /ChunkLoadError|Loading chunk|Loading CSS chunk|dynamically imported module|Importing a module script failed/i.test(m);
const recover = (m: string) => {
if (!isStale(m)) return;
let last = 0;
try {
last = Number(sessionStorage.getItem('potentia-updated-at') || 0);
} catch {}
if (Date.now() - last > 30000) reloadFresh(); // once, never a reload loop
};
const onError = (e: ErrorEvent) => recover(String(e?.message ?? e?.error?.name ?? ''));
const onReject = (e: PromiseRejectionEvent) => recover(String(e?.reason?.message ?? e?.reason?.name ?? e?.reason ?? ''));

const first = setTimeout(() => void check(), 4000);
const timer = setInterval(() => document.visibilityState === 'visible' && void check(), EVERY_MS);
document.addEventListener('visibilitychange', onVisible);
window.addEventListener('focus', onVisible);
window.addEventListener('error', onError);
window.addEventListener('unhandledrejection', onReject);
return () => {
clearTimeout(first);
clearInterval(timer);
document.removeEventListener('visibilitychange', onVisible);
window.removeEventListener('focus', onVisible);
window.removeEventListener('error', onError);
window.removeEventListener('unhandledrejection', onReject);
};
}, []);

if (!ready) return null;
const my = typeof document !== 'undefined' && document.documentElement.classList.contains('lang-my');
return (
<div
className="fixed inset-x-0 flex justify-center px-3 pointer-events-none"
style={{ top: 'max(env(safe-area-inset-top), 10px)', zIndex: 10000 }}
>
<button
onClick={reloadFresh}
className="pointer-events-auto flex items-center gap-3 rounded-full pl-4 pr-1.5 py-1.5 text-[13px] font-semibold shadow-lg"
style={{ background: 'rgb(var(--surface, 15 17 19))', color: 'rgb(var(--muted-hover, 155 166 175))', border: '1px solid rgb(var(--gold, 79 216 255) / 0.5)' }}
>
{my ? 'Potentia ဗားရှင်းအသစ် ရပါပြီ' : 'New version of Potentia ready'}
<span className="rounded-full px-3.5 py-1.5 text-[12px] font-bold" style={{ background: 'rgb(var(--gold, 79 216 255))', color: 'rgb(var(--bg, 6 7 8))' }}>
{my ? 'Update' : 'Update'}
</span>
</button>
</div>
);
}

