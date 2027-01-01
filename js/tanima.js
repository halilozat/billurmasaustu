// MediaPipe Hand Landmarker'ı telefonun içinde çalıştırır. Kare hiçbir yere gönderilmez.
const KOK = new URL('../vendor/mediapipe/', import.meta.url);

const iosMu = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

async function indir(adres, ilerleme) {
  const y = await fetch(adres);
  if (!y.ok) throw new Error('model indirilemedi: ' + y.status);
  const toplam = 7819105;
  if (!y.body?.getReader) return new Uint8Array(await y.arrayBuffer());
  const okur = y.body.getReader();
  const parcalar = [];
  let n = 0;
  for (;;) {
    const { done, value } = await okur.read();
    if (done) break;
    parcalar.push(value);
    n += value.length;
    ilerleme(Math.min(1, n / toplam));
  }
  const b = new Uint8Array(n);
  let o = 0;
  for (const p of parcalar) {
    b.set(p, o);
    o += p.length;
  }
  return b;
}

let yukleniyor = null;
/** Bir kez yükler. Safari'de işlemci yolu daha tutarlı olduğu için önce o denenir. */
export function elTanimaYukle(ilerleme = () => {}) {
  yukleniyor ??= (async () => {
    const [{ FilesetResolver, HandLandmarker }, model] = await Promise.all([
      import(new URL('vision_bundle.mjs', KOK).href),
      indir(new URL('hand_landmarker.task', KOK), ilerleme),
    ]);
    const dosyalar = await FilesetResolver.forVisionTasks(new URL('wasm', KOK).href);
    // Büyük dosya depoda iki parçadır; burada birleştirilir.
    const parcalar = await Promise.all([1, 2].map((n) => indir(new URL(`wasm/vision_wasm_internal.wasm.${n}`, KOK), () => {})));
    dosyalar.wasmBinaryPath = URL.createObjectURL(new Blob(parcalar, { type: 'application/wasm' }));
    const secim = new URLSearchParams(location.search).get('motor')?.toUpperCase();
    const sira = secim === 'GPU' || secim === 'CPU' ? [secim, secim === 'GPU' ? 'CPU' : 'GPU'] : iosMu() ? ['CPU', 'GPU'] : ['GPU', 'CPU'];
    let hata;
    for (const delegate of sira) {
      let t;
      try {
        t = await HandLandmarker.createFromOptions(dosyalar, {
          baseOptions: { modelAssetBuffer: model.slice(), delegate },
          runningMode: 'VIDEO',
          numHands: 1,
          minHandDetectionConfidence: 0.6,
          minHandPresenceConfidence: 0.6,
          minTrackingConfidence: 0.5,
        });
        // İlk kare yavaştır; bağlantı anında takılma olmasın diye boş kareyle ısıtılır.
        const bos = document.createElement('canvas');
        bos.width = bos.height = 192;
        bos.getContext('2d').fillRect(0, 0, 192, 192);
        t.detectForVideo(bos, performance.now());
        return { algila: (kaynak, an) => t.detectForVideo(kaynak, an), motor: delegate };
      } catch (e) {
        console.warn('motor', delegate, e);
        t?.close();
        hata = e;
      }
    }
    throw hata;
  })().catch((e) => {
    yukleniyor = null;
    throw e;
  });
  return yukleniyor;
}

export async function kameraAc(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('kamera yok'), { name: 'Desteklenmiyor' });
  const akis = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 60 } },
  });
  video.srcObject = akis;
  video.muted = true;
  await video.play();
  return akis;
}

/** Her yeni kamera karesinde `is(kareAni)` çağırır; döndürdüğü işlev durdurur. */
export function kareDongusu(video, is) {
  let acik = true;
  let no;
  let sonZaman = -1;
  const rvfc = 'requestVideoFrameCallback' in video;
  const planla = () => {
    no = rvfc ? video.requestVideoFrameCallback(kare) : requestAnimationFrame(kare);
  };
  const kare = (simdi, bilgi) => {
    if (!acik) return;
    if (rvfc || video.currentTime !== sonZaman) {
      sonZaman = video.currentTime;
      const an = performance.now();
      const yakalama = bilgi?.captureTime;
      // Karenin gerçek yakalanma anı biliniyorsa gecikme ölçümü ona göre yapılır.
      if (video.readyState >= 2) is(yakalama > an - 250 && yakalama <= an ? yakalama : an);
    }
    if (acik) planla();
  };
  planla();
  return () => {
    acik = false;
    rvfc ? video.cancelVideoFrameCallback(no) : cancelAnimationFrame(no);
  };
}
