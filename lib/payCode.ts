// lib/payCode.ts — each person's own short payment code, e.g. "PT-7KQ2M".
// They write it in the bank transfer note; you search for it in your bank app.
// It is worked out from the user ID, so it is always the same for that person and needs no database.
// No 0/O, 1/I/L, so it is easy to read and type.

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function payCode(userId: string | null | undefined): string {
if (!userId) return '';
const hex = userId.replace(/-/g, '');
let n = parseInt(hex.slice(0, 12), 16) || 0; // 48 bits: safe as a normal number
let out = '';
for (let i = 0; i < 5; i++) {
out += ALPHABET[n % ALPHABET.length];
n = Math.floor(n / ALPHABET.length);
}
return `PT-${out}`;
}

