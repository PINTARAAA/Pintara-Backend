/**
 * BUG-29: muat `.env` untuk aplikasi NestJS.
 *
 * `env.ts` hanya membaca `process.env`, sedangkan Prisma CLI memuat `.env`
 * sendiri. Tanpa pemanggilan ini, `JWT_SECRET`, `SMTP_*`, `CORS_ORIGIN`, dan
 * batas throttle dari `.env` diam-diam memakai nilai default.
 *
 * `process.loadEnvFile` (Node >= 20.12) tidak menimpa variabel lingkungan yang
 * sudah ada, jadi konfigurasi dari platform tetap didahulukan. Bila `.env`
 * tidak ada, jangan crash: cukup andalkan variabel lingkungan/default.
 */
try {
  process.loadEnvFile();
} catch {
  // `.env` opsional (mis. produksi memakai env platform atau file tidak ada).
}
