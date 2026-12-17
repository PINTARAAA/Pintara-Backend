const isProduction = process.env.NODE_ENV === 'production';
const midtransProduction =
  (process.env.MIDTRANS_IS_PRODUCTION ?? 'false') === 'true';
// Validasi dini: typo seperti PAYMENT_PROVIDER=midtrnas tidak boleh diam-diam
// jatuh ke mock dan membuat tagihan dianggap lunas tanpa uang masuk.
const paymentProvider = (process.env.PAYMENT_PROVIDER ?? 'mock').toLowerCase();
if (paymentProvider !== 'mock' && paymentProvider !== 'midtrans') {
  throw new Error(
    `PAYMENT_PROVIDER tidak dikenal: "${paymentProvider}". Gunakan "mock" atau "midtrans".`,
  );
}
const paymentExpiryMinutes = Number(process.env.PAYMENT_EXPIRY_MINUTES ?? 60);
const paymentExpiry = Number.isFinite(paymentExpiryMinutes) &&
  paymentExpiryMinutes > 0
  ? paymentExpiryMinutes
  : 60;
const paymentFinishUrl = optionalHttpUrl(
  'PAYMENT_FINISH_URL',
  process.env.PAYMENT_FINISH_URL,
);

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 4000),
  databaseUrl:
    process.env.DATABASE_URL ??
    'postgresql://pintara:pintara@localhost:5432/pintara?schema=public',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  jwtSecret:
    process.env.JWT_SECRET ?? 'pintara-development-secret-change-me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  // Temuan #11: Vite pindah ke 5174 bila 5173 terpakai; default tetap
  // mengizinkan keduanya meski `.env` belum disalin.
  corsOrigins: (
    process.env.CORS_ORIGIN ?? 'http://localhost:5173,http://localhost:5174'
  )
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  throttleTtlMs: Number(process.env.THROTTLE_TTL ?? 900) * 1000,
  throttleLimit: Number(process.env.THROTTLE_LIMIT ?? 300),
  authThrottleLimit: Number(process.env.AUTH_THROTTLE_LIMIT ?? 20),
  cacheTtlSeconds: Number(process.env.CACHE_TTL_SECONDS ?? 60),
  // Temuan #37b: job pengingat otomatis. Bisa dimatikan untuk lingkungan uji
  // yang butuh data notifikasi deterministik.
  remindersEnabled: (process.env.REMINDERS_ENABLED ?? 'true') === 'true',
  remindersOnStart: (process.env.REMINDERS_ON_START ?? 'true') === 'true',
  storageDriver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
  storageLocalDir: process.env.STORAGE_LOCAL_DIR ?? 'uploads',
  s3: {
    endpoint: process.env.S3_ENDPOINT,
    region: process.env.S3_REGION ?? 'us-east-1',
    bucket: process.env.S3_BUCKET ?? 'pintara',
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? 'true') === 'true',
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL,
  },
  // Temuan #39: pengiriman email nyata. Tanpa konfigurasi SMTP, pengiriman
  // ditandai `simulated` agar Riwayat Notifikasi jujur.
  smtp: {
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: (process.env.SMTP_SECURE ?? 'false') === 'true',
    user: process.env.SMTP_USER,
    password: process.env.SMTP_PASSWORD,
    from: process.env.SMTP_FROM ?? 'PINTARA <no-reply@pintara.id>',
  },
  // Temuan #36: masa berlaku password sementara & kode lupa password.
  temporaryPasswordLength: Number(process.env.TEMPORARY_PASSWORD_LENGTH ?? 10),
  // BUG-04: masa berlaku kredensial sementara dari lupa-password (menit).
  passwordResetTtlMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES ?? 30),
  billingDueDay: Number(process.env.BILLING_DUE_DAY ?? 16),
  // Temuan #51: interval ping SSE agar koneksi tidak diputus proxy.
  ssePingIntervalMs: Number(process.env.SSE_PING_INTERVAL ?? 25) * 1000,
  // Reverse geocoding koordinat -> alamat/distrik/kota lewat Nominatim (OSM).
  // Tanpa URL/User-Agent, fitur dinonaktifkan dan data disimpan apa adanya.
  geocoding: {
    url: process.env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org',
    userAgent: process.env.NOMINATIM_USER_AGENT ?? '',
    email: process.env.NOMINATIM_EMAIL ?? '',
    timeoutMs: Number(process.env.GEOCODING_TIMEOUT_MS ?? 5000),
    cacheTtlSeconds: Number(
      process.env.GEOCODING_CACHE_TTL_SECONDS ?? 2592000,
    ),
    // Pencarian alamat (forward geocoding).
    countryCodes: process.env.NOMINATIM_COUNTRY_CODES ?? 'id',
    viewbox: process.env.NOMINATIM_VIEWBOX ?? '',
    bounded: (process.env.NOMINATIM_BOUNDED ?? 'false') === 'true',
    searchLimit: Number(process.env.GEOCODING_SEARCH_LIMIT ?? 5),
  },
  // Payment gateway. Default "mock" agar lokal dan CI tidak membutuhkan
  // kredensial Midtrans; transaksi mock mengikuti perilaku lama.
  payment: {
    provider: paymentProvider,
    expiryMinutes: paymentExpiry,
    // Halaman frontend setelah pembayaran Snap. Kosong = pakai pengaturan
    // Finish URL di dashboard Midtrans.
    finishUrl: paymentFinishUrl,
    midtrans: {
      serverKey: process.env.MIDTRANS_SERVER_KEY ?? '',
      clientKey: process.env.MIDTRANS_CLIENT_KEY ?? '',
      isProduction: midtransProduction,
      snapBaseUrl:
        process.env.MIDTRANS_SNAP_BASE_URL ??
        (midtransProduction
          ? 'https://app.midtrans.com'
          : 'https://app.sandbox.midtrans.com'),
      apiBaseUrl:
        process.env.MIDTRANS_API_BASE_URL ??
        (midtransProduction
          ? 'https://api.midtrans.com'
          : 'https://api.sandbox.midtrans.com'),
    },
  },
  isProduction,
};

/**
 * URL redirect opsional. Nilai kosong berarti fitur tidak diaktifkan; nilai
 * yang diisi tetapi tidak valid harus gagal saat boot, bukan saat wali sudah
 * berada di halaman pembayaran.
 */
function optionalHttpUrl(name: string, raw: string | undefined) {
  const value = raw?.trim();
  if (!value) return '';
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('protokol tidak didukung');
    }
    return url.toString();
  } catch {
    throw new Error(`${name} harus berupa URL http(s) yang valid.`);
  }
}
