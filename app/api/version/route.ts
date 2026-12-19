// app/api/version/route.ts — which version is live right now. The app asks this to know when to update.
export const dynamic = 'force-dynamic';

export function GET() {
return Response.json(
{ v: process.env.NEXT_PUBLIC_APP_VERSION ?? '' },
{ headers: { 'Cache-Control': 'no-store, max-age=0' } },
);
}

