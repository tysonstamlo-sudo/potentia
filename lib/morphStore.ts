'use client';

// lib/morphStore.ts — keeps your latest AI morph ("your best version") on this phone only (IndexedDB).
// Never uploaded. Used as the big picture on the Premium screen.

const DB = 'potentia-morph';
const STORE = 'kv';

function open(): Promise<IDBDatabase> {
return new Promise((res, rej) => {
const r = indexedDB.open(DB, 1);
r.onupgradeneeded = () => {
if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
};
r.onsuccess = () => res(r.result);
r.onerror = () => rej(r.error);
});
}

/** Shrink to ~800px so it stays light. */
function shrink(src: string, max = 800): Promise<string> {
return new Promise(res => {
const i = new Image();
i.onload = () => {
const k = Math.min(1, max / Math.max(i.width, i.height));
const c = document.createElement('canvas');
c.width = Math.round(i.width * k);
c.height = Math.round(i.height * k);
const x = c.getContext('2d');
if (!x) return res(src);
x.drawImage(i, 0, 0, c.width, c.height);
res(c.toDataURL('image/jpeg', 0.86));
};
i.onerror = () => res(src);
i.src = src;
});
}

export async function saveMorph(img: string): Promise<void> {
try {
const small = await shrink(img);
const db = await open();
await new Promise<void>((res, rej) => {
const tx = db.transaction(STORE, 'readwrite');
tx.objectStore(STORE).put({ img: small, at: Date.now() }, 'last');
tx.oncomplete = () => res();
tx.onerror = () => rej(tx.error);
});
} catch {
/* private mode or full storage: the Premium screen just shows the logo */
}
}

export async function lastMorph(): Promise<string | null> {
try {
const db = await open();
return await new Promise(res => {
const q = db.transaction(STORE).objectStore(STORE).get('last');
q.onsuccess = () => res((q.result as { img?: string } | undefined)?.img ?? null);
q.onerror = () => res(null);
});
} catch {
return null;
}
}

