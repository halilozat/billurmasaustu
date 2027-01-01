// Telefona fırlatma: dosyalar yalnızca bilgisayarla aradaki şifreli WebRTC kanalından gider.
// Aktarim ağ tarafıdır (testlerde tek başına çalışır), Firlat ekrandaki kartları yönetir.
import { Ozet } from './ozet.js';

/** Bilgisayardan gelen dosya telefonda bellekte tutulur, bu yüzden sınırı düşüktür. */
export const EN_BUYUK = 50 * 1024 * 1024;
/** Bilgisayara giden dosya parça parça okunur. */
export const EN_BUYUK_GIDEN = 4 * 1024 * 1024 * 1024 - 1;
const OKUMA = 1024 * 1024;
const PARCA = 16 * 1024;
// Tarayıcı kanallar arasında sırayla gönderir; el iletileri bu tamponu beklemez.
const DOLU = 1024 * 1024;
const SABIR = 30000;
// Son parçadan sonra bilgisayar büyük dosyayı diske indirir.
const DISK_SABRI = 180000;

export const NEDEN = {
  buyuk: 'Dosya çok büyük.',
  bozuk: 'Dosya bozuk geldi. Yeniden dene.',
  disk: 'Bilgisayar dosyayı kaydedemedi.',
  tur: 'Bu dosya gönderilemez.',
  kapali: 'Bilgisayarda “Telefondan dosya al” kapalı.',
  vazgecildi: 'Vazgeçildi.',
  mesgul: 'Önceki dosya bitsin, sonra yeniden dene.',
  zaman: 'Aktarım çok uzun sürdü.',
  baglanti: 'Bilgisayar bağlantısı koptu.',
  okunamadi: 'Dosya okunamadı.',
};
const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', heif: 'image/heif', avif: 'image/avif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff', dng: 'image/x-adobe-dng', pdf: 'application/pdf', txt: 'text/plain', zip: 'application/zip', mp4: 'video/mp4', mov: 'video/quicktime', mp3: 'audio/mpeg', m4a: 'audio/mp4', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
const uzanti = (ad) => /\.([^.]{1,10})$/.exec(ad)?.[1].toLowerCase() ?? '';
export const mime = (ad) => MIME[uzanti(ad)] ?? 'application/octet-stream';
export const adTemizle = (ad) => String(ad).split(/[/\\]/).pop().replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2069]/g, '').replace(/^[ .]+/, '').slice(0, 160) || 'Dosya';

// Bazı seçiciler uzantısız ad verir; bilgisayar dosyayı uzantısından tanır.
export function dosyaAdi(dosya) {
  const ad = adTemizle(dosya.name);
  if (uzanti(ad)) return ad;
  const u = Object.keys(MIME).find((k) => MIME[k] === dosya.type);
  return u ? `${ad}.${u}` : ad;
}
const ozet = async (veri) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', veri)), (b) => b.toString(16).padStart(2, '0')).join('');

export class Aktarim {
  // olay: { geliyor(ad, oran), geldi(ad, blob), gelmedi(neden) }
  constructor(olay) {
    this.olay = olay;
    this.no = 1;
    this.kanal = this.giden = this.gelen = null;
  }
  get acik() {
    return this.kanal?.readyState === 'open';
  }
  ac(kanal) {
    this.kanal = kanal;
    kanal.bufferedAmountLowThreshold = DOLU / 2;
    kanal.onbufferedamountlow = () => this.giden?.devam?.();
  }
  kapa() {
    this.kanal = null;
    this.giden?.birak('baglanti');
    this.#gelenBirak('baglanti');
  }
  #yolla(i) {
    if (this.acik) this.kanal.send(JSON.stringify(i));
  }

  /** Bilgisayar dosyayı kaydedip doğrulayınca tamamlanır; olmazsa `NEDEN` anahtarıyla reddedilir. */
  async gonder(dosya, ad, ilerleme = () => {}) {
    if (!this.acik) throw 'baglanti';
    if (this.giden) throw 'mesgul';
    if (dosya.size > EN_BUYUK_GIDEN) throw 'buyuk';
    const g = (this.giden = { no: (this.no += 2), bitti: false });
    const son = new Promise((tamam, ret) => {
      g.tamam = tamam;
      g.birak = ret;
    });
    const canli = (sabir = SABIR) => {
      clearTimeout(g.saat);
      g.saat = setTimeout(() => {
        this.#yolla({ k: 'iptal', no: g.no, neden: 'zaman' });
        g.birak('zaman');
      }, sabir);
    };
    canli();
    this.#akit(g, dosya, ad, ilerleme, canli).catch(() => {
      this.#yolla({ k: 'iptal', no: g.no, neden: 'okunamadi' });
      g.birak('okunamadi');
    });
    try {
      await son;
    } finally {
      clearTimeout(g.saat);
      g.bitti = true;
      g.devam?.();
      this.giden = null;
    }
  }
  async #akit(g, dosya, ad, ilerleme, canli) {
    const kanal = this.kanal;
    const o = new Ozet();
    const boy = dosya.size;
    this.#yolla({ k: 'basla', no: g.no, ad, boy });
    for (let bas = 0; bas < boy; bas += OKUMA) {
      const veri = new Uint8Array(await dosya.slice(bas, Math.min(boy, bas + OKUMA)).arrayBuffer());
      o.ekle(veri);
      for (let yer = 0; yer < veri.length; yer += PARCA) {
        while (kanal.bufferedAmount > DOLU && !g.bitti) await new Promise((r) => (g.devam = r));
        if (g.bitti || kanal.readyState !== 'open') return;
        const p = veri.subarray(yer, yer + PARCA);
        const paket = new Uint8Array(p.length + 4);
        new DataView(paket.buffer).setUint32(0, g.no, true);
        paket.set(p, 4);
        kanal.send(paket);
        canli();
      }
      ilerleme((bas + veri.length) / boy);
    }
    if (g.bitti) return;
    canli(DISK_SABRI);
    this.#yolla({ k: 'bitti', no: g.no, ozet: o.metin() });
  }
  vazgec() {
    if (!this.giden) return;
    this.#yolla({ k: 'iptal', no: this.giden.no, neden: 'vazgecildi' });
    this.giden.birak('vazgecildi');
  }

  #gelenBirak(neden, haberVer = false) {
    const g = this.gelen;
    if (!g) return;
    clearTimeout(g.saat);
    this.gelen = null;
    if (haberVer) this.#yolla({ k: 'iptal', no: g.no, neden });
    this.olay.gelmedi(neden);
  }
  mesaj(veri) {
    if (typeof veri !== 'string') return this.#parca(veri);
    let i;
    try {
      i = JSON.parse(veri);
    } catch {
      return;
    }
    if (!i || !Number.isInteger(i.no)) return;
    if (i.k === 'basla' && i.no % 2 === 0) {
      const ret = this.gelen ? 'mesgul' : !(Number.isInteger(i.boy) && i.boy >= 0 && i.boy <= EN_BUYUK) ? 'buyuk' : null;
      if (ret) return this.#yolla({ k: 'iptal', no: i.no, neden: ret });
      this.gelen = { no: i.no, ad: adTemizle(i.ad), boy: i.boy, alinan: 0, parcalar: [] };
      this.#bekle();
      this.olay.geliyor(this.gelen.ad, 0);
    } else if (i.k === 'bitti' && this.gelen?.no === i.no && !this.gelen.son) {
      this.gelen.son = true;
      this.#dogrula(this.gelen, String(i.ozet));
    } else if (i.k === 'alindi' && this.giden?.no === i.no) this.giden.tamam();
    else if (i.k === 'iptal') {
      const neden = Object.hasOwn(NEDEN, i.neden) ? i.neden : 'bozuk';
      if (this.giden?.no === i.no) this.giden.birak(neden);
      else if (this.gelen?.no === i.no) this.#gelenBirak(neden);
    }
  }
  #bekle() {
    clearTimeout(this.gelen.saat);
    this.gelen.saat = setTimeout(() => this.#gelenBirak('zaman', true), SABIR);
  }
  #parca(ham) {
    const g = this.gelen;
    if (!g || g.son || ham.byteLength <= 4 || new DataView(ham).getUint32(0, true) !== g.no) return;
    g.alinan += ham.byteLength - 4;
    // Bildirilen boya güvenilmez; sınır alırken uygulanır.
    if (g.alinan > EN_BUYUK || g.alinan > g.boy) return this.#gelenBirak(g.alinan > EN_BUYUK ? 'buyuk' : 'bozuk', true);
    g.parcalar.push(new Uint8Array(ham, 4));
    this.#bekle();
    this.olay.geliyor(g.ad, g.alinan / g.boy);
  }
  async #dogrula(g, beklenen) {
    const blob = new Blob(g.parcalar, { type: mime(g.ad) });
    const saglam = g.alinan === g.boy && (await ozet(await blob.arrayBuffer())) === beklenen;
    if (this.gelen !== g) return;
    if (!saglam) return this.#gelenBirak('bozuk', true);
    clearTimeout(g.saat);
    this.gelen = null;
    this.#yolla({ k: 'alindi', no: g.no });
    this.olay.geldi(g.ad, blob);
  }
}

const boyYaz = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toLocaleString('tr', { maximumFractionDigits: 1 })} MB`);
const oge = (ad, sinif, yazi) => {
  const e = document.createElement(ad);
  if (sinif) e.className = sinif;
  if (yazi) e.textContent = yazi;
  return e;
};
const sakin = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Kart üstten düşer, sönümlü bir yayla yumuşakça oturur. */
function dusur(kart) {
  if (sakin()) return kart.animate([{ opacity: 0 }, { opacity: 1 }], 250);
  const kareler = [];
  for (let i = 0; i <= 40; i++) {
    const t = i / 40;
    const y = Math.exp(-6.5 * t) * Math.cos(8.5 * t) * (1 - t);
    kareler.push({ transform: `translateY(${-105 * y}vh) rotate(${-9 * y}deg)` });
  }
  return kart.animate(kareler, { duration: 1100 });
}

export class Firlat {
  /** kap: kartların konduğu öğe; sec: dosya girdisi; donus: seçiciden dönünce çağrılır. */
  constructor(kap, sec, donus) {
    this.kap = kap;
    this.hap = oge('div', 'hap');
    this.hap.setAttribute('role', 'status');
    this.hapYazi = oge('span');
    this.hapDur = oge('button', 'ikincil', 'Vazgeç');
    this.hapDur.type = 'button';
    this.hapDur.onclick = () => this.aktarim.vazgec();
    this.hap.append(this.hapYazi, this.hapDur);
    this.hap.hidden = true;
    kap.append(this.hap);
    this.seciyor = false;
    this.aktarim = new Aktarim({
      geliyor: (ad, oran) => this.#yaz(`${ad} geliyor… %${Math.round(oran * 100)}`),
      geldi: (ad, blob) => {
        this.hap.hidden = true;
        this.#alinan(ad, blob);
      },
      gelmedi: (neden) => this.#yaz(`Dosya alınamadı. ${NEDEN[neden]}`, 4000),
    });
    sec.onchange = () => {
      const d = [...sec.files];
      sec.value = '';
      donus();
      if (d.length) this.#secildi(d);
    };
    sec.addEventListener('cancel', donus);
  }
  #yaz(yazi, sure = 0, durur = false) {
    clearTimeout(this.saat);
    this.hapYazi.textContent = yazi;
    this.hapDur.hidden = !durur;
    this.hap.hidden = false;
    if (sure) this.saat = setTimeout(() => (this.hap.hidden = true), sure);
  }
  #kart(ad, blob) {
    const kart = oge('section', 'kart');
    const adres = URL.createObjectURL(blob);
    const simge = () => {
      const s = oge('div', 'dosya-simge', uzanti(ad).slice(0, 4).toUpperCase() || 'DOSYA');
      s.setAttribute('aria-hidden', 'true');
      return s;
    };
    if (mime(ad).startsWith('image/')) {
      const r = oge('img');
      r.alt = '';
      r.draggable = false;
      r.onerror = () => r.replaceWith(simge());
      r.src = adres;
      kart.append(r);
    } else kart.append(simge());
    kart.append(oge('p', 'ad', ad), oge('p', 'boy', boyYaz(blob.size)));
    const kapat = () => {
      kart.remove();
      // İndirme sürüyorsa adres hemen geçersiz kalmasın.
      setTimeout(() => URL.revokeObjectURL(adres), 60000);
    };
    return { kart, adres, kapat };
  }

  #alinan(ad, blob) {
    const { kart, adres, kapat } = this.#kart(ad, blob);
    const kaydet = oge('button', 'kaydet', 'Kaydet');
    const kapa = oge('button', 'ikincil', 'Kapat');
    kaydet.type = kapa.type = 'button';
    const dosya = new File([blob], ad, { type: blob.type });
    const paylasir = !!navigator.canShare?.({ files: [dosya] });
    const indir = () => {
      const a = oge('a');
      a.href = adres;
      a.download = ad;
      kart.append(a);
      a.click();
      a.remove();
    };
    kaydet.onclick = () => {
      if (!paylasir) return indir();
      navigator.share({ files: [dosya] }).catch((e) => e.name !== 'AbortError' && indir());
    };
    kapa.onclick = kapat;
    if (paylasir) kart.append(oge('p', 'not', blob.type.startsWith('image/') ? 'Açılan menüden “Resmi Kaydet”i seç.' : 'Açılan menüden “Dosyalar’a Kaydet”i seç.'));
    kart.append(kaydet, kapa);
    this.kap.append(kart);
    // Bellek dolmasın: en çok beş kart bekler.
    const kartlar = this.kap.querySelectorAll('.kart.gelen');
    if (kartlar.length >= 5) kartlar[0].querySelector('.ikincil').click();
    kart.classList.add('gelen');
    dusur(kart);
  }

  /** Dosyaları sırayla yollar; biri gidemezse ötekiler sürer. */
  async #hepsiniYolla(liste) {
    const n = liste.length;
    let gitti = 0;
    let hata = null;
    for (const [i, d] of liste.entries()) {
      const on = n > 1 ? `${i + 1}/${n} ` : '';
      try {
        await this.aktarim.gonder(d, dosyaAdi(d), (o) => this.#yaz(`${on}Gönderiliyor… %${Math.round(o * 100)}`, 0, true));
        gitti++;
      } catch (neden) {
        hata = neden;
        if (['vazgecildi', 'baglanti', 'kapali', 'disk'].includes(neden)) break;
      }
    }
    const bitti = n > 1 ? `${gitti}/${n} dosya bilgisayara kaydedildi.` : 'Bilgisayara kaydedildi';
    this.#yaz(hata === null ? bitti : `${gitti ? bitti : 'Gönderilemedi.'} ${NEDEN[hata] ?? ''}`, hata === null ? 3000 : 5000);
  }

  #secildi(liste) {
    const buyukVar = liste.some((d) => d.size > EN_BUYUK_GIDEN);
    liste = liste.filter((d) => d.size <= EN_BUYUK_GIDEN);
    if (!liste.length) return this.#yaz(NEDEN.buyuk, 4000);
    if (buyukVar) this.#yaz('Çok büyük olanlar ayrıldı.', 4000);
    this.birak?.();
    const { kart, kapat } = this.#kart(dosyaAdi(liste[0]), liste[0]);
    if (liste.length > 1) {
      kart.classList.add('coklu');
      kart.querySelector('.ad').textContent = `${liste.length} dosya`;
      kart.querySelector('.boy').textContent = boyYaz(liste.reduce((t, d) => t + d.size, 0));
    }
    const ipucu = oge('p', 'not', '↑ Yukarı kaydır, bilgisayara fırlat');
    const vazgec = oge('button', 'ikincil', 'Vazgeç');
    vazgec.type = 'button';
    kart.classList.add('giden');
    kart.append(ipucu, vazgec);
    this.kap.append(kart);
    this.seciyor = true;
    this.birak = vazgec.onclick = () => {
      this.seciyor = false;
      this.birak = null;
      kapat();
    };
    kart.animate([{ transform: 'translateY(40vh) scale(.9)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,.9,.3,1)' });

    let bas = null;
    let iz = [];
    let dy = 0;
    kart.onpointerdown = (e) => {
      if (e.target === vazgec || bas !== null) return;
      bas = e.clientY;
      iz = [[e.timeStamp, e.clientY]];
      kart.setPointerCapture(e.pointerId);
    };
    kart.onpointermove = (e) => {
      if (bas === null) return;
      iz = [...iz.filter((i) => e.timeStamp - i[0] < 100), [e.timeStamp, e.clientY]];
      dy = e.clientY - bas;
      if (dy > 0) dy *= 0.25;
      kart.style.transform = `translateY(${dy}px) rotate(${dy / 60}deg)`;
    };
    const geri = (yazi) => {
      if (yazi) ipucu.textContent = yazi;
      kart.animate([{ transform: kart.style.transform || 'none' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,1.4,.4,1)' });
      kart.style.transform = '';
      dy = 0;
    };
    kart.onpointercancel = () => {
      if (bas !== null) geri();
      bas = null;
    };
    kart.onpointerup = async () => {
      if (bas === null) return;
      bas = null;
      const [a, b] = [iz[0], iz.at(-1)];
      const hiz = (b[1] - a[1]) / Math.max(16, b[0] - a[0]);
      if (!((hiz < -0.5 && dy < -30) || dy < -innerHeight * 0.3)) return geri();
      if (!this.aktarim.acik) return geri('Bilgisayar bağlı değil. Bağlanınca yeniden kaydır.');
      if (this.aktarim.giden) return geri(NEDEN.mesgul);
      const sure = Math.min(450, Math.max(180, innerHeight / Math.max(1.5, -hiz)));
      this.#yaz('Gönderiliyor…', 0, true);
      const gonderim = this.#hepsiniYolla(liste);
      kart.style.pointerEvents = 'none';
      const ucus = kart.animate([{ transform: kart.style.transform }, { transform: `translateY(-120vh) rotate(${dy / 25}deg)` }], { duration: sure, easing: 'ease-in', fill: 'forwards' });
      this.seciyor = false;
      this.birak = null;
      await ucus.finished.catch(() => {});
      kapat();
      await gonderim;
    };
  }
}
