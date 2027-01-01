// Ekranı açık tutar: önce Wake Lock, yoksa sessiz döngü videosu (eski iOS sürümleri).
let kilit = null;
let video = null;
let istek = false;

async function dene() {
  if (!istek || document.visibilityState !== 'visible') return;
  if ('wakeLock' in navigator) {
    try {
      if (!kilit || kilit.released) kilit = await navigator.wakeLock.request('screen');
      return;
    } catch {}
  }
  if (!video) {
    video = document.createElement('video');
    video.src = new URL('../uyanik.mp4', import.meta.url).href;
    video.loop = video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:.01;pointer-events:none';
    document.body.append(video);
  }
  video.play().catch(() => {});
}
document.addEventListener('visibilitychange', dene);

// Dokunma anında çağrılmalıdır; tarayıcılar bunu şart koşar.
export function uyanikTut() {
  istek = true;
  return dene();
}
