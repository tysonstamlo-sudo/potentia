import type { NextConfig } from "next";

// A new id for every deploy, built into the app. Phones compare it with the live one (/api/version)
// and update themselves, so nobody is stuck on an old version.
const APP_VERSION = process.env.VERCEL_GIT_COMMIT_SHA || process.env.VERCEL_DEPLOYMENT_ID || String(Date.now());

const nextConfig: NextConfig = {
env: {
NEXT_PUBLIC_APP_VERSION: APP_VERSION,
},
async headers() {
return [
// the service worker and the version check must never be cached
{ source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache, no-store, must-revalidate" }] },
{ source: "/api/version", headers: [{ key: "Cache-Control", value: "no-store" }] },
];
},
};

export default nextConfig;

