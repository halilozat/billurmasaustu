// Telefon sayfasının ayarları. Bilgisayardaki ayarlar.json ile aynı varsayılanlar kullanılır.
export const SUNUCULAR = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
export const STUN = ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'];

// Hareketin sayılması için art arda gereken kare sayısı.
export const YUMRUK_KARE = 4;
export const ACIK_KARE = 3;
export const EN_AZ_GUVEN = 0.6;
