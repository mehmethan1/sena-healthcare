const BELGE = 'https://firestore.googleapis.com/v1/projects/saglik-takip-13011/databases/(default)/documents/saglik/veri';

export class CakismaHatasi extends Error {}

export async function getir(token) {
  const r = await fetch(BELGE, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Okuma hatası (${r.status})`);
  const j = await r.json();
  const f = j.fields || {};
  return {
    tuz: f.tuz?.stringValue,
    iv: f.iv?.stringValue,
    sifreli: f.sifreli?.stringValue,
    guncel: j.updateTime,
  };
}

export async function kaydet(token, { tuz, iv, sifreli }, oncekiGuncel) {
  const kosul = oncekiGuncel
    ? `currentDocument.updateTime=${encodeURIComponent(oncekiGuncel)}`
    : 'currentDocument.exists=false';
  const r = await fetch(`${BELGE}?${kosul}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        tuz: { stringValue: tuz },
        iv: { stringValue: iv },
        sifreli: { stringValue: sifreli },
        surum: { integerValue: '1' },
      },
    }),
  });
  if (r.status === 409 || r.status === 400 && /FAILED_PRECONDITION/.test(await r.clone().text())) {
    throw new CakismaHatasi('Veri başka bir cihazda değişmiş.');
  }
  if (!r.ok) throw new Error(`Kaydetme hatası (${r.status})`);
  return (await r.json()).updateTime;
}
