'use client';

// app/components/Splash.tsx — the opening screen. Quiet and premium: one slow move, nothing loops but a hairline loader.
// The P fades in sharp (kept small enough that the logo file stays crisp), one light sweep runs across the metal,
// a hairline ring draws itself once, then POTENTIA appears. Uses the app colour, so all 6 colours work.

import { LOGO_SRC } from '../../lib/logo';

export default function Splash({ tagline = 'Become your best version' }: { tagline?: string }) {
return (
<div className="ptn-splash" role="status" aria-label="Potentia">
<style>{`
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600&display=swap');
.ptn-splash {
position: fixed; inset: 0; z-index: 50;
display: flex; flex-direction: column; align-items: center; justify-content: center;
background: rgb(var(--bg));
overflow: hidden;
}
.ptn-aura {
position: absolute; left: 50%; top: 44%; width: 520px; height: 520px; transform: translate(-50%, -50%);
background: radial-gradient(circle, rgb(var(--gold) / 0.16) 0%, rgb(var(--gold) / 0.05) 35%, transparent 65%);
animation: ptnFade 1.8s ease-out both;
}
.ptn-stage { position: relative; width: 184px; height: 184px; display: flex; align-items: center; justify-content: center; }
.ptn-ring { position: absolute; inset: 0; transform: rotate(-90deg); }
.ptn-ring circle {
fill: none; stroke: rgb(var(--gold) / 0.55); stroke-width: 0.8;
stroke-dasharray: 565; stroke-dashoffset: 565;
animation: ptnDraw 1.6s 0.35s cubic-bezier(.65,0,.35,1) forwards;
}
.ptn-ring2 circle { stroke: rgb(var(--muted) / 0.18); stroke-dasharray: none; stroke-dashoffset: 0; animation: ptnFade 1.2s 0.2s both; }

.ptn-logo-wrap {
position: relative; height: 96px; aspect-ratio: 197 / 288;
animation: ptnIn 1.3s 0.1s cubic-bezier(.2,.8,.2,1) both;
}
.ptn-logo {
width: 100%; height: 100%; object-fit: contain; display: block;
filter: drop-shadow(0 8px 24px rgb(0 0 0 / 0.5)) drop-shadow(0 0 18px rgb(var(--gold) / 0.22));
}
/* one light sweep across the metal */
.ptn-shine {
position: absolute; inset: 0;
background: linear-gradient(110deg, transparent 35%, rgb(255 255 255 / 0.75) 50%, transparent 65%);
background-size: 280% 100%; background-position: 130% 0;
-webkit-mask: url(${LOGO_SRC}) center / contain no-repeat;
mask: url(${LOGO_SRC}) center / contain no-repeat;
mix-blend-mode: screen;
animation: ptnShine 1.5s 1.1s ease-in-out both;
}
.ptn-word {
margin-top: 30px; font-family: 'Space Grotesk', system-ui, sans-serif; font-weight: 500; font-size: 15px;
color: rgb(var(--gold)); text-transform: uppercase; letter-spacing: 0.62em; padding-left: 0.62em;
animation: ptnUp 1s 0.9s cubic-bezier(.2,.8,.2,1) both;
}
.ptn-tag {
margin-top: 10px; font-family: 'Space Grotesk', system-ui, sans-serif; font-weight: 400; font-size: 11px;
letter-spacing: 0.22em; text-transform: uppercase; color: rgb(var(--muted));
animation: ptnFade 1s 1.3s ease-out both;
}
.ptn-load {
position: absolute; bottom: max(calc(env(safe-area-inset-bottom) + 44px), 56px);
width: 56px; height: 1px; background: rgb(var(--muted) / 0.2); overflow: hidden;
animation: ptnFade 0.8s 1.6s both;
}
.ptn-load::after {
content: ''; position: absolute; top: 0; bottom: 0; width: 40%;
background: linear-gradient(90deg, transparent, rgb(var(--gold)), transparent);
animation: ptnSlide 1.8s 1.6s ease-in-out infinite;
}
@keyframes ptnFade { from { opacity: 0; } to { opacity: 1; } }
@keyframes ptnIn { from { opacity: 0; transform: scale(0.96); filter: blur(6px); } to { opacity: 1; transform: none; filter: blur(0); } }
@keyframes ptnUp { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes ptnDraw { to { stroke-dashoffset: 0; } }
@keyframes ptnShine { from { background-position: 130% 0; } to { background-position: -30% 0; } }
@keyframes ptnSlide { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
@media (prefers-reduced-motion: reduce) {
.ptn-splash *, .ptn-splash *::after { animation-duration: 0.01ms !important; animation-delay: 0s !important; animation-iteration-count: 1 !important; }
}
`}</style>

<div className="ptn-aura" />
<div className="ptn-stage">
<svg className="ptn-ring ptn-ring2" viewBox="0 0 184 184" aria-hidden="true">
<circle cx="92" cy="92" r="90" />
</svg>
<svg className="ptn-ring" viewBox="0 0 184 184" aria-hidden="true">
<circle cx="92" cy="92" r="90" />
</svg>
<div className="ptn-logo-wrap">
{/* eslint-disable-next-line @next/next/no-img-element */}
<img src={LOGO_SRC} alt="" className="ptn-logo" />
<div className="ptn-shine" />
</div>
</div>
<div className="ptn-word">Potentia</div>
<div className="ptn-tag">{tagline}</div>
<div className="ptn-load" />
</div>
);
}

