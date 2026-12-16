import { initializeApp } from './lib/firebase-app.js';
import {
  getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, signOut,
} from './lib/firebase-auth.js';
import { anahtarTuret, sifrele, coz, rastgele, b64, cihaz } from './kripto.js';
import { getir, kaydet, CakismaHatasi } from './depo.js';

if (window.top !== window.self) {
  document.documentElement.textContent = '';
  throw new Error('Çerçeve içinde açılamaz');
}
document.body.classList.remove('gizli');

const $ = id => document.getElementById(id);
const SAAT = 3600 * 1000;
const GUN = 24 * SAAT;
const KILIT_SURESI = 5 * 60 * 1000;

const app = initializeApp({
  apiKey: 'AIzaSyBTP1lqwB-S40Qfihh50URPWaLxDFTxVGI',
  authDomain: 'saglik-takip-13011.firebaseapp.com',
  projectId: 'saglik-takip-13011',
  appId: '1:987642377980:web:b750ba6dd6b15e9c8b0979',
});
const auth = getAuth(app);

let anahtar = null;
let tuz = null;
let guncel = null;
let S = null;
let hatirlaniyor = false;
let kilitModu = 'ac';
let duzenlenenGece = null;
let duzenlenenIlac = null;
let aralik = 14;

function varsayilan() {
  return { surum: 1, uyku: [], ilaclar: [], ayar: { kisaGece: 6, ucGunOrtalama: 6.5, haftalikDusus: 1, hedef: 7 } };
}

function ekran(ad) {
  for (const e of ['giris', 'kilit', 'uygulama']) $(`ekran-${e}`).hidden = e !== ad;
}

function el(etiket, ozellik = {}, ...cocuklar) {
  const e = document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellik)) {
    if (k === 'sinif') e.className = v;
    else if (k === 'yazi') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v);
  }
  for (const c of cocuklar) if (c != null) e.append(c);
  return e;
}

const SVG = 'http://www.w3.org/2000/svg';
function svg(etiket, ozellik = {}) {
  const e = document.createElementNS(SVG, etiket);
  for (const [k, v] of Object.entries(ozellik)) {
    if (k === 'yazi') e.textContent = v;
    else e.setAttribute(k, v);
  }
  return e;
}

let durumZaman;
function durum(metin) {
  const d = $('durum');
  d.textContent = metin;
  d.classList.add('gorunur');
  clearTimeout(durumZaman);
  durumZaman = setTimeout(() => d.classList.remove('gorunur'), 2600);
}

const iki = n => String(n).padStart(2, '0');
const hhmm = ms => { const d = new Date(ms); return `${iki(d.getHours())}:${iki(d.getMinutes())}`; };
const gunAnahtari = d => `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`;
const tarihOku = s => { const [y, a, g] = s.split('-').map(Number); return new Date(y, a - 1, g); };
const kisaTarih = s => tarihOku(s).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', weekday: 'short' });
function sureYaz(saat) {
  const dk = Math.round(saat * 60);
  return `${Math.floor(dk / 60)} sa${dk % 60 ? ` ${dk % 60} dk` : ''}`;
}
const ortalama = d => (d.length ? d.reduce((a, b) => a + b, 0) / d.length : NaN);

// ---------- giriş ----------

$('google-giris').addEventListener('click', async () => {
  $('giris-hata').hidden = true;
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  try {
    await signInWithPopup(auth, p);
  } catch (e) {
    if (/popup-blocked|operation-not-supported/.test(e.code || '')) return signInWithRedirect(auth, p);
    if (!/popup-closed|cancelled-popup/.test(e.code || '')) girisHatasi('Giriş yapılamadı: ' + (e.code || e.message));
  }
});

function girisHatasi(m) {
  $('giris-hata').textContent = m;
  $('giris-hata').hidden = false;
}

onAuthStateChanged(auth, async kullanici => {
  anahtar = null; S = null;
  if (!kullanici) return ekran('giris');
  $('hesap').textContent = kullanici.email || '';
  try {
    const belge = await getir(await kullanici.getIdToken());
    await kilitHazirla(belge);
  } catch (e) {
    if (/403/.test(e.message)) {
      await signOut(auth);
      girisHatasi('Bu hesabın erişim izni yok.');
    } else {
      girisHatasi('Bağlantı hatası: ' + e.message);
      ekran('giris');
    }
  }
});

async function kilitHazirla(belge) {
  if (!belge) {
    tuz = null; guncel = null;
    return kilitGoster('olustur');
  }
  tuz = belge.tuz; guncel = belge.guncel;
  const kayitli = await cihaz.oku().catch(() => null);
  if (kayitli && kayitli.tuz === tuz) {
    try {
      S = await coz(kayitli.anahtar, belge.iv, belge.sifreli);
      anahtar = kayitli.anahtar;
      hatirlaniyor = true;
      return uygulamaAc();
    } catch {
      await cihaz.unut();
    }
  }
  kilitGoster('ac', belge);
}

let bekleyenBelge = null;
function kilitGoster(mod, belge = null) {
  kilitModu = mod;
  bekleyenBelge = belge;
  const yeni = mod !== 'ac';
  $('kilit-baslik').textContent = mod === 'olustur' ? 'Parola oluştur' : mod === 'degis' ? 'Yeni parola' : 'Kilidi aç';
  $('kilit-aciklama').textContent = yeni
    ? 'Veriler bu parolayla telefonunda şifrelenir; sunucuya sadece şifreli hâli gider. Parolayı unutursan veriler KURTARILAMAZ. En az 10 karakter, tahmin edilemez bir cümle seç.'
    : 'Verilerin şifreli. Açmak için parolanı yaz.';
  $('parola2-kutu').hidden = !yeni;
  $('parola2').required = yeni;
  $('parola').autocomplete = yeni ? 'new-password' : 'current-password';
  $('kilit-buton').textContent = mod === 'ac' ? 'Aç' : 'Kaydet';
  $('kilit-cikis').textContent = mod === 'degis' ? 'Vazgeç' : 'Çıkış yap';
  $('hatirla').checked = hatirlaniyor;
  $('parola').value = ''; $('parola2').value = '';
  $('kilit-hata').hidden = true;
  ekran('kilit');
  $('parola').focus();
}

let yanlisSayisi = 0;
$('kilit-form').addEventListener('submit', async e => {
  e.preventDefault();
  const p1 = $('parola').value;
  const hata = m => { $('kilit-hata').textContent = m; $('kilit-hata').hidden = false; };
  $('kilit-buton').disabled = true;
  try {
    if (kilitModu === 'ac') {
      await new Promise(r => setTimeout(r, Math.min(yanlisSayisi, 6) ** 2 * 500));
      const k = await anahtarTuret(p1, b64.oku(tuz));
      try {
        S = await coz(k, bekleyenBelge.iv, bekleyenBelge.sifreli);
      } catch {
        yanlisSayisi++;
        return hata('Parola yanlış.');
      }
      yanlisSayisi = 0;
      anahtar = k;
    } else {
      if (p1.length < 10) return hata('Parola en az 10 karakter olmalı.');
      if (p1 !== $('parola2').value) return hata('İki parola aynı değil.');
      const yeniTuz = rastgele(16);
      const k = await anahtarTuret(p1, yeniTuz);
      const eskiTuz = tuz, eskiAnahtar = anahtar;
      tuz = b64.yaz(yeniTuz); anahtar = k;
      if (!S) S = varsayilan();
      try {
        await veriKaydet();
      } catch (err) {
        tuz = eskiTuz; anahtar = eskiAnahtar;
        return hata(err.message);
      }
      if (kilitModu === 'degis') durum('Parola değiştirildi. Bilgisayardaki parolayı da güncellemeyi unutma.');
    }
    hatirlaniyor = $('hatirla').checked;
    if (hatirlaniyor) await cihaz.kaydet(anahtar, tuz); else await cihaz.unut();
    uygulamaAc();
  } finally {
    $('kilit-buton').disabled = false;
    $('parola').value = ''; $('parola2').value = '';
  }
});

$('kilit-cikis').addEventListener('click', async () => {
  if (kilitModu === 'degis') return uygulamaAc();
  await cikis();
});

async function cikis() {
  await cihaz.unut().catch(() => {});
  anahtar = null; S = null;
  await signOut(auth);
}

async function kilitle() {
  anahtar = null; S = null;
  await cihaz.unut().catch(() => {});
  location.reload();
}

let gizlendi = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) gizlendi = Date.now();
  else if (anahtar && !hatirlaniyor && Date.now() - gizlendi > KILIT_SURESI) kilitle();
});

// ---------- kayıt ----------

async function veriKaydet() {
  const sifreliVeri = await sifrele(anahtar, S);
  const token = await auth.currentUser.getIdToken();
  try {
    guncel = await kaydet(token, { tuz, ...sifreliVeri }, guncel);
  } catch (e) {
    if (e instanceof CakismaHatasi) {
      const belge = await getir(token);
      tuz = belge.tuz; guncel = belge.guncel;
      try {
        S = await coz(anahtar, belge.iv, belge.sifreli);
      } catch {
        location.reload();
      }
      ciz();
      throw new Error('Veri başka bir cihazda değişmiş; en güncel hâli yüklendi. Lütfen tekrar dene.');
    }
    throw e;
  }
}

async function guvenliKaydet(basari) {
  try {
    await veriKaydet();
    durum(basari);
    return true;
  } catch (e) {
    durum(e.message);
    return false;
  }
}

// ---------- uygulama ----------

function uygulamaAc() {
  S.uyku ||= []; S.ilaclar ||= []; S.ayar = { ...varsayilan().ayar, ...S.ayar };
  ekran('uygulama');
  formSifirla();
  ilacFormSifirla();
  ciz();
}

document.querySelectorAll('[data-sekme]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-sekme]').forEach(x => x.setAttribute('aria-selected', String(x === b)));
  for (const s of ['uyku', 'ilac', 'ayar']) $(`sekme-${s}`).hidden = s !== b.dataset.sekme;
  if (b.dataset.sekme === 'uyku' && S) grafikCiz();
  window.scrollTo(0, 0);
}));

let boyutZaman;
window.addEventListener('resize', () => { clearTimeout(boyutZaman); boyutZaman = setTimeout(() => S && grafikCiz(), 150); });

document.querySelectorAll('[data-aralik]').forEach(b => b.addEventListener('click', () => {
  aralik = Number(b.dataset.aralik);
  document.querySelectorAll('[data-aralik]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  grafikCiz();
}));

function ciz() {
  if (!S) return;
  S.uyku.sort((a, b) => a.tarih.localeCompare(b.tarih));
  uyarilariCiz();
  ozetCiz();
  grafikCiz();
  uykuListesiCiz();
  ilacListesiCiz();
  ayarlariDoldur();
}

function uyarilar() {
  const g = S.uyku, a = S.ayar, s = g.map(x => x.saat), sonuc = [];
  const son = g[g.length - 1];
  if (!son) return sonuc;
  if (son.saat < a.kisaGece) sonuc.push(`Son gece sadece ${sureYaz(son.saat)} uyumuş (sınır ${a.kisaGece} sa).`);
  if (s.length >= 3) {
    const o = ortalama(s.slice(-3));
    if (o < a.ucGunOrtalama) sonuc.push(`Son 3 gecenin ortalaması ${sureYaz(o)} (sınır ${a.ucGunOrtalama} sa).`);
  }
  if (s.length >= 14) {
    const yeni = ortalama(s.slice(-7)), eski = ortalama(s.slice(-21, -7));
    if (eski - yeni >= a.haftalikDusus) sonuc.push(`Bu haftaki ortalama (${sureYaz(yeni)}) önceki haftalardan ${sureYaz(eski - yeni)} düşük.`);
  }
  return sonuc;
}

function uyarilariCiz() {
  const k = $('uyarilar');
  k.replaceChildren(...uyarilar().map(m =>
    el('div', { sinif: 'uyari', role: 'alert' }, el('span', { sinif: 'ikon', yazi: '⚠️', 'aria-hidden': 'true' }), el('span', { yazi: m }))));
}

function ozetCiz() {
  const g = S.uyku, son = g[g.length - 1];
  $('ozet-son').textContent = son ? sureYaz(son.saat) : '–';
  $('ozet-son-alt').textContent = son ? `${hhmm(son.yatis)} → ${hhmm(son.kalkis)} · ${kisaTarih(son.tarih)}` : 'henüz kayıt yok';
  const s7 = g.slice(-7).map(x => x.saat);
  $('ozet-7').textContent = s7.length ? sureYaz(ortalama(s7)) : '–';
  $('ozet-7-alt').textContent = s7.length ? `${s7.length} gece · hedef ${S.ayar.hedef} sa` : '';
}

function grafikCiz() {
  const kap = $('grafik');
  const W = Math.max(300, Math.round(kap.clientWidth) || 640), H = 220, sol = 28, sag = 6, ust = 16, alt = 24;
  const bugun = new Date(); bugun.setHours(0, 0, 0, 0);
  const gunler = [];
  for (let i = aralik - 1; i >= 0; i--) gunler.push(gunAnahtari(new Date(bugun.getTime() - i * GUN + 12 * SAAT)));
  const harita = new Map(S.uyku.map(g => [g.tarih, g]));
  const veriler = gunler.map(t => harita.get(t));
  const enCok = Math.max(10, ...veriler.filter(Boolean).map(g => Math.ceil(g.saat)));
  const y = v => ust + (H - ust - alt) * (1 - v / enCok);
  const bant = (W - sol - sag) / gunler.length;
  const genislik = Math.max(4, bant * 0.62);

  const s = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Son ${aralik} günün uyku süreleri` });
  for (let v = 0; v <= enCok; v += 2) {
    s.append(svg('line', { x1: sol, x2: W - sag, y1: y(v), y2: y(v), class: 'izgara-cizgi' }));
    s.append(svg('text', { x: sol - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'eksen', yazi: v }));
  }
  s.append(svg('line', { x1: sol, x2: W - sag, y1: y(S.ayar.hedef), y2: y(S.ayar.hedef), class: 'hedef' }));
  s.append(svg('text', { x: W - sag, y: y(S.ayar.hedef) - 4, 'text-anchor': 'end', class: 'eksen', yazi: `hedef ${S.ayar.hedef} sa` }));
  s.append(svg('line', { x1: sol, x2: W - sag, y1: y(S.ayar.kisaGece), y2: y(S.ayar.kisaGece), class: 'sinir' }));

  const adim = aralik > 14 ? (W < 500 ? 7 : 5) : (W < 500 ? 3 : 2);
  gunler.forEach((t, i) => {
    const x = sol + i * bant + bant / 2;
    if ((gunler.length - 1 - i) % adim === 0) {
      s.append(svg('text', { x, y: H - 8, 'text-anchor': 'middle', class: 'eksen', yazi: tarihOku(t).getDate() }));
    }
    const g = veriler[i];
    if (!g) return;
    const kisa = g.saat < S.ayar.kisaGece;
    const x0 = x - genislik / 2, y0 = y(g.saat), y1 = y(0), r = Math.min(4, genislik / 2, y1 - y0);
    const d = `M${x0},${y1} V${y0 + r} Q${x0},${y0} ${x0 + r},${y0} H${x0 + genislik - r} Q${x0 + genislik},${y0} ${x0 + genislik},${y0 + r} V${y1} Z`;
    s.append(svg('path', { d, class: `cubuk${kisa ? ' kisa' : ''}`, 'data-i': i }));
    if (kisa) s.append(svg('text', { x, y: y0 - 5, 'text-anchor': 'middle', class: 'isaret', yazi: '!' }));
  });

  if (!veriler.some(Boolean)) {
    s.append(svg('text', { x: W / 2, y: H / 2, 'text-anchor': 'middle', class: 'bos', yazi: 'Bu aralıkta kayıt yok' }));
  }

  gunler.forEach((t, i) => {
    if (!veriler[i]) return;
    const hedef = svg('rect', { x: sol + i * bant, y: ust, width: bant, height: H - ust - alt, fill: 'transparent' });
    const goster = () => ipucuGoster(veriler[i], i, s, kap, sol + i * bant + bant / 2, W);
    hedef.addEventListener('pointerenter', goster);
    hedef.addEventListener('pointerdown', goster);
    hedef.addEventListener('pointerleave', ipucuGizle);
    s.append(hedef);
  });
  kap.replaceChildren(s);
  ipucuGizle();
}

function ipucuGoster(g, i, s, kap, xSvg, W) {
  s.querySelectorAll('.cubuk').forEach(c => c.classList.toggle('secili', c.dataset.i === String(i)));
  const ip = $('ipucu');
  ip.replaceChildren(
    el('div', { yazi: kisaTarih(g.tarih) }),
    el('div', {}, el('b', { yazi: sureYaz(g.saat) }), ` · ${hhmm(g.yatis)} → ${hhmm(g.kalkis)}`),
    g.saat < S.ayar.kisaGece ? el('div', { yazi: '⚠️ sınırın altında' }) : null,
    g.not ? el('div', { yazi: g.not }) : null,
  );
  ip.hidden = false;
  const olcek = kap.clientWidth / W;
  const kart = kap.parentElement;
  let x = kap.offsetLeft + xSvg * olcek - ip.offsetWidth / 2;
  x = Math.max(8, Math.min(x, kart.clientWidth - ip.offsetWidth - 8));
  ip.style.left = `${x}px`;
  ip.style.top = `${kap.offsetTop - ip.offsetHeight + 6}px`;
}

function ipucuGizle() {
  $('ipucu').hidden = true;
  document.querySelectorAll('.cubuk.secili').forEach(c => c.classList.remove('secili'));
}

function uykuListesiCiz() {
  const liste = $('uyku-liste');
  const satirlar = [...S.uyku].reverse().map(g => el('li', {},
    el('div', { sinif: 'bilgi' },
      el('div', { sinif: 'bas', yazi: `${g.saat < S.ayar.kisaGece ? '⚠️ ' : ''}${kisaTarih(g.tarih)}` }),
      el('div', { sinif: 'ikinci', yazi: `${hhmm(g.yatis)} → ${hhmm(g.kalkis)}${g.kaynak && g.kaynak !== 'elle' ? ` · ${g.kaynak}` : ''}${g.not ? ` · ${g.not}` : ''}` })),
    el('span', { sinif: 'sure', yazi: sureYaz(g.saat) }),
    el('button', { sinif: 'kucuk-dugme', yazi: 'Düzenle', 'aria-label': `${g.tarih} düzenle`, onclick: () => geceDuzenle(g) }),
    el('button', { sinif: 'kucuk-dugme tehlike', yazi: 'Sil', 'aria-label': `${g.tarih} sil`, onclick: () => geceSil(g) }),
  ));
  liste.replaceChildren(...(satirlar.length ? satirlar : [el('li', { sinif: 'soluk', yazi: 'Henüz kayıt yok.' })]));
}

// ---------- uyku formu ----------

function hesapla() {
  const t = $('u-tarih').value, ya = $('u-yatis').value, ka = $('u-kalkis').value;
  if (!t || !ya || !ka) return null;
  const gun = tarihOku(t);
  const [ks, kd] = ka.split(':').map(Number), [ys, yd] = ya.split(':').map(Number);
  const kalkis = new Date(gun.getFullYear(), gun.getMonth(), gun.getDate(), ks, kd).getTime();
  let yatis = new Date(gun.getFullYear(), gun.getMonth(), gun.getDate(), ys, yd).getTime();
  if (yatis >= kalkis) yatis -= GUN;
  const saat = (kalkis - yatis) / SAAT;
  return { tarih: t, yatis, kalkis, saat: +saat.toFixed(2) };
}

function sureGoster() {
  const h = hesapla();
  $('u-sure').textContent = h ? `${hhmm(h.yatis)} (${kisaTarih(gunAnahtari(new Date(h.yatis)))}) → ${hhmm(h.kalkis)} = ${sureYaz(h.saat)}` : '';
}
['u-tarih', 'u-yatis', 'u-kalkis'].forEach(id => $(id).addEventListener('input', sureGoster));

function formSifirla() {
  duzenlenenGece = null;
  $('uyku-form').reset();
  $('u-tarih').value = gunAnahtari(new Date());
  $('u-tarih').max = gunAnahtari(new Date());
  $('uyku-form-baslik').textContent = 'Gece ekle';
  $('u-iptal').hidden = true;
  sureGoster();
}
$('u-iptal').addEventListener('click', formSifirla);

function geceDuzenle(g) {
  duzenlenenGece = g.tarih;
  $('u-tarih').value = g.tarih;
  $('u-yatis').value = hhmm(g.yatis);
  $('u-kalkis').value = hhmm(g.kalkis);
  $('u-not').value = g.not || '';
  $('uyku-form-baslik').textContent = `Düzenle: ${kisaTarih(g.tarih)}`;
  $('u-iptal').hidden = false;
  sureGoster();
  $('uyku-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function geceSil(g) {
  if (!confirm(`${kisaTarih(g.tarih)} kaydı silinsin mi?`)) return;
  const yedek = S.uyku;
  S.uyku = S.uyku.filter(x => x.tarih !== g.tarih);
  if (!(await guvenliKaydet('Silindi'))) S.uyku = yedek;
  ciz();
}

$('uyku-form').addEventListener('submit', async e => {
  e.preventDefault();
  const h = hesapla();
  if (!h) return;
  if (h.saat < 0.5 || h.saat > 16) return durum('Süre 30 dk ile 16 saat arasında olmalı.');
  const varmis = S.uyku.find(x => x.tarih === h.tarih);
  if (varmis && h.tarih !== duzenlenenGece && !confirm(`${kisaTarih(h.tarih)} için zaten kayıt var. Üzerine yazılsın mı?`)) return;
  const yedek = S.uyku;
  const not = $('u-not').value.trim();
  S.uyku = S.uyku.filter(x => x.tarih !== h.tarih && x.tarih !== duzenlenenGece);
  S.uyku.push({ ...h, kaynak: 'elle', ...(not ? { not } : {}) });
  if (await guvenliKaydet(`Kaydedildi: ${sureYaz(h.saat)}`)) formSifirla();
  else S.uyku = yedek;
  ciz();
});

// ---------- ilaçlar ----------

function ilacDurumu(i) {
  const bugun = gunAnahtari(new Date());
  if (i.bitis && i.bitis < bugun) return 'bitti';
  if (i.baslangic > bugun) return 'başlamadı';
  return '';
}

function ilacListesiCiz() {
  const satirlar = S.ilaclar.map(i => {
    const d = ilacDurumu(i);
    const sikl = i.kacGundeBir > 1 ? (i.kacGundeBir === 7 ? 'haftada bir' : `${i.kacGundeBir} günde bir`) : 'her gün';
    const tarih = `${kisaTarih(i.baslangic)}${i.bitis ? ` – ${kisaTarih(i.bitis)}` : ' →'}`;
    return el('li', { sinif: d === 'bitti' ? 'bitti' : '' },
      el('div', { sinif: 'bilgi' },
        el('div', { sinif: 'bas', yazi: `${i.ad}${d ? ` (${d})` : ''}` }),
        el('div', { sinif: 'ikinci', yazi: [i.doz, `${sikl} ${i.saatler.join(', ')}`, tarih, i.not].filter(Boolean).join(' · ') })),
      el('button', { sinif: 'kucuk-dugme', yazi: 'Düzenle', onclick: () => ilacDuzenle(i) }),
      el('button', { sinif: 'kucuk-dugme tehlike', yazi: 'Sil', onclick: () => ilacSil(i) }));
  });
  $('ilac-liste').replaceChildren(...(satirlar.length ? satirlar : [el('li', { sinif: 'soluk', yazi: 'Henüz ilaç yok.' })]));
}

function ilacFormSifirla() {
  duzenlenenIlac = null;
  $('ilac-form').reset();
  $('i-bas').value = gunAnahtari(new Date());
  $('ilac-form-baslik').textContent = 'İlaç ekle';
  $('i-iptal').hidden = true;
}
$('i-iptal').addEventListener('click', ilacFormSifirla);

function ilacDuzenle(i) {
  duzenlenenIlac = i.id;
  $('i-ad').value = i.ad; $('i-doz').value = i.doz || ''; $('i-saatler').value = i.saatler.join(', ');
  $('i-bas').value = i.baslangic; $('i-bit').value = i.bitis || ''; $('i-aralik').value = i.kacGundeBir;
  $('i-not').value = i.not || '';
  $('ilac-form-baslik').textContent = `Düzenle: ${i.ad}`;
  $('i-iptal').hidden = false;
  $('ilac-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function ilacSil(i) {
  if (!confirm(`${i.ad} silinsin mi? Hatırlatmaları da durur.`)) return;
  const yedek = S.ilaclar;
  S.ilaclar = S.ilaclar.filter(x => x.id !== i.id);
  if (!(await guvenliKaydet('Silindi'))) S.ilaclar = yedek;
  ciz();
}

$('ilac-form').addEventListener('submit', async e => {
  e.preventDefault();
  const saatler = $('i-saatler').value.split(/[,\s]+/).filter(Boolean).map(s => {
    const m = s.match(/^(\d{1,2})[:.](\d{2})$/);
    return m && +m[1] < 24 && +m[2] < 60 ? `${iki(+m[1])}:${m[2]}` : null;
  });
  if (!saatler.length || saatler.includes(null)) return durum('Saatleri 09:00, 21:00 şeklinde yaz.');
  const bit = $('i-bit').value;
  if (bit && bit < $('i-bas').value) return durum('Bitiş başlangıçtan önce olamaz.');
  const kayit = {
    id: duzenlenenIlac || crypto.randomUUID(),
    ad: $('i-ad').value.trim(),
    doz: $('i-doz').value.trim(),
    saatler: [...new Set(saatler)].sort(),
    baslangic: $('i-bas').value,
    ...(bit ? { bitis: bit } : {}),
    kacGundeBir: Math.max(1, Math.round(+$('i-aralik').value || 1)),
    not: $('i-not').value.trim(),
  };
  const yedek = S.ilaclar;
  S.ilaclar = [...S.ilaclar.filter(x => x.id !== kayit.id), kayit];
  if (await guvenliKaydet(`${kayit.ad} kaydedildi`)) ilacFormSifirla();
  else S.ilaclar = yedek;
  ciz();
});

// ---------- ayarlar ----------

function ayarlariDoldur() {
  $('a-kisa').value = S.ayar.kisaGece;
  $('a-uc').value = S.ayar.ucGunOrtalama;
  $('a-dusus').value = S.ayar.haftalikDusus;
  $('a-hedef').value = S.ayar.hedef;
}

$('ayar-form').addEventListener('submit', async e => {
  e.preventDefault();
  const yedek = S.ayar;
  S.ayar = { kisaGece: +$('a-kisa').value, ucGunOrtalama: +$('a-uc').value, haftalikDusus: +$('a-dusus').value, hedef: +$('a-hedef').value };
  if (!(await guvenliKaydet('Ayarlar kaydedildi'))) S.ayar = yedek;
  ciz();
});

$('kilitle').addEventListener('click', kilitle);
$('parola-degis').addEventListener('click', () => kilitGoster('degis'));
$('cikis').addEventListener('click', async () => {
  if (confirm('Çıkış yapılsın ve bu cihazdaki kayıtlı anahtar silinsin mi?')) await cikis();
});
$('indir').addEventListener('click', () => {
  if (!confirm('Yedek dosyası ŞİFRESİZ olur. Güvenli bir yerde sakla. İndirilsin mi?')) return;
  const url = URL.createObjectURL(new Blob([JSON.stringify(S, null, 2)], { type: 'application/json' }));
  el('a', { href: url, download: `saglik-yedek-${gunAnahtari(new Date())}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
