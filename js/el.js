// El noktalarından yumruk/açık kararı ve art arda kareyle doğrulama. Kamera ya da DOM gerekmez.
import { ACIK_KARE, EN_AZ_GUVEN, YUMRUK_KARE } from '../ayar.js';

const PARMAK = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];
const uzak = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
const sinirla = (v) => Math.min(1, Math.max(0, v));

// Bir parmağın 0 (kapalı) ile 1 (düz) arası açıklığı: uç, kök eklemden ne kadar uzaklaşmış?
function aciklik(n, [kok, orta, ust, uc]) {
  const boy = uzak(n[kok], n[orta]) + uzak(n[orta], n[ust]) + uzak(n[ust], n[uc]);
  const duzluk = uzak(n[kok], n[uc]) / (boy || 1);
  const erim = uzak(n[0], n[uc]) / (uzak(n[0], n[kok]) || 1);
  return sinirla((duzluk - 0.45) / 0.45) * 0.5 + sinirla((erim - 1.05) / 0.6) * 0.5;
}

/**
 * @param noktalar ekrana göre 21 nokta (0..1)
 * @param dunya varsa metrik 3B noktalar; elin duruş açısından daha az etkilenir
 * @returns {{g:'yumruk'|'acik'|null,c:number,x:number,y:number}|null}
 */
export function siniflandir(noktalar, dunya, elGuveni = 1, oran = 1) {
  if (!noktalar || noktalar.length !== 21) return null;
  const ekran = noktalar.map((p) => ({ x: p.x * oran, y: p.y, z: (p.z ?? 0) * oran }));
  const avuc = uzak({ ...ekran[0], z: 0 }, { ...ekran[9], z: 0 });
  const x = (noktalar[0].x + noktalar[5].x + noktalar[17].x) / 3;
  const y = (noktalar[0].y + noktalar[5].y + noktalar[17].y) / 3;
  // Arka plandaki uzak eller sayılmaz.
  if (avuc < 0.05) return { g: null, c: 0, x, y };
  const a = PARMAK.map((p) => aciklik(dunya?.length === 21 ? dunya : ekran, p));
  const enAz = Math.min(...a);
  const enCok = Math.max(...a);
  const ort = (a[0] + a[1] + a[2] + a[3]) / 4;
  let g = null;
  let c = 0;
  if (enCok < 0.42 && ort < 0.32) {
    g = 'yumruk';
    c = sinirla(0.6 + (0.32 - ort) * 1.6);
  } else if (enAz > 0.6 && ort > 0.7) {
    g = 'acik';
    c = sinirla(0.6 + (ort - 0.7) * 1.6);
  }
  return { g, c: c * sinirla(elGuveni), x, y };
}

export class Dogrulayici {
  constructor({ yumruk = YUMRUK_KARE, acik = ACIK_KARE, guven = EN_AZ_GUVEN } = {}) {
    this.gerekli = { yumruk, acik };
    this.guven = guven;
    this.sifirla();
  }
  sifirla() {
    this.onayli = null;
    this.aday = null;
    this.sayi = 0;
    this.sonGorulme = -Infinity;
  }
  /** Her kare için çağrılır. Yeni bir durum doğrulanınca onu, yoksa null döndürür. */
  kare(sonuc, t) {
    if (sonuc) this.sonGorulme = t;
    else if (t - this.sonGorulme > 700) this.onayli = null;
    const g = sonuc && sonuc.c >= this.guven ? sonuc.g : null;
    if (!g || g === this.onayli) {
      this.aday = null;
      this.sayi = 0;
      return null;
    }
    // Uzun bir boşluktan sonra gelen kareler "art arda" sayılmaz.
    if (g !== this.aday || t - this.oncekiT > 350) {
      this.aday = g;
      this.sayi = 0;
      this.ilkT = t;
    }
    this.sayi++;
    this.oncekiT = t;
    if (this.sayi < this.gerekli[g]) return null;
    this.onayli = g;
    this.aday = null;
    this.sayi = 0;
    return { g, t: this.ilkT, x: sonuc.x, y: sonuc.y, c: sonuc.c };
  }
}
