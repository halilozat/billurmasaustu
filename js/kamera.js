// İsteğe bağlı el hareketi. Yalnızca ayarlardan açılınca kamera izni istenir ve tanıma yüklenir.
import { Dogrulayici, siniflandir } from './el.js';
import { elTanimaYukle, kameraAc, kareDongusu } from './tanima.js';

const kirp = (v) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000;

export class Kamera {
  constructor(video, bag, imlecMi) {
    Object.assign(this, { video, bag, imlecMi, dogru: new Dogrulayici(), giden: 0, vardi: false });
  }
  get acik() {
    return !!this.dur;
  }
  async ac() {
    if (this.acik) return;
    const [motor] = await Promise.all([elTanimaYukle(), kameraAc(this.video)]);
    this.dogru.sifirla();
    this.dur = kareDongusu(this.video, (an) => this.sonuc(motor.algila(this.video, performance.now()), an));
  }
  kapa() {
    this.dur?.();
    this.dur = null;
    this.video.srcObject?.getTracks().forEach((i) => i.stop());
    this.video.srcObject = null;
  }
  sonuc(r, an, oran = this.video.videoWidth / this.video.videoHeight || 1) {
    const n = r?.landmarks?.[0];
    const s = n ? siniflandir(n, r.worldLandmarks?.[0], r.handedness?.[0]?.[0]?.score ?? 1, oran) : null;
    const olay = this.dogru.kare(s, an);
    const bag = this.bag();
    if (!bag) return;
    // Görüntü aynalı gösterildiği için konum da aynalı bildirilir.
    if (olay) bag.hareket({ ...olay, x: 1 - olay.x });
    if (this.imlecMi() && an - this.giden >= 30 && (s || this.vardi)) {
      this.giden = an;
      this.vardi = !!s;
      bag.yolla({ k: 'imlec', g: s && s.c >= 0.4 ? s.g : null, x: s ? kirp(1 - s.x) : 0.5, y: s ? kirp(s.y) : 0.5, var: !!s });
    }
  }
}
