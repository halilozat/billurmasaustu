// Tanışma için gereken en küçük MQTT 3.1.1 alt kümesi (QoS 0).
const yazi = new TextEncoder();
const dizge = (s) => {
  const b = yazi.encode(s);
  return [b.length >> 8, b.length & 255, ...b];
};
export function paket(tur, govde) {
  const bas = [tur];
  let n = govde.length;
  do {
    const b = n % 128;
    n = Math.floor(n / 128);
    bas.push(n ? b | 128 : b);
  } while (n);
  const s = new Uint8Array(bas.length + govde.length);
  s.set(bas);
  s.set(govde, bas.length);
  return s;
}
const birlestir = (a, b) => {
  const s = new Uint8Array(a.length + b.length);
  s.set(a);
  s.set(b, a.length);
  return s;
};

export class Cozucu {
  b = new Uint8Array(0);
  ekle(v) {
    this.b = birlestir(this.b, v);
  }
  sonraki() {
    let n = 0;
    let i = 1;
    let kat = 1;
    for (;;) {
      if (i >= this.b.length) return null;
      const x = this.b[i++];
      n += (x & 127) * kat;
      kat *= 128;
      if (!(x & 128)) break;
      if (i > 4) throw new Error('bozuk paket');
    }
    if (n > 65536) throw new Error('bozuk paket');
    if (this.b.length < i + n) return null;
    const tur = this.b[0];
    const g = this.b.slice(i, i + n);
    this.b = this.b.slice(i + n);
    if (tur >> 4 === 3) {
      const u = (g[0] << 8) | g[1];
      if (2 + u > g.length) throw new Error('bozuk paket');
      return { tur: 3, konu: new TextDecoder().decode(g.slice(2, 2 + u)), veri: g.slice(2 + u + (tur & 6 ? 2 : 0)) };
    }
    return { tur: tur >> 4, tamam: tur >> 4 === 2 ? g[1] === 0 : g[2] < 128 };
  }
}

// Birkaç sunucuya birden bağlanır; ilk yanıt veren yeter. İçerik zaten şifrelidir.
export class Tanistirici {
  constructor(sunucular, { dinle, yaz, gelince, hazir }) {
    this.acik = true;
    this.yaz = yaz;
    this.hazirlar = new Set();
    this.temizlik = sunucular.map((a) => this.#baglan(a, dinle, gelince, hazir));
  }
  #baglan(adres, dinle, gelince, hazir) {
    let ws;
    let saat;
    let bekle = 1000;
    let yokla;
    const kur = () => {
      if (!this.acik) return;
      try {
        ws = new WebSocket(adres, 'mqtt');
      } catch {
        return;
      }
      ws.binaryType = 'arraybuffer';
      const coz = new Cozucu();
      ws.onopen = () => ws.send(paket(0x10, [...dizge('MQTT'), 4, 2, 0, 60, ...dizge('avuc-' + Math.random().toString(36).slice(2, 14))]));
      ws.onmessage = (e) => {
        try {
          coz.ekle(new Uint8Array(e.data));
          for (let p; (p = coz.sonraki()); ) {
            if (p.tur === 2) p.tamam ? ws.send(paket(0x82, [0, 1, ...dizge(dinle), 0])) : ws.close();
            else if (p.tur === 9 && p.tamam) {
              bekle = 1000;
              this.hazirlar.add(ws);
              yokla = setInterval(() => ws.readyState === 1 && ws.send(new Uint8Array([0xc0, 0])), 25000);
              hazir?.(ws);
            } else if (p.tur === 3 && p.konu === dinle) gelince(p.veri);
          }
        } catch {
          ws.close();
        }
      };
      ws.onclose = () => {
        clearInterval(yokla);
        this.hazirlar.delete(ws);
        if (this.acik) {
          saat = setTimeout(kur, bekle);
          bekle = Math.min(bekle * 2, 15000);
        }
      };
    };
    kur();
    return () => {
      clearTimeout(saat);
      clearInterval(yokla);
      ws?.close();
    };
  }
  yayinla(veri, yalniz) {
    const p = paket(0x30, birlestir(new Uint8Array(dizge(this.yaz)), veri));
    for (const ws of yalniz ? [yalniz] : this.hazirlar) if (ws.readyState === 1) ws.send(p);
  }
  kapat() {
    this.acik = false;
    this.temizlik.forEach((f) => f());
  }
}
