const YINELEME = 600000;
const EK = new TextEncoder().encode('saglik-takip-v1');

export const b64 = {
  yaz: buf => btoa(String.fromCharCode(...new Uint8Array(buf))),
  oku: s => Uint8Array.from(atob(s), c => c.charCodeAt(0)),
};

export function rastgele(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

export async function anahtarTuret(sifre, tuz) {
  const ham = await crypto.subtle.importKey('raw', new TextEncoder().encode(sifre.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: tuz, iterations: YINELEME },
    ham,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function sifrele(anahtar, nesne) {
  const iv = rastgele(12);
  const veri = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: EK },
    anahtar,
    new TextEncoder().encode(JSON.stringify(nesne)),
  );
  return { iv: b64.yaz(iv), sifreli: b64.yaz(veri) };
}

export async function coz(anahtar, iv, sifreli) {
  const duz = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64.oku(iv), additionalData: EK },
    anahtar,
    b64.oku(sifreli),
  );
  return JSON.parse(new TextDecoder().decode(duz));
}

function db() {
  return new Promise((ok, hata) => {
    const r = indexedDB.open('saglik-kilit', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => hata(r.error);
  });
}

async function islem(mod, fn) {
  const d = await db();
  return new Promise((ok, hata) => {
    const t = d.transaction('k', mod);
    const r = fn(t.objectStore('k'));
    t.oncomplete = () => ok(r?.result);
    t.onerror = () => hata(t.error);
  });
}

export const cihaz = {
  kaydet: (anahtar, tuz) => islem('readwrite', s => s.put({ anahtar, tuz }, 'anahtar')),
  oku: () => islem('readonly', s => s.get('anahtar')),
  unut: () => islem('readwrite', s => s.delete('anahtar')),
};
