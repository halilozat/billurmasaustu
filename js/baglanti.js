// Bilgisayara doğrudan WebRTC veri kanalı kurar, koparsa kendiliğinden yeniden dener.
import { STUN, SUNUCULAR } from '../ayar.js';
import { b64, b64Coz, kodCoz, odaKur, rastgele } from './sifre.js';
import { Tanistirici } from './mqtt.js';

const ANAHTAR = 'avuc.oturum';
const uyku = (ms) => new Promise((r) => setTimeout(r, ms));

// Karekoddan gelen ya da bu sekmede süren oturumun bilgisi. Yalnız sekme açıkken saklanır.
export function kimlikBul(depo = sessionStorage, yer = location, gecmis = history) {
  const kod = kodCoz(yer.hash);
  if (yer.hash) gecmis.replaceState(null, '', yer.pathname + yer.search);
  if (kod) {
    const k = { tur: 'kod', sir: b64(kod.sir), bitis: kod.bitis, sunucular: kod.sunucular, id: b64(rastgele(12)), n: 0 };
    depo.setItem(ANAHTAR, JSON.stringify(k));
    return k;
  }
  try {
    const k = JSON.parse(depo.getItem(ANAHTAR));
    return k && b64Coz(k.sir)?.length === 32 ? k : null;
  } catch {
    return null;
  }
}

/** Bilgisayardan gelen durum: her alan açık/kapalı ya da (özellik yoksa) null. */
export function kumandaOku(i) {
  const uclu = (v) => (typeof v === 'boolean' ? v : null);
  return { arayuz: i.arayuz === true, yercekimi: uclu(i.yercekimi), kara_delik: uclu(i.kara_delik), topla: uclu(i.topla), dosya: i.dosya === true, kamera: i.kamera === true };
}

export class Baglanti {
  // durum: 'baglaniyor' | 'bagli' | 'yeniden' | 'suresi_doldu' | 'kullanildi' | 'bitti'
  constructor(kimlik, { durum, kumanda, gorsel, dosya, depo = sessionStorage }) {
    this.k = kimlik;
    this.kumandaBildir = kumanda;
    this.gorselBildir = gorsel;
    this.dosya = dosya;
    this.durumBildir = durum;
    this.depo = depo;
    this.sira = 0;
    this.nesil = 0;
    this.calisiyor = false;
  }
  #kaydet() {
    this.depo.setItem(ANAHTAR, JSON.stringify(this.k));
  }
  #bitir(durum) {
    this.calisiyor = false;
    this.#temizle();
    this.depo.removeItem(ANAHTAR);
    this.durumBildir(durum);
  }
  #temizle() {
    clearInterval(this.nabiz);
    this.tanistirici?.kapat();
    this.tanistirici = null;
    this.pc?.close();
    this.pc = this.kanal = null;
    this.dosya?.kapa();
  }
  get bagli() {
    return this.kanal?.readyState === 'open';
  }

  async basla() {
    if (this.calisiyor) return;
    this.calisiyor = true;
    let bekle = 0;
    this.durumBildir(this.k.tur === 'kod' ? 'baglaniyor' : 'yeniden');
    while (this.calisiyor) {
      const sonuc = await this.#dene().catch((e) => (console.warn('deneme', e), 'olmadi'));
      this.#temizle();
      if (!this.calisiyor) return;
      if (sonuc === 'suresi_doldu' || sonuc === 'kullanildi' || sonuc === 'bitti') return this.#bitir(sonuc);
      this.durumBildir('yeniden');
      bekle = sonuc === 'koptu' ? 0 : Math.min(bekle + 1000, 5000);
      this.atla = null;
      await Promise.race([uyku(bekle), new Promise((r) => (this.atla = r))]);
    }
  }

  // Bir bağlantı denemesi; bağlantı kopana ya da vazgeçilene kadar sürer.
  async #dene() {
    const nesil = ++this.nesil;
    const oda = await odaKur(b64Coz(this.k.sir));
    const pc = (this.pc = new RTCPeerConnection({ iceServers: [{ urls: STUN }] }));
    const kanal = pc.createDataChannel('avuc', { ordered: true });
    // Dosyalar ayrı kanaldan gider; el ve eğim iletileri onları beklemez.
    const dosya = pc.createDataChannel('dosya', { ordered: true });
    dosya.binaryType = 'arraybuffer';
    dosya.onopen = () => this.dosya?.ac(dosya);
    dosya.onmessage = (e) => {
      this.sonAlis = performance.now();
      this.dosya?.mesaj(e.data);
    };
    let bitti;
    const son = new Promise((r) => (bitti = r));
    this.kes = bitti;

    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((r) => {
      if (pc.iceGatheringState === 'complete') return r();
      pc.addEventListener('icegatheringstatechange', () => pc.iceGatheringState === 'complete' && r());
      setTimeout(r, 1500);
    });
    if (nesil !== this.nesil || !this.calisiyor) return 'olmadi';

    this.k.n = Math.max(this.k.n + 1, Date.now());
    this.#kaydet();
    const { id, n } = this.k;
    const teklif = await oda.kapat({ k: 'teklif', id, n, sdp: pc.localDescription.sdp });
    let yanitlandi = false;
    const t = (this.tanistirici = new Tanistirici(this.k.sunucular ?? SUNUCULAR, {
      dinle: oda.gelen,
      yaz: oda.giden,
      hazir: (ws) => !yanitlandi && t.yayinla(teklif, ws),
      gelince: async (ham) => {
        const y = await oda.ac(ham);
        if (!y || y.id !== id || y.n !== n || yanitlandi) return;
        yanitlandi = true;
        if (y.k === 'ret') return bitti(y.neden === 'suresi_doldu' ? 'suresi_doldu' : 'kullanildi');
        if (y.k === 'yanit') await pc.setRemoteDescription({ type: 'answer', sdp: y.sdp }).catch(() => bitti('olmadi'));
      },
    }));
    const tekrar = setInterval(() => !yanitlandi && t.yayinla(teklif), 2500);
    const sinir = setTimeout(() => bitti('olmadi'), 20000);

    kanal.onopen = () => {
      clearTimeout(sinir);
      clearInterval(tekrar);
      this.tanistirici?.kapat();
      this.kanal = kanal;
      this.sonAlis = performance.now();
      this.nabiz = setInterval(() => {
        if (performance.now() - this.sonAlis > 7000) return bitti('koptu');
        this.yolla({ k: 'ping', t: performance.now() });
      }, 2500);
      this.durumBildir('bagli');
    };
    kanal.onclose = () => bitti('koptu');
    pc.onconnectionstatechange = () => ['failed', 'closed'].includes(pc.connectionState) && bitti(this.kanal ? 'koptu' : 'olmadi');
    kanal.onmessage = (e) => {
      const alis = performance.now();
      let i;
      try {
        i = JSON.parse(e.data);
      } catch {
        return;
      }
      this.sonAlis = alis;
      if (i.k === 'ping') this.yolla({ k: 'pong', t: i.t, r: alis });
      else if (i.k === 'kumanda') this.kumandaBildir(kumandaOku(i));
      else if (i.k === 'gorsel') this.#gorsel(i);
      else if (i.k === 'hosca') bitti('bitti');
      else if (i.k === 'oturum' && b64Coz(i.s)?.length === 32) {
        this.k = { ...this.k, tur: 'oturum', sir: i.s };
        this.#kaydet();
        this.yolla({ k: 'oturum_tamam' });
      }
    };
    try {
      return await son;
    } finally {
      clearTimeout(sinir);
      clearInterval(tekrar);
    }
  }

  // Resim parçalar hâlinde sırayla gelir.
  #gorsel({ i, n, v }) {
    if (!(Number.isInteger(n) && n > 0 && n <= 64 && Number.isInteger(i))) return;
    if (i === 0) this.parcalar = [];
    const b = b64Coz(String(v));
    if (!b || this.parcalar?.length !== i) return (this.parcalar = null);
    this.parcalar.push(b);
    if (i === n - 1) {
      this.gorselBildir(new Blob(this.parcalar));
      this.parcalar = null;
    }
  }

  yolla(nesne) {
    if (this.bagli) this.kanal.send(JSON.stringify(nesne));
  }

  hareket({ g, x, y, c, t }) {
    const yuvarla = (v) => Math.round(Math.min(1, Math.max(0, v)) * 1000) / 1000;
    this.yolla({ k: 'hareket', g, x: yuvarla(x), y: yuvarla(y), c: yuvarla(c), n: ++this.sira, t, s: performance.now() });
  }

  // Sayfa öne geldiğinde: iOS arka planda bağlantıyı dondurmuş olabilir.
  uyandi() {
    if (this.bagli && performance.now() - this.sonAlis > 4000) this.kes?.('koptu');
    this.atla?.();
  }
  // Sayfa gizlenirken: bilgisayar hemen beklemeye geçsin.
  ayril() {
    this.pc?.close();
  }
  bitir() {
    this.yolla({ k: 'hosca' });
    setTimeout(() => this.#bitir('bitti'), 60);
  }
}
