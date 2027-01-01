// Parça parça SHA-256: büyük videolar belleğe bütünüyle alınmadan doğrulanır
// (crypto.subtle bütün dosyayı tek seferde ister).
const K = new Uint32Array(64);
const H0 = new Uint32Array(8);
{
  let n = 0;
  for (let p = 2; n < 64; p++) {
    let asal = true;
    for (let i = 2; i * i <= p; i++) if (p % i === 0) asal = false;
    if (!asal) continue;
    const kesir = (x) => ((x - Math.floor(x)) * 4294967296) >>> 0;
    if (n < 8) H0[n] = kesir(Math.sqrt(p));
    K[n++] = kesir(Math.cbrt(p));
  }
}

export class Ozet {
  constructor() {
    this.h = H0.slice();
    this.w = new Uint32Array(64);
    this.artik = new Uint8Array(64);
    this.dolu = 0;
    this.boy = 0;
  }
  #blok(v, yer) {
    const { h, w } = this;
    for (let i = 0; i < 16; i++, yer += 4) w[i] = (v[yer] << 24) | (v[yer + 1] << 16) | (v[yer + 2] << 8) | v[yer + 3];
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15];
      const b = w[i - 2];
      w[i] = (((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10)) + w[i - 7] + (((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3)) + w[i - 16];
    }
    let [a, b, c, d, e, f, g, k] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (k + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      k = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += k;
  }
  ekle(v) {
    this.boy += v.length;
    let yer = 0;
    if (this.dolu) {
      const n = Math.min(64 - this.dolu, v.length);
      this.artik.set(v.subarray(0, n), this.dolu);
      this.dolu += n;
      yer = n;
      if (this.dolu < 64) return;
      this.#blok(this.artik, 0);
      this.dolu = 0;
    }
    for (; yer + 64 <= v.length; yer += 64) this.#blok(v, yer);
    this.artik.set(v.subarray(yer));
    this.dolu = v.length - yer;
  }
  metin() {
    const boy = this.boy;
    const son = new Uint8Array(this.dolu < 56 ? 64 - this.dolu : 128 - this.dolu);
    son[0] = 0x80;
    const g = new DataView(son.buffer);
    g.setUint32(son.length - 8, Math.floor(boy / 536870912));
    g.setUint32(son.length - 4, (boy * 8) >>> 0);
    this.ekle(son);
    return Array.from(this.h, (s) => s.toString(16).padStart(8, '0')).join('');
  }
}
