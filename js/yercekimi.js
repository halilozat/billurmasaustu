// Telefonun eğimi: yerçekimi açıkken pencerelerin kayacağı yön. Kapalıyken hiçbir ölçüm gönderilmez.
const DERECE = Math.PI / 180;
/** Yana eğim biraz güçlendirilir: kumanda gibi yatık tutulan telefonda da belirgin olsun. */
const YANA = 1.5;

/** Tarayıcı açılarından yerçekimi yönü: x telefonun sağına, y altına doğru. */
export function yon(beta, gamma) {
  const b = beta * DERECE;
  return { x: Math.cos(b) * Math.sin(gamma * DERECE), y: Math.sin(b) };
}
const cevir = ({ x, y }, aci) => {
  const a = aci * DERECE;
  return { x: x * Math.cos(a) + y * Math.sin(a), y: -x * Math.sin(a) + y * Math.cos(a) };
};

export class EgimIzleyici {
  constructor() {
    this.durum(false);
  }
  durum(acik) {
    this.acik = acik;
    this.son = this.giden = this.aci = null;
    this.gidenAn = -Infinity;
  }
  /** Gönderilecek {x, y} ya da null. `aci`: ekran yönü; eğince sayfa dönse de ilk yön korunur. */
  olc(ham, aci, an) {
    if (!this.acik) return null;
    this.aci ??= aci;
    const d = cevir(ham, this.aci);
    const v = { x: d.x * YANA, y: d.y };
    this.son = this.son ? { x: this.son.x + (v.x - this.son.x) * 0.35, y: this.son.y + (v.y - this.son.y) * 0.35 } : v;
    const { son, giden } = this;
    if (an - this.gidenAn < 33 || (giden && Math.hypot(son.x - giden.x, son.y - giden.y) < 0.015)) return null;
    this.giden = son;
    this.gidenAn = an;
    const yuvarla = (s) => Math.round(Math.min(1, Math.max(-1, s)) * 1000) / 1000;
    return { x: yuvarla(son.x), y: yuvarla(son.y) };
  }
}

/** Tarayıcıya bağlı kısım. `yolla` veri kanalına yazar. */
export class Egim {
  constructor(yolla) {
    this.yolla = yolla;
    this.izleyici = new EgimIzleyici();
  }
  durum(acik) {
    if (acik !== this.izleyici.acik) this.izleyici.durum(acik);
  }
  /** iPhone'da yalnızca dokunma sırasında çağrılabilir. `false`: kullanıcı izin vermedi. */
  async izinIste() {
    if (this.dinliyor) return true;
    try {
      const izin = await globalThis.DeviceOrientationEvent?.requestPermission?.();
      if (izin && izin !== 'granted') return false;
    } catch (e) {
      console.warn('hareket izni', e);
      return false;
    }
    this.dinliyor = true;
    addEventListener('deviceorientation', (e) => {
      if (e.beta === null || e.gamma === null) return;
      const r = this.izleyici.olc(yon(e.beta, e.gamma), screen.orientation?.angle ?? globalThis.orientation ?? 0, performance.now());
      if (r) this.yolla({ k: 'egim', ...r });
    });
    return true;
  }
}
