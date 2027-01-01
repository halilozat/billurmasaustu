import { Baglanti, kimlikBul } from './baglanti.js';
import { Firlat } from './firlat.js';
import { Kamera } from './kamera.js';
import { Sahne } from './sahne.js';
import { uyanikTut } from './uyanik.js';
import { Egim } from './yercekimi.js';

const $ = (id) => document.getElementById(id);
const govde = document.body;
const kimlik = kimlikBul();
let bag = null;
let durum = 'baglaniyor';
// Bilgisayarın son bildirdiği durum; null olan özelliğin düğmesi gösterilmez.
let pc = { arayuz: false, yercekimi: null, kara_delik: null, topla: null, dosya: false, kamera: false };
let gorselAdresi = null;
let bekle = 0;

const titret = (ms) => navigator.vibrate?.(ms);
const komut = (is, acik) => bag?.yolla({ k: 'kumanda', is, acik });
const egim = new Egim((i) => bag?.yolla(i));
const firlat = new Firlat($('firlat'), $('foto'), geriGel);
const kamera = new Kamera($('kamera'), () => (firlat.seciyor ? null : bag), () => !!pc.yercekimi);
const sahne = new Sahne($('sahne'), $('mini'), {
  // Parmak değer değmez bilgisayar geçişi hazırlar; bırakınca beklenmez.
  basladi: () => komut('hazirla', true),
  karar(acik) {
    komut('arayuz', acik);
    titret(14);
    pc = { ...pc, arayuz: acik };
    yaz();
    // Bilgisayar yapamadıysa (ör. tam ekran oyun) küçük masaüstü gerçek yerine döner.
    clearTimeout(bekle);
    bekle = setTimeout(() => komutSonucu(), 2500);
  },
});
let sonBildirilen = pc;
function komutSonucu() {
  pc = sonBildirilen;
  sahne.durum(pc.arayuz);
  yaz();
}

const DURUM = {
  baglaniyor: ['Bağlanıyor…', ''],
  bagli: ['Bağlı', 'iyi'],
  yeniden: ['Yeniden bağlanıyor…', ''],
};
const SON = {
  suresi_doldu: 'Kodun süresi doldu. Bilgisayarda yeni kod alıp tekrar okut.',
  kullanildi: 'Bu kod daha önce kullanıldı. Bilgisayarda yeni kod al.',
  bitti: 'Bağlantı bitti. Yeniden bağlanmak için bilgisayarda “Telefonu bağla”yı aç ve karekodu okut.',
};

function yaz() {
  const son = SON[durum];
  $('giris').hidden = !son && !!kimlik;
  $('kumanda').hidden = !!son || !kimlik;
  if (son) {
    $('aciklama').textContent = son;
    return;
  }
  const [metin, sinif] = DURUM[durum];
  $('durum').className = sinif;
  $('durum').lastElementChild.textContent = metin;
  govde.classList.toggle('kopuk', durum !== 'bagli');
  const gorunen = [];
  for (const d of document.querySelectorAll('#dugmeler button')) {
    const v = d.id === 'gonder' ? (pc.dosya ? false : null) : pc[d.dataset.is];
    d.hidden = v === null;
    d.classList.remove('tek');
    if (v !== null) gorunen.push(d);
    if (d.dataset.is) d.setAttribute('aria-pressed', String(!!v));
  }
  // Tek sayıda düğme kalırsa sonuncusu satırı doldurur.
  if (gorunen.length % 2) gorunen.at(-1).classList.add('tek');
  $('ipucu').textContent = durum !== 'bagli' ? '' : pc.arayuz ? 'Geri almak için aşağı kaydır' : pc.yercekimi ? 'Telefonu eğ, pencereler kaysın' : 'Yukarı kaydır, bilgisayara gönder';
  $('kamera-sec').disabled = !pc.kamera;
  $('kamera-not').textContent = pc.kamera ? 'Yumruk ve açık elle kontrol' : 'Önce bilgisayarda Ayarlar’dan “Telefon kamerasıyla el hareketi”ni aç';
  if (!pc.kamera && kamera.acik) kameraKapa();
}

function kameraKapa() {
  kamera.kapa();
  $('kamera').hidden = true;
  $('kamera-sec').checked = false;
}

for (const d of document.querySelectorAll('#dugmeler button[data-is]')) {
  d.onclick = async () => {
    const is = d.dataset.is;
    const acik = !pc[is];
    titret(10);
    // iPhone izni yalnızca dokunuşun içinde sorabilir; bu yüzden komuttan önce istenir.
    const izin = is === 'yercekimi' && acik ? egim.izinIste() : null;
    komut(is, acik);
    pc = { ...pc, [is]: acik };
    yaz();
    clearTimeout(bekle);
    bekle = setTimeout(komutSonucu, 2500);
    if (izin && !(await izin)) $('ipucu').textContent = 'Hareket izni verilmedi: eğme çalışmaz, yerçekimi çalışır';
  };
}
$('gonder').onclick = () => $('foto').click();
$('ayar-ac').onclick = () => ($('ayarlar').hidden = false);
$('ayar-kapa').onclick = () => ($('ayarlar').hidden = true);
$('ayarlar').onclick = (e) => e.target === $('ayarlar') && ($('ayarlar').hidden = true);
$('bitir').onclick = () => {
  $('ayarlar').hidden = true;
  kameraKapa();
  bag?.bitir();
};
$('kamera-sec').onchange = async (e) => {
  if (!e.target.checked) return kameraKapa();
  $('kamera-not').textContent = 'Açılıyor…';
  try {
    $('kamera').hidden = false;
    await kamera.ac();
    yaz();
  } catch (h) {
    kameraKapa();
    $('kamera-not').textContent = h?.name === 'NotAllowedError' ? 'Kamera izni verilmedi.' : 'Kamera açılamadı.';
  }
};

if (kimlik) {
  bag = new Baglanti(kimlik, {
    durum(d) {
      durum = d;
      if (d === 'bagli') bag.sira = 0;
      else egim.durum(false);
      yaz();
    },
    kumanda(d) {
      clearTimeout(bekle);
      pc = sonBildirilen = d;
      egim.durum(!!d.yercekimi);
      sahne.durum(d.arayuz);
      yaz();
    },
    gorsel(veri) {
      const eski = gorselAdresi;
      gorselAdresi = URL.createObjectURL(new Blob([veri], { type: 'image/jpeg' }));
      const r = $('mini').querySelector('img');
      r.onload = () => {
        r.hidden = false;
        $('zemin').style.backgroundImage = `url(${gorselAdresi})`;
        if (eski) URL.revokeObjectURL(eski);
      };
      r.src = gorselAdresi;
    },
    dosya: firlat.aktarim,
  });
  bag.basla();
  // Ekran açık kalsın; eski iPhone'larda bunun için ilk dokunuş gerekir.
  uyanikTut();
  addEventListener('pointerdown', () => uyanikTut(), { once: true });
} else {
  $('aciklama').textContent = 'Bilgisayarda Billur Masaüstü’nü aç, “Telefonu bağla”ya tıkla ve karekodu telefonunun kamerasıyla okut.';
}
yaz();

function geriGel() {
  if (bag && document.visibilityState === 'visible') bag.uyandi();
}
document.addEventListener('visibilitychange', geriGel);
addEventListener('pagehide', () => bag?.ayril());
addEventListener('pageshow', (e) => e.persisted && bag?.uyandi());
addEventListener('resize', () => sahne.durum(pc.arayuz));

// Otomatik test için: sayfanın içinden durumu okumak.
if (new URLSearchParams(location.search).has('test')) {
  window.billurTest = { durum: () => ({ durum, pc, y: sahne.y, gorsel: !!gorselAdresi, kamera: kamera.acik }), yolla: (i) => bag?.yolla(i) };
}
