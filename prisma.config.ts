import { existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'prisma/config';

/**
 * Konfigurasi Prisma CLI.
 *
 * Temuan #12: kunci `prisma` di `package.json` tidak dipakai lagi mulai Prisma 7,
 * jadi perintah seed dipindahkan ke sini.
 *
 * Catatan: begitu Prisma menemukan file ini, ia berhenti memuat `.env` otomatis
 * ("Prisma config detected, skipping environment variable loading"). Karena itu
 * `.env` dibaca di sini agar `DATABASE_URL` tetap tersedia untuk migrasi.
 */
function loadEnvFile(path = '.env') {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split(/\r?\n/)) {
    const match = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)?\s*$/.exec(line);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;
    let value = (match[2] ?? '').trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

loadEnvFile();

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
});
