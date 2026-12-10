// app/api/ai/morph/route.ts — "Your best version": the same person at their realistic peak.
// Silver 5, Gold 10, Platinum 20 a day (set in lib/serverAuth.ts). The photo is sent to Google's AI and not stored by Potentia.

import { getUser, morphPerDay, takeAiCredit, refundAiCredit, parseDataUrl } from '../../../../lib/serverAuth';
import { aiReady, editImage } from '../../../../lib/gemini';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;


function prompt(gender: 'male' | 'female') {
const male = gender === 'male';
return [
`This is a real phone photo of a ${male ? 'man' : 'woman'}. Make a PHOTO RETOUCH of this exact photo, not a new picture:`,
'the same person, on the same day, in the same place, after 6 months of losing face fat, good skincare, good sleep and grooming.',
'A friend should believe it is a real unedited photo of them, and still clearly see they look leaner, sharper and healthier.',
'',
'KEEP THE PHOTO EXACTLY THE SAME:',
'- Same framing, crop, camera angle, head position, expression, hair, clothes and background, pixel for pixel where nothing changes.',
'- Same light: same direction, same shadows, same colour temperature and white balance, same exposure. No studio light, no glow, no HDR.',
'- Same camera look: the same sharpness, the same grain and noise, the same slight softness a phone front camera has. Do not sharpen or',
' smooth the whole image. Do not blur or change the background.',
'- Same identity: ethnicity, skin tone, age, eye colour, eye shape, nose, lips, ears, moles and freckles stay. Do not make the face more',
' symmetrical than it is. Do not enlarge the eyes. Do not change the teeth.',
'',
'CHANGE ONLY THIS (believable, not extreme):',
...(male
? [
'1. Face fat: about 8-12% less soft tissue under the cheekbones, along the jaw and under the chin. Face a little narrower.',
'2. Jaw: a cleaner, more visible jawline and jaw angle below the ears, with a clear line between jaw and neck. Same bone width.',
'3. Cheekbones: slightly more visible because there is less fat, not moved or reshaped.',
'4. Eyes: rested, no puffiness, lighter dark circles. Keep the same eye shape and lid; at most a tiny bit less lid showing.',
'5. Eyebrows: groomed and a little fuller, with stray hairs cleaned up. Real individual hairs.',
'6. Skin: calmer and more even, active spots and redness reduced. KEEP pores, fine texture, natural tone variation and small marks.',
]
: [
'1. Face fat: about 6-10% less soft tissue under the cheekbones, along the jaw and under the chin.',
'2. Jaw and chin: a cleaner, softly defined jawline. Same bone width.',
'3. Cheekbones: slightly more visible because there is less fat, not moved or reshaped.',
'4. Eyes: rested and bright, no puffiness, lighter dark circles. Same eye shape. No makeup added.',
'5. Eyebrows: groomed and a little fuller with a soft natural shape. Real individual hairs.',
'6. Skin: calmer, more even and healthy, active spots and redness reduced. KEEP pores, fine texture, natural tone variation and small marks.',
]),
'',
'AVOID (these make it look AI-made): plastic or airbrushed skin, beauty-filter glow, perfectly even skin colour, painted look,',
'over-sharp edges or halos, model-like face, bigger eyes, changed face shape beyond the list, new lighting, changed background.',
'No text, logos or watermarks. Return only the edited photo, the same size and shape as the original.',
].join('\n');
}

// closest aspect ratio the image model supports, so the result isn't cropped or stretched
const RATIOS: [string, number][] = [['1:1', 1], ['3:4', 3 / 4], ['4:3', 4 / 3], ['2:3', 2 / 3], ['3:2', 3 / 2], ['4:5', 4 / 5], ['5:4', 5 / 4], ['9:16', 9 / 16], ['16:9', 16 / 9]];
const nearestRatio = (r?: number) => (r && r > 0 ? RATIOS.reduce((a, b) => (Math.abs(Math.log(b[1] / r)) < Math.abs(Math.log(a[1] / r)) ? b : a))[0] : undefined);

export async function POST(req: Request) {
const user = await getUser(req);
if (!user) return Response.json({ code: 'auth' }, { status: 401 });
// Silver 5 · Gold 10 · Platinum 20 a day (0 = plan without the morph)
const perDay = await morphPerDay(user.id);
if (perDay <= 0) return Response.json({ code: 'premium' }, { status: 403 });
if (!aiReady()) return Response.json({ code: 'not_ready' }, { status: 503 });

const body = (await req.json().catch(() => ({}))) as { image?: string; gender?: string; ratio?: number };
const image = parseDataUrl(body.image);
if (!image) return Response.json({ code: 'bad_image' }, { status: 400 });
const gender = body.gender === 'female' ? 'female' : 'male';

const left = await takeAiCredit(user.id, 'morph', perDay);
if (left < 0) return Response.json({ code: 'limit', perDay }, { status: 429 });

try {
const out = await editImage(image, prompt(gender), nearestRatio(Number(body.ratio)));
return Response.json({ image: out, left });
} catch (e) {
console.error('morph failed', e);
await refundAiCredit(user.id, 'morph');
return Response.json({ code: 'ai_error' }, { status: 502 });
}
}


