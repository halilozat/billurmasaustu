// Tanışma iletilerinin şifrelenmesi. crates/avuc-core/src/sifre.rs ile birebir uyumludur.
const yazi = new TextEncoder();

export const b64 = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function b64Coz(s) {
  if (!/^[A-Za-z0-9_-]*$/.test(s)) return null;
  try {
    return Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}
export const rastgele = (n) => crypto.getRandomValues(new Uint8Array(n));

export async function odaKur(sir) {
  const ana = await crypto.subtle.importKey('raw', sir, 'HKDF', false, ['deriveBits']);
  const turet = async (bilgi) =>
    new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: yazi.encode('avuc/1'), info: yazi.encode(bilgi) }, ana, 256));
  const anahtar = async (bilgi, is) => crypto.subtle.importKey('raw', await turet(bilgi), 'AES-GCM', false, [is]);
  const konu = [...(await turet('konu')).slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('');
  const giden = `avuc1/${konu}/b`;
  const gelen = `avuc1/${konu}/t`;
  const [aGiden, aGelen] = await Promise.all([anahtar('bilgisayara', 'encrypt'), anahtar('telefona', 'decrypt')]);
  return {
    giden,
    gelen,
    async kapat(nesne) {
      const iv = rastgele(12);
      const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: yazi.encode(giden) }, aGiden, yazi.encode(JSON.stringify(nesne)));
      const s = new Uint8Array(12 + c.byteLength);
      s.set(iv);
      s.set(new Uint8Array(c), 12);
      return s;
    },
    async ac(ham) {
      if (ham.length < 29) return null;
      try {
        const a = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ham.slice(0, 12), additionalData: yazi.encode(gelen) }, aGelen, ham.slice(12));
        return JSON.parse(new TextDecoder().decode(a));
      } catch {
        return null;
      }
    },
  };
}

// "#1.<sır+bitiş>[.<sunucular>]" parçasını çözer.
export function kodCoz(parca) {
  const p = parca.replace(/^#/, '').split('.');
  if (p[0] !== '1' || !p[1]) return null;
  const ham = b64Coz(p[1]);
  if (!ham || ham.length !== 36) return null;
  const kod = { sir: ham.slice(0, 32), bitis: new DataView(ham.buffer).getUint32(32), sunucular: null };
  if (p[2]) {
    try {
      const l = JSON.parse(new TextDecoder().decode(b64Coz(p[2])));
      if (Array.isArray(l) && l.length && l.length <= 4 && l.every((a) => typeof a === 'string' && a.startsWith('wss://'))) kod.sunucular = l;
    } catch {}
    if (!kod.sunucular) return null;
  }
  return kod;
}
