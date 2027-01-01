// Küçük masaüstü: parmağı izler, bırakınca hızına göre yukarı uçar ya da yerine oturur.
// Karar mantığı ekrandan bağımsızdır (testlerde tek başına çalışır).

/** Bırakınca ne olacağını söyler. `dy` piksel (yukarı eksi), `hiz` piksel/ms, `boy` sahnenin yüksekliği. */
export function karar(acik, dy, hiz, boy) {
  const yon = acik ? 1 : -1;
  const ilerleme = dy * yon;
  const savrulma = hiz * yon;
  // Ters yöne hızla geri çekilen parmak vazgeçmiştir.
  if (savrulma < -0.3) return acik;
  return (savrulma > 0.35 && ilerleme > 24) || ilerleme > boy * 0.28 ? !acik : acik;
}

const SERTLIK = 190;
const SONUM = 23;

export class Sahne {
  /** olay: { basladi(), karar(acik) } */
  constructor(alan, mini, olay) {
    Object.assign(this, { alan, mini, olay, acik: false, y: 0, v: 0, hedef: 0, tutuyor: false });
    alan.addEventListener('pointerdown', (e) => this.#bas(e));
    alan.addEventListener('pointermove', (e) => this.#tasi(e));
    alan.addEventListener('pointerup', (e) => this.#birak(e));
    alan.addEventListener('pointercancel', (e) => this.#birak(e, true));
  }
  /** Küçük masaüstünün telefonun üst kenarından bütünüyle çıktığı uzaklık. */
  get uzak() {
    return -(this.alan.getBoundingClientRect().top + this.alan.clientHeight / 2 + this.mini.clientHeight / 2 + 30);
  }
  /** Son sözü bilgisayar söyler; parmak ekrandayken beklenir. */
  durum(acik) {
    this.acik = acik;
    this.alan.classList.toggle('acik', acik);
    if (!this.tutuyor) this.#git();
  }
  #git() {
    this.hedef = this.acik ? this.uzak : 0;
    this.#oynat();
  }
  #bas(e) {
    if (this.tutuyor) return;
    this.tutuyor = true;
    this.no = e.pointerId;
    this.bas = e.clientY;
    this.basY = this.y;
    this.iz = [[e.timeStamp, e.clientY]];
    this.alan.setPointerCapture(e.pointerId);
    this.olay.basladi();
  }
  #tasi(e) {
    if (!this.tutuyor || e.pointerId !== this.no) return;
    this.iz = [...this.iz.filter((i) => e.timeStamp - i[0] < 90), [e.timeStamp, e.clientY]];
    let y = this.basY + e.clientY - this.bas;
    // Uçların ötesinde lastik gibi direnir.
    if (y > 0) y *= 0.22;
    if (y < this.uzak) y = this.uzak + (y - this.uzak) * 0.22;
    this.y = y;
    this.v = 0;
    this.#ciz();
  }
  #birak(e, iptal = false) {
    if (!this.tutuyor || e.pointerId !== this.no) return;
    this.tutuyor = false;
    const [a, b] = [this.iz[0], this.iz.at(-1)];
    const hiz = e.timeStamp - b[0] > 80 ? 0 : (b[1] - a[1]) / Math.max(16, b[0] - a[0]);
    const yeni = iptal ? this.acik : karar(this.acik, e.clientY - this.bas, hiz, this.alan.clientHeight);
    this.v = hiz * 1000;
    if (yeni !== this.acik) {
      this.durum(yeni);
      this.olay.karar(yeni);
    } else this.#git();
  }
  #oynat() {
    if (this.canli) return;
    this.canli = true;
    let once = performance.now();
    const kare = (an) => {
      if (this.tutuyor) return (this.canli = false);
      let dt = Math.min(0.05, Math.max(0.001, (an - once) / 1000));
      once = an;
      for (; dt > 0; dt -= 0.008) {
        const h = Math.min(dt, 0.008);
        this.v += ((this.hedef - this.y) * SERTLIK - this.v * SONUM) * h;
        this.y += this.v * h;
      }
      if (Math.abs(this.hedef - this.y) < 0.4 && Math.abs(this.v) < 6) {
        this.y = this.hedef;
        this.v = 0;
        this.canli = false;
      }
      this.#ciz();
      if (this.canli) requestAnimationFrame(kare);
    };
    requestAnimationFrame(kare);
  }
  #ciz() {
    const p = Math.min(1, Math.max(0, this.y / this.uzak));
    this.mini.style.transform = `translateY(${this.y.toFixed(1)}px) rotateX(${(p * 26).toFixed(1)}deg) scale(${(1 - 0.1 * p).toFixed(3)})`;
    this.mini.style.visibility = p >= 1 ? 'hidden' : 'visible';
  }
}
